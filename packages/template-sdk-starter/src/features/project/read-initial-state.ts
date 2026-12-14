import { promises as fs } from "node:fs";
import path from "node:path";
import type { SourceFiles } from "./source-files";
import { isAllowedProjectPath, PROJECT_DIR } from "./project-paths";

// Keeping the folder literal lets Next.js trace only these files into the
// server bundle instead of the whole project.
const initialStateRoot = path.join(
  process.cwd(),
  "src",
  "features",
  "project",
  "initial-state",
);

export const readInitialState = async (): Promise<SourceFiles> => {
  const files: Record<string, string> = {};
  const walk = async (relativeDir: string) => {
    const entries = await fs.readdir(
      path.join(initialStateRoot, ...relativeDir.split("/").filter(Boolean)),
      { withFileTypes: true },
    );
    for (const entry of entries) {
      const relative = relativeDir
        ? `${relativeDir}/${entry.name}`
        : entry.name;
      if (entry.isDirectory()) {
        await walk(relative);
        continue;
      }

      const filePath = `${PROJECT_DIR}/${relative}`;
      if (isAllowedProjectPath(filePath)) {
        files[filePath] = await fs.readFile(
          path.join(initialStateRoot, ...relative.split("/")),
          "utf8",
        );
      }
    }
  };

  await walk("");
  return files;
};
