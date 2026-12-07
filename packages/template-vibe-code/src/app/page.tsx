import { PROJECT_ENTRY_POINT } from "@/lib/project-paths";
import { readProjectFiles } from "@/server/project-files";
import { ProjectEditor } from "./ProjectEditor";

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
      initialFiles={await readProjectFiles()}
      entryPoint={PROJECT_ENTRY_POINT}
      search={search.toString()}
    />
  );
}
