import type {
  IncomingSourceFileChange,
  SourceFileChange,
  SourceFileEdit,
  SourceFiles,
} from "@/document/source-files";

export type ProjectHost = {
  load(): Promise<SourceFiles>;
  write(changes: readonly SourceFileChange[]): Promise<void>;
  subscribe(
    listener: (changes: readonly IncomingSourceFileChange[]) => void,
  ): () => void;
};

export type OutsideWriter = {
  writeOutside(changes: readonly SourceFileEdit[]): Promise<void>;
};

export type ProjectLibrary = {
  current: string;
  list(): Promise<string[]>;
  open(project: string): void;
  delete(project: string): Promise<void>;
};

export type FolderIO = {
  readAll(): Promise<SourceFiles>;
  write(changes: readonly SourceFileEdit[]): Promise<void>;
  watch(onChange: () => void): () => void;
};
