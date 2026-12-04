import type {
  IncomingSourceFileChange,
  SourceFileChange,
  SourceFileEdit,
  SourceFiles,
} from "@/document/source-files";

/**
 * The store that owns the project files: a folder, a server, a sync engine.
 * The editor sends it every change it makes and is told about every change
 * of the files, including the echoes of its own writes.
 */
export type ProjectHost = {
  load(): Promise<SourceFiles>;
  /** Called with one write at a time; the next one starts when it resolves. */
  write(changes: readonly SourceFileChange[]): Promise<void>;
  /**
   * An own write is reported with the revision it was written with, or with
   * `null` if the store cannot tell. Every other change is reported with
   * `null`.
   *
   * The echoes of own writes may arrive late and in any order. A change made
   * by something else has to be reported in the order the store applied it:
   * after the echoes of the writes that it replaced and before the echoes of
   * the writes that replaced it. Otherwise nothing tells which of the two the
   * store holds.
   */
  subscribe(
    listener: (changes: readonly IncomingSourceFileChange[]) => void,
  ): () => void;
};

/** A store that something else can write to while the editor is open. */
export type OutsideWriter = {
  /** Resolves when the store has the changes; they are reported afterwards. */
  writeOutside(changes: readonly SourceFileEdit[]): Promise<void>;
};

/** The projects of a store that holds several, for the project menu. */
export type ProjectLibrary = {
  current: string;
  list(): Promise<string[]>;
  /** Opens the project. One that does not exist starts with the starter files. */
  open(project: string): void;
  /** Deleting the current project opens another one. */
  delete(project: string): Promise<void>;
};

/** What a folder has to offer for `createFolderHost()`. */
export type FolderIO = {
  readAll(): Promise<SourceFiles>;
  write(changes: readonly SourceFileEdit[]): Promise<void>;
  /** Calls `onChange` when the folder may have changed. */
  watch(onChange: () => void): () => void;
};
