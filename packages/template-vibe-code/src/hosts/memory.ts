import {
  applySourceFileChanges,
  type IncomingSourceFileChange,
  type SourceFiles,
} from "@/document/source-files";
import type { OutsideWriter, ProjectHost } from "./types";

/** Keeps the project in memory. Nothing survives a reload. */
export const createMemoryHost = (
  initial: SourceFiles,
): ProjectHost & OutsideWriter => {
  let files = initial;
  const listeners = new Set<
    (changes: readonly IncomingSourceFileChange[]) => void
  >();
  const apply = (changes: readonly IncomingSourceFileChange[]) => {
    files = applySourceFileChanges(files, changes);
    for (const listener of [...listeners]) listener(changes);
  };

  return {
    load: () => Promise.resolve(files),
    write: (changes) => {
      apply(changes);
      return Promise.resolve();
    },
    writeOutside: (changes) => {
      apply(changes.map((change) => ({ ...change, revision: null })));
      return Promise.resolve();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
