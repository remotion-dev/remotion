import { PROJECT_ENTRY_POINT } from "../features/project/project-paths";
import { readInitialState } from "../features/project/read-initial-state";
import { getPreviewOrigin } from "../lib/preview-origin";
import { ProjectEditor } from "./project-editor";

export default async function Page() {
  return (
    <ProjectEditor
      initialState={await readInitialState()}
      entryPoint={PROJECT_ENTRY_POINT}
      search={null}
      previewOrigin={getPreviewOrigin()}
    />
  );
}
