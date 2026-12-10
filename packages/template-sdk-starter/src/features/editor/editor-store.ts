import {
  closeMissingFiles,
  createInitialCodeEditorState,
  reduceCodeEditor,
  type CodeEditorAction,
  type CodeEditorState,
} from "../code-editor/code-editor-state";
import {
  initialCompositionState,
  reduceComposition,
  type CompositionAction,
  type CompositionState,
} from "../compositions/composition-state";
import {
  initialPlaybackState,
  reducePlayback,
  type PlaybackAction,
  type PlaybackState,
} from "../playback/playback-state";
import {
  initialPreviewState,
  reducePreview,
  type PreviewAction,
  type PreviewState,
} from "../preview/preview-state";
import {
  getDocumentState,
  reduceDocument,
  type DocumentAction,
  type DocumentState,
} from "../project/document-state";
import type { ProjectDocumentSnapshot } from "../project/project-document";
import {
  initialRenderState,
  reduceRenders,
  type RenderAction,
  type RenderState,
} from "../render/render-state";

export type Notice = {
  id: number;
  type: "error" | "info";
  message: string;
};

export type LayoutSettings = {
  showSidebar: boolean;
  showInspector: boolean;
  showCode: boolean;
  showTimeline: boolean;
  showAgent: boolean;
  sidebarTab: "compositions" | "files";
  inspectorTab: "inspector" | "renders";
  sidebarWidth: number;
  inspectorWidth: number;
  codeWidth: number;
  timelineHeight: number;
  agentWidth: number;
};

export type EditorState = DocumentState &
  CodeEditorState &
  CompositionState &
  PreviewState &
  PlaybackState &
  RenderState & {
    layout: LayoutSettings;
    notices: Notice[];
    dialog: "shortcuts" | "render" | null;
  };

export type EditorAction =
  | DocumentAction
  | CodeEditorAction
  | CompositionAction
  | PreviewAction
  | PlaybackAction
  | RenderAction
  | { type: "set-layout"; patch: Partial<LayoutSettings> }
  | { type: "notify"; notice: Omit<Notice, "id"> }
  | { type: "dismiss-notice"; id: number }
  | { type: "set-dialog"; dialog: EditorState["dialog"] };

let noticeId = 0;

export const createInitialState = ({
  snapshot,
  activeFile,
}: {
  snapshot: ProjectDocumentSnapshot;
  activeFile: string | null;
}): EditorState => ({
  ...getDocumentState(snapshot),
  ...createInitialCodeEditorState(activeFile),
  ...initialCompositionState,
  ...initialPreviewState,
  ...initialPlaybackState,
  ...initialRenderState,
  layout: {
    showSidebar: true,
    showInspector: true,
    showCode: false,
    showTimeline: true,
    showAgent: false,
    sidebarTab: "compositions",
    inspectorTab: "inspector",
    sidebarWidth: 232,
    inspectorWidth: 300,
    codeWidth: 520,
    timelineHeight: 260,
    agentWidth: 340,
  },
  notices: [],
  dialog: null,
});

export const editorReducer = (
  state: EditorState,
  action: EditorAction,
): EditorState => {
  switch (action.type) {
    case "set-document": {
      const next = reduceDocument(state, action);
      return next.files === state.files
        ? next
        : closeMissingFiles(next, next.files);
    }

    case "open-file":
    case "close-file":
      return reduceCodeEditor(state, action);

    case "reveal":
      return {
        ...reduceCodeEditor(state, action),
        layout: { ...state.layout, showCode: true },
      };

    case "select-composition": {
      const next = reduceComposition(state, action);
      return next === state
        ? state
        : {
            ...next,
            playback: { ...next.playback, inFrame: null, outFrame: null },
          };
    }

    case "set-props-override":
      return reduceComposition(state, action);

    case "set-compile":
    case "set-applied-files":
    case "set-compiled-revision":
    case "set-warnings":
    case "set-runtime-error":
      return reducePreview(state, action);

    case "set-playback":
      return reducePlayback(state, action);

    case "add-render":
    case "update-render":
    case "remove-render":
      return reduceRenders(state, action);

    case "set-layout":
      return { ...state, layout: { ...state.layout, ...action.patch } };

    case "notify":
      return {
        ...state,
        notices: [...state.notices, { ...action.notice, id: ++noticeId }].slice(
          -3,
        ),
      };

    case "dismiss-notice":
      return {
        ...state,
        notices: state.notices.filter((notice) => notice.id !== action.id),
      };

    case "set-dialog":
      return { ...state, dialog: action.dialog };

    default:
      return state;
  }
};
