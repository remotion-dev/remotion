"use client";

import type { CodemodProject } from "@remotion/codemods";
import { createContext, useContext } from "react";
import type { AgentTool } from "../agent/tools";
import type { ProjectLibrary } from "../project/hosts/types";
import type { PreviewComposition, PreviewHost } from "../preview/bridge";
import type { EditorActions } from "./use-editor-actions";
import type { PlaybackStore } from "../playback/use-playback";
import type {
  CompositionInfo,
  Registrations,
} from "../compositions/compositions";
import type { KeyframedProp } from "../timeline/keyframes";
import type { ResolvedLayer } from "../layers/layers";
import type { EditorAction, EditorState } from "./editor-store";

export type AgentPanelComponent = React.ComponentType<{
  readonly tools: readonly AgentTool[];
  readonly project: string | null;
}>;

export type EditorContextValue = {
  state: EditorState;
  dispatch: React.Dispatch<EditorAction>;
  entryPoint: string;
  host: PreviewHost | null;
  hostError: string | null;
  playback: PlaybackStore;
  layers: ResolvedLayer[];
  keyframedProps: KeyframedProp[];
  project: CodemodProject;
  registrations: Registrations;
  compositions: CompositionInfo[];
  compositionFile: string | null;
  mainFile: string | null;
  activeComposition: CompositionInfo | null;
  composition: PreviewComposition | null;
  actions: EditorActions;
  projects: ProjectLibrary | null;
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
