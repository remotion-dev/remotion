import type { BrowserBundlerDiagnostic } from "@remotion/browser-bundler";
import type { ProjectDocumentSnapshot } from "@/document/project-document";
import type { PreviewZoom } from "@/preview/bridge";
import type { ProjectFiles } from "../model/project";

export type CompileStatus =
  | { type: "booting"; message: string }
  | { type: "compiling" }
  | { type: "ready" }
  | {
      type: "error";
      message: string;
      /** Per problem, with the file and position when the compiler knows them. */
      diagnostics: BrowserBundlerDiagnostic[];
    };

export type RenderJob = {
  id: string;
  compositionId: string;
  fileName: string;
  kind: "media" | "still";
  status: "rendering" | "done" | "error" | "cancelled";
  progress: number;
  url: string | null;
  sizeInBytes: number | null;
  error: string | null;
  startedAt: number;
  finishedAt: number | null;
};

export type Notice = {
  id: number;
  type: "error" | "info";
  message: string;
};

export type PlaybackSettings = {
  loop: boolean;
  playbackRate: number;
  inFrame: number | null;
  outFrame: number | null;
  zoom: PreviewZoom;
  showOutlines: boolean;
  checkerboard: boolean;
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

export type EditorState = {
  // The document as it was last rendered: its files, its revision and what
  // it can do. The document itself is the source of truth.
  files: ProjectFiles;
  sourceRevision: number;
  canUndo: boolean;
  canRedo: boolean;
  pendingWrites: number;
  writeError: string | null;
  // The files of the last bundle that was applied to the preview. The
  // mounted sequences report source locations from these files.
  appliedFiles: ProjectFiles | null;
  // The `sourceRevision` that the compiler finished last, with a bundle in
  // the preview or with an error.
  compiledRevision: number | null;
  openFiles: string[];
  activeFile: string | null;
  compositionId: string | null;
  propsOverride: Record<string, unknown> | null;
  compile: CompileStatus;
  warnings: string[];
  runtimeError: string | null;
  playback: PlaybackSettings;
  layout: LayoutSettings;
  renders: RenderJob[];
  notices: Notice[];
  dialog: "shortcuts" | "render" | null;
  revealRequest: {
    filePath: string;
    line: number;
    column: number;
    nonce: number;
  } | null;
};

export type EditorAction =
  | { type: "set-document"; snapshot: ProjectDocumentSnapshot }
  | { type: "open-file"; filePath: string }
  | { type: "close-file"; filePath: string }
  | { type: "select-composition"; compositionId: string | null }
  | { type: "set-props-override"; props: Record<string, unknown> | null }
  | { type: "set-compile"; compile: CompileStatus }
  | { type: "set-applied-files"; files: ProjectFiles }
  | { type: "set-compiled-revision"; revision: number }
  | { type: "set-warnings"; warnings: string[] }
  | { type: "set-runtime-error"; message: string | null }
  | { type: "set-playback"; patch: Partial<PlaybackSettings> }
  | { type: "set-layout"; patch: Partial<LayoutSettings> }
  | { type: "add-render"; job: RenderJob }
  | { type: "update-render"; id: string; patch: Partial<RenderJob> }
  | { type: "remove-render"; id: string }
  | { type: "notify"; notice: Omit<Notice, "id"> }
  | { type: "dismiss-notice"; id: number }
  | { type: "set-dialog"; dialog: EditorState["dialog"] }
  | {
      type: "reveal";
      filePath: string;
      line: number;
      column: number;
    };

let noticeId = 0;

export const createInitialState = ({
  snapshot,
  activeFile,
}: {
  snapshot: ProjectDocumentSnapshot;
  activeFile: string | null;
}): EditorState => ({
  files: snapshot.files,
  sourceRevision: snapshot.revision,
  canUndo: snapshot.canUndo,
  canRedo: snapshot.canRedo,
  pendingWrites: snapshot.pendingWrites,
  writeError: snapshot.writeError,
  appliedFiles: null,
  compiledRevision: null,
  openFiles: activeFile ? [activeFile] : [],
  activeFile,
  compositionId: null,
  propsOverride: null,
  compile: { type: "booting", message: "Starting the preview…" },
  warnings: [],
  runtimeError: null,
  playback: {
    loop: true,
    playbackRate: 1,
    inFrame: null,
    outFrame: null,
    zoom: "fit",
    showOutlines: true,
    checkerboard: false,
  },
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
  renders: [],
  notices: [],
  dialog: null,
  revealRequest: null,
});

export const editorReducer = (
  state: EditorState,
  action: EditorAction,
): EditorState => {
  switch (action.type) {
    case "set-document": {
      const { files, revision, canUndo, canRedo, pendingWrites, writeError } =
        action.snapshot;
      if (
        files === state.files &&
        revision === state.sourceRevision &&
        canUndo === state.canUndo &&
        canRedo === state.canRedo &&
        pendingWrites === state.pendingWrites &&
        writeError === state.writeError
      ) {
        return state;
      }

      const openFiles =
        files === state.files
          ? state.openFiles
          : state.openFiles.filter((file) => file in files);
      return {
        ...state,
        files,
        sourceRevision: revision,
        canUndo,
        canRedo,
        pendingWrites,
        writeError,
        openFiles,
        activeFile:
          state.activeFile && state.activeFile in files
            ? state.activeFile
            : (openFiles[0] ?? null),
      };
    }

    case "open-file":
      return {
        ...state,
        openFiles: state.openFiles.includes(action.filePath)
          ? state.openFiles
          : [...state.openFiles, action.filePath],
        activeFile: action.filePath,
      };

    case "close-file": {
      const openFiles = state.openFiles.filter(
        (file) => file !== action.filePath,
      );
      const index = state.openFiles.indexOf(action.filePath);
      return {
        ...state,
        openFiles,
        activeFile:
          state.activeFile === action.filePath
            ? (openFiles[Math.min(index, openFiles.length - 1)] ?? null)
            : state.activeFile,
      };
    }

    case "select-composition":
      return state.compositionId === action.compositionId
        ? state
        : {
            ...state,
            compositionId: action.compositionId,
            propsOverride: null,
            playback: { ...state.playback, inFrame: null, outFrame: null },
          };

    case "set-props-override":
      return { ...state, propsOverride: action.props };

    case "set-compile":
      return { ...state, compile: action.compile };
    case "set-applied-files":
      return { ...state, appliedFiles: action.files };

    case "set-compiled-revision":
      return { ...state, compiledRevision: action.revision };

    case "set-warnings":
      return { ...state, warnings: action.warnings };

    case "set-runtime-error":
      return state.runtimeError === action.message
        ? state
        : { ...state, runtimeError: action.message };

    case "set-playback":
      return { ...state, playback: { ...state.playback, ...action.patch } };

    case "set-layout":
      return { ...state, layout: { ...state.layout, ...action.patch } };

    case "add-render":
      return { ...state, renders: [action.job, ...state.renders] };

    case "update-render":
      return {
        ...state,
        renders: state.renders.map((job) =>
          job.id === action.id ? { ...job, ...action.patch } : job,
        ),
      };

    case "remove-render":
      return {
        ...state,
        renders: state.renders.filter((job) => job.id !== action.id),
      };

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

    case "reveal":
      return {
        ...state,
        openFiles: state.openFiles.includes(action.filePath)
          ? state.openFiles
          : [...state.openFiles, action.filePath],
        activeFile: action.filePath,
        layout: { ...state.layout, showCode: true },
        revealRequest: {
          filePath: action.filePath,
          line: action.line,
          column: action.column,
          nonce: (state.revealRequest?.nonce ?? 0) + 1,
        },
      };

    default:
      return state;
  }
};
