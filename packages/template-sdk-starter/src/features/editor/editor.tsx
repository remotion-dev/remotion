"use client";

import type { EditorSequencePropChange } from "@remotion/sdk";
import { resolveCompositionComponent } from "@remotion/codemods";
import type { SourceFileEdit } from "../project/source-files";
import { getPreviewInputProps } from "./resolve-props-tokens";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useSyncExternalStore,
} from "react";
import { useAgentTools } from "../agent/use-agent-tools";
import type { ProjectDocument } from "../project/project-document";
import type { ProjectLibrary } from "../project/hosts/types";
import {
  getPreviewPropStatusesKey,
  type PreviewClipboardEvent,
  type PreviewKeyEvent,
  type PreviewPropStatuses,
} from "../preview/bridge";
import { TooltipProvider } from "../../components/ui/tooltip";
import { EditorLayout } from "./editor-layout";
import { Notices } from "./notices";
import { RenderDialog } from "../render/render-dialog";
import { ShortcutsDialog } from "../shortcuts/shortcuts-dialog";
import { useCompiler } from "../preview/use-compiler";
import { useEditorActions } from "./use-editor-actions";
import { useEditorShortcuts } from "../shortcuts/use-editor-shortcuts";
import { useLayers } from "../layers/use-layers";
import { usePlaybackStore } from "../playback/use-playback";
import { getLayerPropStatuses } from "../preview/prop-statuses";
import { usePreviewHost } from "../preview/use-preview-host";
import {
  findCompositionFile,
  getRegistrations,
} from "../compositions/compositions";
import { getKeyframedProps } from "../timeline/keyframes";
import { toCodemodProject, type ProjectFiles } from "../project/project-files";
import {
  type AgentPanelComponent,
  EditorContext,
  type EditorContextValue,
} from "./editor-context";
import { createInitialState, editorReducer } from "./editor-store";

const noopSubscribe = () => () => {};

declare global {
  interface Window {
    remotionSdkStarterEditor?: { files: ProjectFiles };
  }
}

