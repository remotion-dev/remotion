"use client";

import type { SequenceNodePathInfo } from "@remotion/sdk";
import {
  applyCodemodChanges,
  type CodemodNodeResult,
  type CodemodProject,
  type CodemodResult,
  type NodePathRemapping,
  type NodeReference,
} from "@remotion/codemods";
import { useEffect, useMemo, useRef } from "react";
import { createFileActions } from "../code-editor/actions";
import { createCompositionActions } from "../compositions/actions";
import type { CompositionInfo } from "../compositions/compositions";
import { createLayerActions } from "../layers/actions";
import { createClipboardActions } from "../layers/clipboard-actions";
import { createEffectActions } from "../layers/effect-actions";
import type { ResolvedLayer } from "../layers/layers";
import { createPlaybackActions } from "../playback/actions";
import type { PlaybackStore } from "../playback/use-playback";
import type { PreviewHost } from "../preview/bridge";
import { getErrorMessage } from "../preview/use-preview-host";
import type {
  ProjectDocument,
  ProjectDocumentSnapshot,
} from "../project/project-document";
import {
  getChangedFiles,
  getSourceVersion,
  keepSourceVersion,
  toCodemodProject,
  type ProjectFiles,
} from "../project/project-files";
import { createRenderActions } from "../render/actions";
import { createKeyframeActions } from "../timeline/actions";
import type { KeyframedProp } from "../timeline/keyframes";
import type { EditorAction, EditorState } from "./editor-store";

export type ActionContext = {
  state: EditorState;
  entryPoint: string;
  host: PreviewHost | null;
  layers: ResolvedLayer[];
  keyframedProps: KeyframedProp[];
  compositions: CompositionInfo[];
  compositionFile: string | null;
  activeComposition: CompositionInfo | null;
  compositionDurationInFrames: number;
  compositionFps: number;
  compositionWidth: number;
  compositionHeight: number;
};

export type ActionCore = {
  ref: { readonly current: ActionContext };
  sourceState: { readonly current: ProjectDocumentSnapshot };
  document: ProjectDocument;
  dispatch: React.Dispatch<EditorAction>;
  playback: PlaybackStore;
  notify: (message: string) => void;
  notifyError: (error: unknown) => void;
  getProject: () => CodemodProject;
  resolveNode: (node: NodeReference) => NodeReference;
  applyCodemod: (
    run: (project: CodemodProject) => CodemodResult | CodemodNodeResult,
  ) => boolean;
  applyPreviewedCodemod: (
    nodePathInfos: readonly SequenceNodePathInfo[],
    run: (project: CodemodProject) => CodemodResult | CodemodNodeResult,
  ) => boolean;
  requireComposition: () => {
    activeComposition: CompositionInfo;
    compositionFile: string;
  };
  currentFrame: () => number;
};

