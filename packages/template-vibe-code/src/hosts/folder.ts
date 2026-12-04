import {
  applySourceFileChanges,
  diffSourceFiles,
  type IncomingSourceFileChange,
  type SourceFiles,
} from "@/document/source-files";
import type { FolderIO, ProjectHost } from "./types";

/**
 * Turns a folder into a host. Own writes are echoed with their revision as
 * soon as they are on disk, so whatever a later look at the folder finds
 * changed was changed by something else.
 */
export const createFolderHost = (io: FolderIO): ProjectHost => {
  let known: SourceFiles = {};
  // One operation at a time: a read never sees half of a write.
  let queue: Promise<unknown> = Promise.resolve();
  let stopWatching: (() => void) | null = null;
  const listeners = new Set<
    (changes: readonly IncomingSourceFileChange[]) => void
  >();
  const emit = (changes: readonly IncomingSourceFileChange[]) => {
    for (const listener of [...listeners]) listener(changes);
  };

  const run = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  };

  const read = () =>
    run(async () => {
      const files = await io.readAll();
      const edits = diffSourceFiles(known, files);
      known = files;
      if (edits.length > 0) {
        emit(edits.map((edit) => ({ ...edit, revision: null })));
      }

      return files;
    });

  return {
    load: read,
    write: (changes) =>
      run(async () => {
        await io.write(changes);
        known = applySourceFileChanges(known, changes);
        emit(changes);
      }),
    subscribe: (listener) => {
      listeners.add(listener);
      stopWatching ??= io.watch(() => {
        // A look that failed is made up for by the next one.
        read().catch(() => undefined);
      });
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stopWatching?.();
          stopWatching = null;
        }
      };
    },
  };
};
