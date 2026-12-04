import { PROJECT_ENTRY_POINT } from "@/lib/project-paths";
import { readProjectFiles } from "@/server/project-files";
import { ProjectEditor } from "./ProjectEditor";

// The page of the static export (see next.config.mjs): the starter project is
// read once at build time. Which project of the browser storage is open is
// in the query string, which only the browser knows.
export default async function Page() {
  return (
    <ProjectEditor
      initialFiles={await readProjectFiles()}
      entryPoint={PROJECT_ENTRY_POINT}
      search={null}
    />
  );
}