export const useEditorActions = ({
  context,
  document,
  dispatch,
  playback,
}: {
  context: ActionContext;
  document: ProjectDocument;
  dispatch: React.Dispatch<EditorAction>;
  playback: PlaybackStore;
}) => {
  const ref = useRef(context);
  ref.current = context;
  const sourceState = useRef(document.getSnapshot());
  const outsideChangeListeners = useRef(
    new Set<(changedFiles: readonly string[], files: ProjectFiles) => void>(),
  );

  const { actions, onDocumentChange } = useMemo(() => {
    const notifyError = (error: unknown) => {
      dispatch({
        type: "notify",
        notice: { type: "error", message: getErrorMessage(error) },
      });
    };

    const notify = (message: string) => {
      dispatch({ type: "notify", notice: { type: "info", message } });
    };

    const getProject = () => toCodemodProject(sourceState.current.files);
    let committedRemappings: NodePathRemapping[] | null = null;

    const onDocumentChange = () => {
      const previous = sourceState.current;
      const snapshot = document.getSnapshot();
      sourceState.current = snapshot;
      if (snapshot.revision !== previous.revision) {
        for (const { before, after } of snapshot.rebased)
          keepSourceVersion(before, after);
        const changedFiles = getChangedFiles(previous.files, snapshot.files);
        ref.current.host?.sourceVersions.queueChange({
          version: getSourceVersion(snapshot.files),
          nodePathRemappings: committedRemappings ?? [],
          rewrittenFiles: committedRemappings === null ? changedFiles : [],
        });
        if (snapshot.origin === "outside") {
          for (const listener of outsideChangeListeners.current)
            listener(changedFiles, snapshot.files);
        }
      }

      dispatch({ type: "set-document", snapshot });
    };

    const resolveNode = (node: NodeReference): NodeReference => {
      const current =
        ref.current.host?.sourceVersions.getCurrentNode(node) ?? null;
      if (current === null) return node;
      if (current.type === "unknown") {
        throw new Error(
          "The preview is still updating. Try this layer edit again when it is ready.",
        );
      }

      if (current.type === "removed") {
        throw new Error("This layer was removed by an earlier edit.");
      }

      return current.node;
    };

    const applyCodemod = (
      run: (project: CodemodProject) => CodemodResult | CodemodNodeResult,
    ) => {
      try {
        const project = getProject();
        const result = run(project);
        const { files } = applyCodemodChanges(project, result.changes);
        committedRemappings =
          "nodePathRemappings" in result ? result.nodePathRemappings : [];
        try {
          document.commit(files, { coalesceKey: null });
        } finally {
          committedRemappings = null;
        }

        return true;
      } catch (error) {
        notifyError(error);
        return false;
      }
    };

    const applyPreviewedCodemod = (
      nodePathInfos: readonly SequenceNodePathInfo[],
      run: (project: CodemodProject) => CodemodResult | CodemodNodeResult,
    ) => {
      const { revision } = sourceState.current;
      const ok = applyCodemod(run);
      const optimisticValues =
        ref.current.host?.sourceVersions.optimisticValues;
      for (const nodePathInfo of nodePathInfos) {
        if (sourceState.current.revision === revision) {
          optimisticValues?.clear(nodePathInfo);
        } else {
          optimisticValues?.clearAtSourceVersion(
            nodePathInfo,
            getSourceVersion(sourceState.current.files),
          );
        }
      }

      return ok;
    };

    const requireComposition = () => {
      const { activeComposition, compositionFile } = ref.current;
      if (!activeComposition || !compositionFile) {
        throw new Error("Select a composition first.");
      }

      return { activeComposition, compositionFile };
    };

    const currentFrame = () => playback.getSnapshot().frame;

    const core: ActionCore = {
      ref,
      sourceState,
      document,
      dispatch,
      playback,
      notify,
      notifyError,
      getProject,
      resolveNode,
      applyCodemod,
      applyPreviewedCodemod,
      requireComposition,
      currentFrame,
    };

    const actions = {
      notify,
      notifyError,
      undo: () => document.undo(),
      redo: () => document.redo(),
      subscribeToOutsideChanges: (
        listener: (
          changedFiles: readonly string[],
          files: ProjectFiles,
        ) => void,
      ) => {
        outsideChangeListeners.current.add(listener);
        return () => {
          outsideChangeListeners.current.delete(listener);
        };
      },
      ...createFileActions(core),
      ...createLayerActions(core),
      ...createEffectActions(core),
      ...createClipboardActions(core),
      ...createKeyframeActions(core),
      ...createCompositionActions(core),
      ...createPlaybackActions(core),
      ...createRenderActions(core),
      toggleSidebar: () =>
        dispatch({
          type: "set-layout",
          patch: { showSidebar: !ref.current.state.layout.showSidebar },
        }),
      toggleAgent: () =>
        dispatch({
          type: "set-layout",
          patch: { showAgent: !ref.current.state.layout.showAgent },
        }),
      toggleInspector: () =>
        dispatch({
          type: "set-layout",
          patch: { showInspector: !ref.current.state.layout.showInspector },
        }),
      toggleCode: () =>
        dispatch({
          type: "set-layout",
          patch: { showCode: !ref.current.state.layout.showCode },
        }),
      toggleTimeline: () =>
        dispatch({
          type: "set-layout",
          patch: { showTimeline: !ref.current.state.layout.showTimeline },
        }),
      openDialog: (dialog: EditorState["dialog"]) =>
        dispatch({ type: "set-dialog", dialog }),
    };

    return { actions, onDocumentChange };
  }, [dispatch, document, playback]);

  useEffect(() => {
    const unsubscribe = document.subscribe(onDocumentChange);
    onDocumentChange();
    return unsubscribe;
  }, [document, onDocumentChange]);

  return actions;
};

export type EditorActions = ReturnType<typeof useEditorActions>;
