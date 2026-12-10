import type { BrowserBundlerDiagnostic } from "@remotion/browser-bundler";
import type { ProjectFiles } from "../project/project-files";

export type CompileStatus =
  | { type: "booting"; message: string }
  | { type: "compiling" }
  | { type: "ready" }
  | {
      type: "error";
      message: string;
      diagnostics: BrowserBundlerDiagnostic[];
    };

export type PreviewState = {
  appliedFiles: ProjectFiles | null;
  compiledRevision: number | null;
  compile: CompileStatus;
  warnings: string[];
  runtimeError: string | null;
};

export type PreviewAction =
  | { type: "set-compile"; compile: CompileStatus }
  | { type: "set-applied-files"; files: ProjectFiles }
  | { type: "set-compiled-revision"; revision: number }
  | { type: "set-warnings"; warnings: string[] }
  | { type: "set-runtime-error"; message: string | null };

export const initialPreviewState: PreviewState = {
  appliedFiles: null,
  compiledRevision: null,
  compile: { type: "booting", message: "Starting the preview…" },
  warnings: [],
  runtimeError: null,
};

export const reducePreview = <State extends PreviewState>(
  state: State,
  action: PreviewAction,
): State => {
  switch (action.type) {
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

    default:
      return state;
  }
};
