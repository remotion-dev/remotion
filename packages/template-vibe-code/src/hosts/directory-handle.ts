import type { SourceFileEdit, SourceFiles } from "@/document/source-files";

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};

/**
 * Reads every file below `handle` as text, keyed by its `/`-separated path relative to `handle`.
 * `ignore` receives that path for each file and directory; ignored directories are not entered.
 */
export const readDirectoryHandleSourceFiles = async (
  handle: FileSystemDirectoryHandle,
  { ignore }: { ignore: (path: string, kind: "file" | "directory") => boolean },
): Promise<SourceFiles> => {
  const files: Record<string, string> = {};
  const walk = async (directory: FileSystemDirectoryHandle, prefix: string) => {
    for await (const [name, entry] of (
      directory as IterableDirectoryHandle
    ).entries()) {
      const path = `${prefix}${name}`;
      if (ignore(path, entry.kind)) {
        continue;
      }

      if (entry.kind === "directory") {
        await walk(entry as FileSystemDirectoryHandle, `${path}/`);
        continue;
      }

      const file = await (entry as FileSystemFileHandle).getFile();
      files[path] = await file.text();
    }
  };

  await walk(handle, "");
  return files;
};

/** Writes and deletes files below `handle`, creating missing directories. */
export const writeDirectoryHandleSourceFiles = async (
  handle: FileSystemDirectoryHandle,
  changes: readonly SourceFileEdit[],
): Promise<void> => {
  for (const { path, contents } of changes) {
    const segments = path.split("/");
    if (
      segments.some(
        (segment) => segment === "" || segment === "." || segment === "..",
      )
    ) {
      throw new Error(`Not a relative path inside the directory: ${path}`);
    }

    const name = segments[segments.length - 1];
    try {
      let directory = handle;
      for (const segment of segments.slice(0, -1)) {
        directory = await directory.getDirectoryHandle(segment, {
          create: contents !== null,
        });
      }

      if (contents === null) {
        await directory.removeEntry(name);
        continue;
      }

      const file = await directory.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(contents);
      await writable.close();
    } catch (error) {
      if (
        contents === null &&
        error instanceof Error &&
        error.name === "NotFoundError"
      ) {
        continue;
      }

      throw error;
    }
  }
};
