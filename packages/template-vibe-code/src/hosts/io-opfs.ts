import type { SourceFiles } from "@/document/source-files";
import {
  readDirectoryHandleSourceFiles,
  writeDirectoryHandleSourceFiles,
} from "./directory-handle";
import type { FolderIO } from "./types";

const getProjectsDirectory = async () =>
  (await navigator.storage.getDirectory()).getDirectoryHandle("projects", {
    create: true,
  });

export const listBrowserStorageProjects = async (): Promise<string[]> => {
  const names: string[] = [];
  for await (const [name, handle] of (await getProjectsDirectory()).entries()) {
    if (handle.kind === "directory") {
      names.push(name);
    }
  }

  return names.sort((a, b) => a.localeCompare(b));
};

export const deleteBrowserStorageProject = async (project: string) => {
  await (
    await getProjectsDirectory()
  ).removeEntry(project, {
    recursive: true,
  });
};

/**
 * A project in the storage of the browser (the origin private file system),
 * one folder per `project`. A project that does not exist yet starts with
 * `starter`. The storage does not report changes, so every write is announced
 * to the tabs that have the same project open.
 */
export const openBrowserStorageIO = async (
  project: string,
  starter: SourceFiles,
): Promise<FolderIO> => {
  const projects = await getProjectsDirectory();
  const directory = await projects.getDirectoryHandle(project, {
    create: true,
  });
  const readAll = () =>
    readDirectoryHandleSourceFiles(directory, { ignore: () => false });
  if (Object.keys(await readAll()).length === 0) {
    await writeDirectoryHandleSourceFiles(
      directory,
      Object.entries(starter).map(([path, contents]) => ({ path, contents })),
    );
  }

  const channelName = `remotion-vibe-code:${project}`;
  // A channel does not receive its own messages. A second one lets this tab
  // hear its writes as well, like a watcher of a folder would.
  const sender = new BroadcastChannel(channelName);
  return {
    readAll,
    write: async (changes) => {
      await writeDirectoryHandleSourceFiles(directory, changes);
      sender.postMessage(null);
    },
    watch: (onChange) => {
      const receiver = new BroadcastChannel(channelName);
      receiver.onmessage = onChange;
      return () => receiver.close();
    },
  };
};
