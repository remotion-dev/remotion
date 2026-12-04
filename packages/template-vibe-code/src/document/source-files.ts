/** Project files by path. */
export type SourceFiles = Readonly<Record<string, string>>;

/** `contents: null` deletes the file. */
export type SourceFileEdit = { path: string; contents: string | null };

/** A write sent to a store. Revisions start at 1 and increase per path. */
export type SourceFileChange = SourceFileEdit & { revision: number };

/** A change reported by a store. `revision` is the echoed revision, or `null` if the store cannot tag. */
export type IncomingSourceFileChange = SourceFileEdit & {
  revision: number | null;
};

/**
 * Per path: the writes whose echo has not arrived yet, the newest revision
 * whose echo did, and the newest revision that an outside edit replaced
 * before its echo arrived.
 */
export type SourceWriteLedger = Readonly<
  Record<
    string,
    {
      acked: number;
      replaced: number;
      pending: readonly { revision: number; contents: string | null }[];
    }
  >
>;

const getContents = (files: SourceFiles, path: string): string | null =>
  Object.hasOwn(files, path) ? files[path] : null;

export const diffSourceFiles = (
  prev: SourceFiles,
  next: SourceFiles,
): SourceFileEdit[] => [
  ...Object.keys(next)
    .filter((path) => getContents(prev, path) !== next[path])
    .map((path) => ({ path, contents: next[path] })),
  ...Object.keys(prev)
    .filter((path) => !Object.hasOwn(next, path))
    .map((path) => ({ path, contents: null })),
];

/** Returns `files` itself when no change has an effect. */
export const applySourceFileChanges = (
  files: SourceFiles,
  changes: readonly SourceFileEdit[],
): SourceFiles => {
  let next: Record<string, string> | null = null;
  for (const { path, contents } of changes) {
    if (getContents(next ?? files, path) === contents) {
      continue;
    }

    next ??= { ...files };
    if (contents === null) {
      delete next[path];
    } else {
      next[path] = contents;
    }
  }

  return next ?? files;
};

export const recordSourceWrites = (
  ledger: SourceWriteLedger,
  changes: readonly SourceFileChange[],
): SourceWriteLedger => {
  const next: Record<string, SourceWriteLedger[string]> = { ...ledger };
  for (const { path, contents, revision } of changes) {
    const entry = Object.hasOwn(next, path)
      ? next[path]
      : { acked: 0, replaced: 0, pending: [] };
    next[path] = {
      acked: entry.acked,
      replaced: entry.replaced,
      pending: [...entry.pending, { revision, contents }],
    };
  }

  return next;
};

/**
 * Separates echoes of own writes from edits made outside.
 * `outside` holds the edits to apply to `current`, at most one per path.
 *
 * A tagged echo also settles every older write of the path. An untagged echo
 * settles only the write it matches, so that the echo of an older write that
 * arrives late is still recognized. A store that cannot tag should therefore
 * report every write: a write it never reports stays pending until the next
 * outside edit or tagged echo of the path, and an outside edit with the same
 * contents would be taken for its echo.
 *
 * An outside edit replaces the writes that are pending. If the tagged echo of
 * one of them arrives afterwards, the store applied that write after the
 * outside edit, so its contents are accepted and the echoes of the older
 * writes are ignored from then on. A store that cannot tag has to report its
 * changes in order for this case.
 */
export const reconcileSourceChanges = ({
  ledger,
  current,
  incoming,
}: {
  ledger: SourceWriteLedger;
  current: SourceFiles;
  incoming: readonly IncomingSourceFileChange[];
}): { outside: SourceFileEdit[]; ledger: SourceWriteLedger } => {
  const nextLedger: Record<string, SourceWriteLedger[string]> = { ...ledger };
  const accepted = new Map<string, string | null>();

  for (const { path, contents, revision } of incoming) {
    const entry = Object.hasOwn(nextLedger, path)
      ? nextLedger[path]
      : { acked: 0, replaced: 0, pending: [] };
    if (revision !== null && revision <= entry.acked) {
      continue;
    }

    if (revision !== null && revision <= entry.replaced) {
      nextLedger[path] = { ...entry, acked: revision };
      if (entry.pending.length === 0) {
        accepted.set(path, contents);
      }

      continue;
    }

    const echo = entry.pending.findIndex((write) =>
      revision === null
        ? write.contents === contents
        : write.revision === revision,
    );
    if (echo !== -1) {
      nextLedger[path] = {
        acked: Math.max(entry.acked, entry.pending[echo].revision),
        replaced: entry.replaced,
        pending:
          revision === null
            ? entry.pending.filter((_, index) => index !== echo)
            : entry.pending.slice(echo + 1),
      };
      continue;
    }

    if (entry.pending.length > 0) {
      nextLedger[path] = {
        acked: entry.acked,
        replaced: entry.pending[entry.pending.length - 1].revision,
        pending: [],
      };
    }

    accepted.set(path, contents);
  }

  return {
    outside: [...accepted]
      .filter(([path, contents]) => getContents(current, path) !== contents)
      .map(([path, contents]) => ({ path, contents })),
    ledger: nextLedger,
  };
};
