import { PROJECT_ENTRY_POINT } from "@/lib/project-paths";
import { readProjectFiles } from "@/server/project-files";
import { ProjectEditor } from "./ProjectEditor";

export default async function Page() {
  return (
    <ProjectEditor
      initialFiles={await readProjectFiles()}
      entryPoint={PROJECT_ENTRY_POINT}
      search={null}
    />
  );
}
