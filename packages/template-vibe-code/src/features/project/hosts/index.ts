import type { SourceFiles } from "../source-files";
import { createFolderHost } from "./folder";
import { openBrowserStorageIO } from "./io-opfs";
import { createMemoryHost } from "./memory";
import type { OutsideWriter, ProjectHost } from "./types";

export const DEFAULT_BROWSER_PROJECT = "default";

export type EditorHost = ProjectHost & OutsideWriter;

export const getHostFromQuery = (
  search: string,
  initialState: SourceFiles,
):
  | { type: "ready"; host: EditorHost }
  | {
      type: "browser";
      project: string;
      open: () => Promise<EditorHost>;
    } => {
  const params = new URLSearchParams(search);
  if (params.get("host") === "memory") {
    return { type: "ready", host: createMemoryHost(initialState) };
  }

  const project = params.get("project") ?? DEFAULT_BROWSER_PROJECT;
  return {
    type: "browser",
    project,
    open: async () => {
      const io = await openBrowserStorageIO(project, initialState);
      return {
        ...createFolderHost(io),
        writeOutside: (changes) => io.write(changes),
      };
    },
  };
};
