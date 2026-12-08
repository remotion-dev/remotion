import { getFileName } from "../project/project-files";
import { resolveProjectPathInput } from "../project/project-paths";
import type { ActionCore } from "../editor/use-editor-actions";

export const createFileActions = (core: ActionCore) => {
  const { ref, sourceState, document, dispatch, notifyError } = core;

  return {
    editFile: (filePath: string, contents: string) => {
      document.commit(
        { ...sourceState.current.files, [filePath]: contents },
        { coalesceKey: `edit:${filePath}` },
      );
    },
    createFile: (input: string) => {
      const resolved = resolveProjectPathInput(input);
      if (resolved.error !== null) {
        notifyError(new Error(resolved.error));
        return;
      }

      const filePath = resolved.path;
      if (filePath in sourceState.current.files) {
        notifyError(new Error(`${filePath} already exists.`));
        return;
      }

      const pascalCased = getFileName(filePath)
        .replace(/\.\w+$/, "")
        .split(/[^\p{L}\p{N}_$]+/u)
        .filter(Boolean)
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join("");
      const componentName = /^[\p{L}_$]/u.test(pascalCased)
        ? pascalCased
        : `Component${pascalCased}`;
      const contents = /\.(tsx|jsx)$/.test(filePath)
        ? `import React from "react";
import { AbsoluteFill } from "remotion";

export const ${componentName}: React.FC = () => {
  return <AbsoluteFill />;
};
`
        : "";
      document.commit(
        { ...sourceState.current.files, [filePath]: contents },
        { coalesceKey: null },
      );
      dispatch({ type: "open-file", filePath });
    },
    deleteFile: (filePath: string) => {
      if (filePath === ref.current.entryPoint) {
        notifyError(
          new Error(`${filePath} is the entry point and cannot be deleted.`),
        );
        return;
      }

      const files = { ...sourceState.current.files };
      delete files[filePath];
      document.commit(files, { coalesceKey: null });
    },
    renameFile: (filePath: string, input: string) => {
      if (filePath === ref.current.entryPoint) {
        notifyError(
          new Error(`${filePath} is the entry point and cannot be renamed.`),
        );
        return;
      }

      const resolved = resolveProjectPathInput(input);
      if (resolved.error !== null) {
        notifyError(new Error(resolved.error));
        return;
      }

      const nextPath = resolved.path;
      const { files } = sourceState.current;
      if (nextPath === filePath) {
        return;
      }

      if (nextPath in files) {
        notifyError(new Error(`${nextPath} already exists.`));
        return;
      }

      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(files)) {
        next[key === filePath ? nextPath : key] = value;
      }

      document.commit(next, { coalesceKey: null });
      dispatch({ type: "open-file", filePath: nextPath });
    },
    openFile: (filePath: string) => dispatch({ type: "open-file", filePath }),
    closeFile: (filePath: string) => dispatch({ type: "close-file", filePath }),
    reveal: (filePath: string, line: number | null, column: number | null) =>
      dispatch({
        type: "reveal",
        filePath,
        line: line ?? 1,
        column: (column ?? 0) + 1,
      }),
  };
};