export const Editor: React.FC<{
  readonly document: ProjectDocument;
  readonly writeOutside: (changes: readonly SourceFileEdit[]) => Promise<void>;
  readonly entryPoint: string;
  readonly previewOrigin: string | null;
  readonly projects: ProjectLibrary | null;
  readonly agentPanel: AgentPanelComponent | null;
}> = ({
  document,
  writeOutside,
  entryPoint,
  previewOrigin,
  projects,
  agentPanel,
}) => {
  const [state, dispatch] = useReducer(editorReducer, document, (source) => {
    const snapshot = source.getSnapshot();
    const { files } = snapshot;
    const project = toCodemodProject(files);
    const compositionFile = findCompositionFile(project);
    const first = getRegistrations(project, compositionFile).compositions[0];
    let activeFile = compositionFile;
    if (first && compositionFile) {
      try {
        activeFile = resolveCompositionComponent({
          project,
          compositionFile,
          compositionId: first.id,
        }).filePath;
      } catch {
        // Fall back to the composition file.
      }
    }

    return createInitialState({
      snapshot,
      activeFile: activeFile ?? Object.keys(files)[0] ?? null,
    });
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const project = useMemo(() => toCodemodProject(state.files), [state.files]);
  const compiledProject = useMemo(
    () => (state.appliedFiles ? toCodemodProject(state.appliedFiles) : project),
    [project, state.appliedFiles],
  );
  const compositionFile = useMemo(
    () => findCompositionFile(project),
    [project],
  );
  const registrations = useMemo(
    () => getRegistrations(project, compositionFile),
    [compositionFile, project],
  );
  const { compositions } = registrations;
  const activeComposition = useMemo(
    () =>
      compositions.find(
        (composition) => composition.id === state.compositionId,
      ) ?? null,
    [compositions, state.compositionId],
  );

  useEffect(() => {
    if (!activeComposition && compositions.length > 0) {
      dispatch({
        type: "select-composition",
        compositionId: compositions[0].id,
      });
    }
  }, [activeComposition, compositions]);

  const mainFile = useMemo(() => {
    if (!activeComposition || !compositionFile) {
      return null;
    }

    try {
      return resolveCompositionComponent({
        project,
        compositionFile,
        compositionId: activeComposition.id,
      }).filePath;
    } catch {
      return null;
    }
  }, [activeComposition, compositionFile, project]);

  const previousCompositionId = useRef(state.compositionId);
  useEffect(() => {
    if (previousCompositionId.current === state.compositionId) {
      return;
    }

    previousCompositionId.current = state.compositionId;
    if (mainFile) {
      dispatch({ type: "open-file", filePath: mainFile });
    }
  }, [mainFile, state.compositionId]);

  const onPreviewError = useCallback((message: string) => {
    dispatch({ type: "set-runtime-error", message });
  }, []);
  const shortcutsRef = useRef<ReturnType<typeof useEditorShortcuts> | null>(
    null,
  );
  const onPreviewKeyDown = useCallback((event: PreviewKeyEvent) => {
    shortcutsRef.current?.handleKey(event, true);
  }, []);
  const onPreviewClipboardEvent = useCallback(
    (event: PreviewClipboardEvent) => {
      shortcutsRef.current?.handleClipboardEvent(event, null);
    },
    [],
  );
  const onArrowKeyReleased = useCallback(() => {
    shortcutsRef.current?.finishNudge();
  }, []);
  const changeCommittedHandlerRef = useRef<
    (changes: readonly EditorSequencePropChange[]) => void
  >(() => undefined);
  const onPreviewChangeCommitted = useCallback(
    (changes: readonly EditorSequencePropChange[]) =>
      changeCommittedHandlerRef.current(changes),
    [],
  );

  const {
    host,
    error: hostError,
    reloadPreview,
  } = usePreviewHost({
    iframeRef,
    previewOrigin,
    onError: onPreviewError,
    onKeyDown: onPreviewKeyDown,
    onClipboardEvent: onPreviewClipboardEvent,
    onMediaDrop: ({ url, dropPosition }) =>
      void actions.addMedia({
        url,
        acceptDataUrl: false,
        dropPosition,
        frame: playback.getSnapshot().frame,
        preferCompositionStart: true,
      }),
    onArrowKeyReleased,
    onChangeCommitted: onPreviewChangeCommitted,
  });
  const playback = usePlaybackStore({ host, onError: onPreviewError });
  const composition = useSyncExternalStore(
    host?.subscribe ?? noopSubscribe,
    () => host?.getSnapshot().composition ?? null,
    () => null,
  );
  const layers = useLayers({ host, compiledProject });

  const selection = useMemo(
    () =>
      activeComposition
        ? {
            compositionId: activeComposition.id,
            inputProps: state.propsOverride
              ? getPreviewInputProps({
                  propsOverride: state.propsOverride,
                  defaultProps: activeComposition.defaultProps,
                })
              : {},
          }
        : null,
    [activeComposition, state.propsOverride],
  );

  useEffect(() => {
    if (hostError) {
      dispatch({
        type: "set-compile",
        compile: { type: "error", message: hostError, diagnostics: [] },
      });
    }
  }, [hostError]);

  const {
    loop,
    playbackRate,
    inFrame,
    outFrame,
    zoom,
    showOutlines,
    checkerboard,
  } = state.playback;
  useEffect(() => {
    host?.setOptions({
      loop,
      playbackRate,
      inFrame,
      outFrame,
      zoom,
      showOutlines,
      checkerboard,
    });
  }, [
    checkerboard,
    host,
    inFrame,
    loop,
    outFrame,
    playbackRate,
    showOutlines,
    zoom,
  ]);

  const compositionDurationInFrames =
    composition?.durationInFrames ?? activeComposition?.durationInFrames ?? 1;
  const compositionFps = composition?.fps ?? activeComposition?.fps ?? 30;
  const compositionWidth =
    composition?.width ?? activeComposition?.width ?? 1920;
  const compositionHeight =
    composition?.height ?? activeComposition?.height ?? 1080;

  const keyframedProps = useMemo(
    () =>
      getKeyframedProps({
        layers,
        project,
        videoConfig: {
          width: compositionWidth,
          height: compositionHeight,
          fps: compositionFps,
          durationInFrames: compositionDurationInFrames,
        },
      }),
    [
      compositionDurationInFrames,
      compositionFps,
      compositionHeight,
      compositionWidth,
      layers,
      project,
    ],
  );

  const actions = useEditorActions({
    context: {
      state,
      entryPoint,
      host,
      layers,
      keyframedProps,
      compositions,
      compositionFile,
      activeComposition,
      compositionDurationInFrames,
      compositionFps,
      compositionWidth,
      compositionHeight,
    },
    document,
    dispatch,
    playback,
  });

  useEffect(() => {
    actions.selectNewLayers();
  }, [actions, layers, state.appliedFiles, state.files]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") {
      return;
    }

    window.remotionSdkStarterEditor = { files: state.files };
    return () => {
      delete window.remotionSdkStarterEditor;
    };
  }, [state.files]);

  const agentTools = useAgentTools({
    host,
    state,
    layers,
    playback,
    entryPoint,
    writeOutside,
  });

  useCompiler({
    host,
    reloadPreview,
    files: state.files,
    sourceRevision: state.sourceRevision,
    entryPoint,
    selection,
    dispatch,
  });

  shortcutsRef.current = useEditorShortcuts({
    actions,
    playback,
    context: {
      state,
      host,
      layers,
      project,
      compositions,
      fps: compositionFps,
    },
  });
  changeCommittedHandlerRef.current = (changes) => {
    void actions.commitSequencePropChanges(changes);
  };
  // The canvas asks how the props of a layer are written when a gesture
  // starts. The answer cannot wait for a message, so the preview gets it for
  // every layer ahead of time.
  useEffect(() => {
    if (!host) {
      return;
    }

    const statuses: PreviewPropStatuses = {};
    for (const { nodePathInfo } of layers) {
      const key = getPreviewPropStatusesKey(nodePathInfo);
      const layerStatuses =
        statuses[key] ?? getLayerPropStatuses({ host, project, nodePathInfo });
      if (layerStatuses !== null) {
        statuses[key] = layerStatuses;
      }
    }

    host.setPropStatuses(statuses);
  }, [host, layers, project]);

  useEffect(() => {
    if (state.notices.length === 0) {
      return;
    }

    const [oldest] = state.notices;
    const timeout = window.setTimeout(
      () => dispatch({ type: "dismiss-notice", id: oldest.id }),
      oldest.type === "error" ? 8000 : 3500,
    );
    return () => window.clearTimeout(timeout);
  }, [state.notices]);

  const { writeError } = state;
  useEffect(() => {
    if (writeError !== null) {
      dispatch({
        type: "notify",
        notice: {
          type: "error",
          message: `Could not write the project: ${writeError}`,
        },
      });
    }
  }, [writeError]);

  const unwritten = state.pendingWrites > 0;
  useEffect(() => {
    if (!unwritten) {
      return;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unwritten]);

  const value: EditorContextValue = {
    state,
    dispatch,
    entryPoint,
    host,
    hostError,
    playback,
    layers,
    keyframedProps,
    project,
    registrations,
    compositions,
    compositionFile,
    mainFile,
    activeComposition,
    composition,
    actions,
    projects,
    agent: useMemo(
      () => (agentPanel ? { Panel: agentPanel, tools: agentTools } : null),
      [agentPanel, agentTools],
    ),
  };

  return (
    <EditorContext.Provider value={value}>
      <TooltipProvider>
        <EditorLayout iframeRef={iframeRef} />
        <ShortcutsDialog />
        <RenderDialog />
        <Notices />
      </TooltipProvider>
    </EditorContext.Provider>
  );
};
