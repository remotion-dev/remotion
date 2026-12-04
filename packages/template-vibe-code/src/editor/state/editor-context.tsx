"use client";

import type { BrowserComposition } from "@remotion/browser-bundler/runtime";
import type { CodemodProject } from "@remotion/codemods";
import { createContext, useContext } from "react";
import type { AgentTool } from "@/agent/tools";
import type { ProjectLibrary } from "@/hosts/types";
import type { PreviewHost } from "@/preview/bridge";
import type { EditorActions } from "../hooks/use-editor-actions";
import type { PlaybackStore } from "../hooks/use-playback";
import type { CompositionInfo, Registrations } from "../model/compositions";
import type { KeyframedProp } from "../model/keyframes";
import type { Layer } from "../model/layers";
import type { EditorAction, EditorState } from "./editor-store";

export type AgentPanelComponent = React.ComponentType<{
  readonly tools: readonly AgentTool[];
  /** The project that the conversation belongs to, `null` if there is one only. */
  readonly project: string | null;
}>;

export type EditorContextValue = {
  state: EditorState;
  dispatch: React.Dispatch<EditorAction>;
  /** The file that calls registerRoot(); it cannot be renamed or deleted. */
  entryPoint: string;
  host: PreviewHost | null;
  hostError: string | null;
  playback: PlaybackStore;
  layers: Layer[];
  /** The props of the layers that are animated with `interpolate()`. */
  keyframedProps: KeyframedProp[];
  project: CodemodProject;
  /** The composition and folder tree of `compositionFile`. */
  registrations: Registrations;
  compositions: CompositionInfo[];
  compositionFile: string | null;
  /** The file that defines the component of the active composition. */
  mainFile: string | null;
  activeComposition: CompositionInfo | null;
  /** Metadata of the composition currently mounted in the preview. */
  composition: BrowserComposition | null;
  actions: EditorActions;
  /** The projects of the store, `null` if it holds only this one. */
  projects: ProjectLibrary | null;
  /** The panel of the agent that runs in the page and the tools it works with. */
  agent: { Panel: AgentPanelComponent; tools: readonly AgentTool[] } | null;
};

export const EditorContext = createContext<EditorContextValue | null>(null);

export const useEditor = () => {
  const context = useContext(EditorContext);
  if (!context) {
    throw new Error("useEditor() must be used inside <Editor>");
  }

  return context;
};
