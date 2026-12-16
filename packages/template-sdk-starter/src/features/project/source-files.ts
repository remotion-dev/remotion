export type SourceFiles = Readonly<Record<string, string>>;

export type SourceFileEdit = { path: string; contents: string | null };

export type SourceFileChange = SourceFileEdit & { revision: number };

export type IncomingSourceFileChange = SourceFileEdit & {
  revision: number | null;
};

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
