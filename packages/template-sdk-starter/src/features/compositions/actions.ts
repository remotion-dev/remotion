import {
  addComposition,
  addFolder,
  deleteComposition,
  duplicateComposition,
  moveComposition,
  moveFolder,
  renameComposition,
  renameFolder,
  resolveCompositionComponent,
  setCompositionDefaultProps,
  unwrapFolder,
  updateCompositionMetadata,
  type CodemodValue,
  type CompositionDestination,
  type CompositionMetadata,
  type CompositionTreeItem,
  type FolderReference,
} from "@remotion/codemods";
import type { ActionCore } from "../editor/use-editor-actions";

export const createCompositionActions = (core: ActionCore) => {
  const {
    ref,
    dispatch,
    notifyError,
    applyCodemod,
    getProject,
    requireComposition,
  } = core;

  return {
    resolveCompositionSource: () => {
      try {
        const { activeComposition, compositionFile } = requireComposition();
        return resolveCompositionComponent({
          project: getProject(),
          compositionFile,
          compositionId: activeComposition.id,
        });
      } catch {
        return null;
      }
    },
    selectComposition: (compositionId: string) => {
      dispatch({ type: "select-composition", compositionId });
      ref.current.host?.controller.selection.clear();
    },
    updateCompositionMetadata: (
      compositionId: string,
      metadata: Partial<CompositionMetadata>,
    ) => {
      const { compositionFile } = ref.current;
      if (!compositionFile) {
        return false;
      }

      return applyCodemod((project) =>
        updateCompositionMetadata({
          project,
          compositionFile,
          compositionId,
          metadata,
        }),
      );
    },
    renameComposition: (compositionId: string, newId: string) => {
      const { compositionFile } = ref.current;
      if (!compositionFile || newId.trim() === "" || newId === compositionId) {
        return false;
      }

      const ok = applyCodemod((project) =>
        renameComposition({
          project,
          compositionFile,
          compositionId,
          newId: newId.trim(),
        }),
      );
      if (ok && ref.current.state.compositionId === compositionId) {
        dispatch({ type: "select-composition", compositionId: newId.trim() });
      }

      return ok;
    },
    duplicateComposition: (compositionId: string) => {
      const { compositionFile, compositions } = ref.current;
      if (!compositionFile) {
        return false;
      }

      let newId = `${compositionId}Copy`;
      let counter = 2;
      while (compositions.some((composition) => composition.id === newId)) {
        newId = `${compositionId}Copy${counter++}`;
      }

      const ok = applyCodemod((project) =>
        duplicateComposition({
          project,
          compositionFile,
          compositionId,
          newId,
        }),
      );
      if (ok) {
        dispatch({ type: "select-composition", compositionId: newId });
      }

      return ok;
    },
    deleteComposition: (compositionId: string) => {
      const { compositionFile, compositions } = ref.current;
      if (!compositionFile) {
        return false;
      }

      if (compositions.length <= 1) {
        notifyError(new Error("A project needs at least one composition."));
        return false;
      }

      const ok = applyCodemod((project) =>
        deleteComposition({ project, compositionFile, compositionId }),
      );
      if (ok && ref.current.state.compositionId === compositionId) {
        const remaining = compositions.find(
          (composition) => composition.id !== compositionId,
        );
        dispatch({
          type: "select-composition",
          compositionId: remaining?.id ?? null,
        });
      }

      return ok;
    },
    addComposition: (compositionId: string, folder: FolderReference | null) => {
      const { compositionFile, compositions, state } = ref.current;
      if (!compositionFile) {
        return false;
      }

      const id = compositionId.trim();
      if (!/^[A-Za-z][\w-]*$/.test(id)) {
        notifyError(
          new Error(
            "Composition IDs may only contain letters, numbers, - and _.",
          ),
        );
        return false;
      }

      if (compositions.some((composition) => composition.id === id)) {
        notifyError(new Error(`A composition "${id}" already exists.`));
        return false;
      }

      const componentName = id.replace(/[^A-Za-z0-9_$]/g, "");
      const directory = compositionFile.split("/").slice(0, -1).join("/");
      const componentFile = `${directory}/${componentName}.tsx`;
      if (componentFile in state.files) {
        notifyError(new Error(`${componentFile} already exists.`));
        return false;
      }

      const componentSource = `import React from "react";
import { AbsoluteFill, Interactive } from "remotion";

export const ${componentName}: React.FC = () => {
  return (
    <AbsoluteFill
      style={{ backgroundColor: "#0b1020", justifyContent: "center", alignItems: "center" }}
    >
      <Interactive.H1
        name="Title"
        style={{ color: "white", fontFamily: "sans-serif", fontSize: 80, margin: 0 }}
      >
        ${id}
      </Interactive.H1>
    </AbsoluteFill>
  );
};
`;
      const ok = applyCodemod((project) => {
        if (componentFile in project.files)
          throw new Error(`${componentFile} already exists.`);
        const result = addComposition({
          project: {
            ...project,
            files: { ...project.files, [componentFile]: componentSource },
          },
          compositionFile,
          compositionId: id,
          component: {
            importName: componentName,
            importPath: `./${componentName}`,
          },
          metadata: {
            width: 1920,
            height: 1080,
            fps: 30,
            durationInFrames: 150,
          },
          folder: folder ?? undefined,
        });
        return {
          ...result,
          changes: [
            {
              filePath: componentFile,
              previousContents: null,
              nextContents: componentSource,
            },
            ...result.changes,
          ],
        };
      });
      if (ok) {
        dispatch({ type: "select-composition", compositionId: id });
        dispatch({ type: "open-file", filePath: componentFile });
      }

      return ok;
    },
    moveRegistration: (
      item: CompositionTreeItem,
      destination: CompositionDestination,
    ) => {
      const { compositionFile } = ref.current;
      if (!compositionFile) {
        return false;
      }

      return applyCodemod((project) =>
        item.type === "composition"
          ? moveComposition({
              project,
              compositionFile,
              compositionId: item.compositionId,
              destination,
            })
          : moveFolder({
              project,
              compositionFile,
              folder: { name: item.name, parentName: item.parentName },
              destination,
            }),
      );
    },
    addFolder: (name: string, parentName: string | null) => {
      const { compositionFile } = ref.current;
      if (!compositionFile || name.trim() === "") {
        return false;
      }

      return applyCodemod((project) =>
        addFolder({
          project,
          compositionFile,
          folder: { name: name.trim(), parentName },
        }),
      );
    },
    renameFolder: (folder: FolderReference, newName: string) => {
      const { compositionFile } = ref.current;
      if (
        !compositionFile ||
        newName.trim() === "" ||
        newName.trim() === folder.name
      ) {
        return false;
      }

      return applyCodemod((project) =>
        renameFolder({
          project,
          compositionFile,
          folder,
          newName: newName.trim(),
        }),
      );
    },
    deleteFolder: (folder: FolderReference) => {
      const { compositionFile } = ref.current;
      if (!compositionFile) {
        return false;
      }

      return applyCodemod((project) =>
        unwrapFolder({ project, compositionFile, folder }),
      );
    },
    setDefaultProps: (
      compositionId: string,
      defaultProps: Record<string, CodemodValue>,
    ) => {
      const { compositionFile } = ref.current;
      if (!compositionFile) {
        return false;
      }

      return applyCodemod((project) =>
        setCompositionDefaultProps({
          project,
          compositionFile,
          compositionId,
          defaultProps,
        }),
      );
    },
    setPropsOverride: (props: Record<string, unknown> | null) =>
      dispatch({ type: "set-props-override", props }),
  };
};
