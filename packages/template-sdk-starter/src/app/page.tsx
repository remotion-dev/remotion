import { PROJECT_ENTRY_POINT } from "../features/project/project-paths";
import { readInitialState } from "../features/project/read-initial-state";
import { getPreviewOrigin } from "../lib/preview-origin";
import { ProjectEditor } from "./project-editor";

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") {
      search.set(key, value);
    }
  }

  return (
    <ProjectEditor
      initialState={await readInitialState()}
      entryPoint={PROJECT_ENTRY_POINT}
      search={search.toString()}
      previewOrigin={getPreviewOrigin()}
    />
  );
}
