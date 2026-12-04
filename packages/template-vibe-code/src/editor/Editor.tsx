"use client";

import type {
  CanvasSequencePropChange,
  CanvasSequencePropStatusResolver,
} from "@remotion/sdk";
import { resolveCompositionComponent } from "@remotion/codemods";
import type { SourceFileEdit } from "@/document/source-files";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useSyncExternalStore,
} from "react";
import { useAgentTools } from "@/agent/use-agent-tools";
import type { ProjectDocument } from "@/document/project-document";
import type { ProjectLibrary } from "@/hosts/types";
import type { PreviewKeyEvent } from "@/preview/bridge";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditorLayout } from "./components/EditorLayout";
import { Notices } from "./components/Notices";
import { RenderDialog } from "./components/RenderDialog";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { useCompiler } from "./hooks/use-compiler";
import { useEditorActions } from "./hooks/use-editor-actions";
import { useEditorShortcuts } from "./hooks/use-editor-shortcuts";
import { useLayers } from "./hooks/use-layers";
import { usePlaybackStore } from "./hooks/use-playback";
import { usePreviewHost } from "./hooks/use-preview-host";
import { findCompositionFile, getRegistrations } from "./model/compositions";
import { getKeyframedProps } from "./model/keyframes";
import { getNodeReference, getSequencePropStatuses } from "./model/layers";
import { toCodemodProject, type ProjectFiles } from "./model/project";
import {
  type AgentPanelComponent,
  EditorContext,
  type EditorContextValue,
} from "./state/editor-context";
import { createInitialState, editorReducer } from "./state/editor-store";

const noopSubscribe = () => () => {};

declare global {
  interface Window {
    /** Development only: the files that the editor shows. */
    remotionVibeCodeEditor?: { files: ProjectFiles };
  }
}

/**
 * Edits the files of `document`: every edit is committed to it, and every
 * change of it that the editor did not make is treated like a file edited
 * outside Remotion Studio. To edit another document, mount another editor.
 *
 * Agents read the selection, the errors, the layers and rendered frames
 * through the tools in src/agent, and change files with them. A file that a
 * tool writes goes to the store through `writeOutside` and comes back like
 * the edit of another program.
 * `projects` lists the other projects of the store, `null` if it has one.
 * `agentPanel` is the panel of an agent that runs in the page, `null` if the
 * shell has none. It is a prop so that only a shell that wants the agent
 * bundles its code.
 */
export const Editor: React.FC<{
  readonly document: ProjectDocument;
  readonly writeOutside: (changes: readonly SourceFileEdit[]) => Promise<void>;
  readonly entryPoint: string;
  readonly projects: ProjectLibrary | null;
  readonly agentPanel: AgentPanelComponent | null;
}> = ({ document, writeOutside, entryPoint, projects, agentPanel }) => {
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

  // Switching compositions opens the file that defines it.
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
  const shortcutHandlerRef = useRef<(event: PreviewKeyEvent) => boolean>(
    () => false,
  );
  const onPreviewKeyDown = useCallback(
    (event: PreviewKeyEvent) => shortcutHandlerRef.current(event),
    [],
  );
  // The actions are created below, after the host they operate on exists.
  const sequencePropsChangeHandlerRef = useRef<
    (changes: readonly CanvasSequencePropChange[]) => void
  >(() => undefined);
  const onPreviewSequencePropsChange = useCallback(
    (changes: readonly CanvasSequencePropChange[]) =>
      sequencePropsChangeHandlerRef.current(changes),
    [],
  );
  const sequencePropStatusResolverRef =
    useRef<CanvasSequencePropStatusResolver>(() => null);
  const getPreviewSequencePropStatuses =
    useCallback<CanvasSequencePropStatusResolver>(
      (nodePathInfo, keys) =>
        sequencePropStatusResolverRef.current(nodePathInfo, keys),
      [],
    );

  const { host, error: hostError } = usePreviewHost({
    iframeRef,
    onError: onPreviewError,
    onKeyDown: onPreviewKeyDown,
    onSequencePropsChange: onPreviewSequencePropsChange,
    getSequencePropStatuses: getPreviewSequencePropStatuses,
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
            inputProps: state.propsOverride ?? {},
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

  // The animated props of the layers, for the keyframe rows of the timeline.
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
    if (process.env.NODE_ENV !== "development") {
      return;
    }

    window.remotionVibeCodeEditor = { files: state.files };
    return () => {
      delete window.remotionVibeCodeEditor;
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
    files: state.files,
    sourceRevision: state.sourceRevision,
    entryPoint,
    selection,
    dispatch,
  });

  shortcutHandlerRef.current = useEditorShortcuts({
    actions,
    playback,
    context: { state, host, layers, compositions, fps: compositionFps },
  });
  sequencePropsChangeHandlerRef.current = (changes) => {
    void actions.commitSequencePropChanges(changes);
  };
  // The canvas asks before a move starts. The move is written to the current
  // files, which the preview may not show yet, so the node is analyzed where
  // the edits since then left it.
  sequencePropStatusResolverRef.current = (nodePathInfo, keys) => {
    const node = getNodeReference({ type: "sequence", nodePathInfo });
    const current =
      node && host ? host.controller.getCurrentSequenceNodePath(node) : null;
    return getSequencePropStatuses({
      project,
      node:
        current === null ? node : current.type === "ok" ? current.node : null,
      keys,
      videoConfig: nodePathInfo.sequenceSubscriptionKey.videoConfigValues ?? {
        width: compositionWidth,
        height: compositionHeight,
        fps: compositionFps,
        durationInFrames: compositionDurationInFrames,
      },
    });
  };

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

  // Edits that did not reach the host yet would be lost.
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
