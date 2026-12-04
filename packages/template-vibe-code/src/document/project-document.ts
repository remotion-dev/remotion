import {
  applySourceFileChanges,
  diffSourceFiles,
  reconcileSourceChanges,
  recordSourceWrites,
  type SourceFileEdit,
  type SourceFiles,
  type SourceWriteLedger,
} from "./source-files";
import type { ProjectHost } from "../hosts/types";

const MAX_HISTORY = 200;
const COALESCE_WINDOW_MS = 1200;

export type ProjectDocumentSnapshot = {
  files: SourceFiles;
  /** Goes up by one with every change of `files`. */
  revision: number;
  /** What changed `files` last. */
  origin: "load" | "local" | "undo" | "redo" | "outside";
  changedPaths: readonly string[];
  /**
   * After an outside change: the undo and redo steps that are left, as they
   * were and with the change applied to them.
   */
  rebased: readonly { before: SourceFiles; after: SourceFiles }[];
  canUndo: boolean;
  canRedo: boolean;
  /** The file writes that did not reach the host yet. */
  pendingWrites: number;
  /** Why the last write to the host failed, until a write succeeds again. */
  writeError: string | null;
};

/**
 * The project files as the editor sees them, with the undo history of the
 * session. Local edits are committed to it and written to the host; changes
 * of the host that are not echoes of those writes come in as outside changes.
 */
export type ProjectDocument = {
  getSnapshot(): ProjectDocumentSnapshot;
  subscribe(listener: () => void): () => void;
  /**
   * Makes `next` the current files as one undo step. Consecutive commits
   * with the same `coalesceKey` within a short time are a single step.
   */
  commit(next: SourceFiles, edit: { coalesceKey: string | null }): void;
  undo(): void;
  redo(): void;
};

export const createProjectDocument = (
  host: ProjectHost,
  initial: SourceFiles,
): ProjectDocument => {
  let past: SourceFiles[] = [];
  let future: SourceFiles[] = [];
  let lastEditKey: string | null = null;
  let lastEditAt = 0;
  let ledger: SourceWriteLedger = {};
  let writing = 0;
  let writeError: string | null = null;
  const revisions = new Map<string, number>();
  // The newest contents per file that are not sent yet. A file is written
  // again only after the previous write went through, so the host never
  // sees writes in the wrong order.
  const queued = new Map<string, string | null>();
  const listeners = new Set<() => void>();
  let snapshot: ProjectDocumentSnapshot = {
    files: initial,
    revision: 0,
    origin: "load",
    changedPaths: [],
    rebased: [],
    canUndo: false,
    canRedo: false,
    pendingWrites: 0,
    writeError: null,
  };

  const update = (patch: Partial<ProjectDocumentSnapshot>) => {
    snapshot = {
      ...snapshot,
      ...patch,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      pendingWrites: queued.size + writing,
      writeError,
    };
  };

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  const flush = () => {
    if (writing > 0 || queued.size === 0) {
      return;
    }

    const changes = [...queued].map(([path, contents]) => {
      const revision = (revisions.get(path) ?? 0) + 1;
      revisions.set(path, revision);
      return { path, contents, revision };
    });
    queued.clear();
    writing = changes.length;
    ledger = recordSourceWrites(ledger, changes);
    host
      .write(changes)
      .then(
        () => null,
        (error: unknown) =>
          error instanceof Error ? error.message : String(error),
      )
      .then((error) => {
        writing = 0;
        writeError = error;
        update({});
        notify();
        flush();
      });
  };

  const change = (
    files: SourceFiles,
    origin: ProjectDocumentSnapshot["origin"],
    edits: readonly SourceFileEdit[],
  ) => {
    for (const { path, contents } of edits) queued.set(path, contents);
    update({
      files,
      revision: snapshot.revision + 1,
      origin,
      changedPaths: edits.map((edit) => edit.path),
      rebased: [],
    });
    flush();
    notify();
  };

  host.subscribe((incoming) => {
    const reconciled = reconcileSourceChanges({
      ledger,
      current: snapshot.files,
      incoming,
    });
    ledger = reconciled.ledger;
    const { outside } = reconciled;
    if (outside.length === 0) {
      return;
    }

    // Like the undo stack of Remotion Studio: every step up to the newest
    // one that touched a changed file is dropped, so that no step can write
    // stale contents over the outside change.
    const touches = (before: SourceFiles, after: SourceFiles) =>
      outside.some(({ path }) => before[path] !== after[path]);
    let firstPast = past.length;
    while (
      firstPast > 0 &&
      !touches(past[firstPast - 1], past[firstPast] ?? snapshot.files)
    ) {
      firstPast--;
    }

    const staleFuture = future.findIndex((files, index) =>
      touches(future[index - 1] ?? snapshot.files, files),
    );
    const rebase = (before: SourceFiles) => ({
      before,
      after: applySourceFileChanges(before, outside),
    });
    const rebasedPast = past.slice(firstPast).map(rebase);
    const rebasedFuture = (
      staleFuture === -1 ? future : future.slice(0, staleFuture)
    ).map(rebase);
    past = rebasedPast.map(({ after }) => after);
    future = rebasedFuture.map(({ after }) => after);
    lastEditKey = null;
    // The outside change wins over an edit of the same file that was not
    // sent yet.
    for (const { path } of outside) queued.delete(path);
    update({
      files: applySourceFileChanges(snapshot.files, outside),
      revision: snapshot.revision + 1,
      origin: "outside",
      changedPaths: outside.map((edit) => edit.path),
      rebased: [...rebasedPast, ...rebasedFuture],
    });
    notify();
  });

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    commit: (next, { coalesceKey }) => {
      const edits = diffSourceFiles(snapshot.files, next);
      if (edits.length === 0) {
        return;
      }

      const now = Date.now();
      if (
        coalesceKey === null ||
        coalesceKey !== lastEditKey ||
        now - lastEditAt >= COALESCE_WINDOW_MS
      ) {
        past = [...past, snapshot.files].slice(-MAX_HISTORY);
      }

      future = [];
      lastEditKey = coalesceKey;
      lastEditAt = now;
      change(next, "local", edits);
    },
    undo: () => {
      const previous = past.at(-1);
      if (!previous) {
        return;
      }

      const edits = diffSourceFiles(snapshot.files, previous);
      past = past.slice(0, -1);
      future = [snapshot.files, ...future];
      lastEditKey = null;
      change(previous, "undo", edits);
    },
    redo: () => {
      const [next, ...rest] = future;
      if (!next) {
        return;
      }

      const edits = diffSourceFiles(snapshot.files, next);
      past = [...past, snapshot.files];
      future = rest;
      lastEditKey = null;
      change(next, "redo", edits);
    },
  };
};
