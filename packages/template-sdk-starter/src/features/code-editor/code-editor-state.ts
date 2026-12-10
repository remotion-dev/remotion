import type { ProjectFiles } from "../project/project-files";

export type CodeEditorState = {
  openFiles: string[];
  activeFile: string | null;
  revealRequest: {
    filePath: string;
    line: number;
    column: number;
    nonce: number;
  } | null;
};

export type CodeEditorAction =
  | { type: "open-file"; filePath: string }
  | { type: "close-file"; filePath: string }
  | { type: "reveal"; filePath: string; line: number; column: number };

export const createInitialCodeEditorState = (
  activeFile: string | null,
): CodeEditorState => ({
  openFiles: activeFile ? [activeFile] : [],
  activeFile,
  revealRequest: null,
});

export const closeMissingFiles = <State extends CodeEditorState>(
  state: State,
  files: ProjectFiles,
): State => {
  const openFiles = state.openFiles.filter((file) => file in files);
  return {
    ...state,
    openFiles,
    activeFile:
      state.activeFile && state.activeFile in files
        ? state.activeFile
        : (openFiles[0] ?? null),
  };
};

export const reduceCodeEditor = <State extends CodeEditorState>(
  state: State,
  action: CodeEditorAction,
): State => {
  switch (action.type) {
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

    case "reveal":
      return {
        ...state,
        openFiles: state.openFiles.includes(action.filePath)
          ? state.openFiles
          : [...state.openFiles, action.filePath],
        activeFile: action.filePath,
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
