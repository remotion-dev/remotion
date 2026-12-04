import type { SourceFiles } from "@/document/source-files";
import { createFolderHost } from "./folder";
import { openBrowserStorageIO } from "./io-opfs";
import { createMemoryHost } from "./memory";
import type { OutsideWriter, ProjectHost } from "./types";

export const DEFAULT_BROWSER_PROJECT = "default";

export type EditorHost = ProjectHost & OutsideWriter;

export const getHostFromQuery = (
  search: string,
  initial: SourceFiles,
):
  | { type: "ready"; host: EditorHost }
  | {
      type: "browser";
      project: string;
      open: () => Promise<EditorHost>;
    } => {
  const params = new URLSearchParams(search);
  if (params.get("host") === "memory") {
    return { type: "ready", host: createMemoryHost(initial) };
  }

  const project = params.get("project") ?? DEFAULT_BROWSER_PROJECT;
  return {
    type: "browser",
    project,
    open: async () => {
      const io = await openBrowserStorageIO(project, initial);
      return {
        ...createFolderHost(io),
        writeOutside: (changes) => io.write(changes),
      };
    },
  };
};
