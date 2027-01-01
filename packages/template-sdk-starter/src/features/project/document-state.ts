import type { ProjectDocumentSnapshot } from "./project-document";
import type { ProjectFiles } from "./project-files";

export type DocumentState = {
  files: ProjectFiles;
  sourceRevision: number;
  canUndo: boolean;
  canRedo: boolean;
  pendingWrites: number;
  writeError: string | null;
};

export type DocumentAction = {
  type: "set-document";
  snapshot: ProjectDocumentSnapshot;
};

export const getDocumentState = (
  snapshot: ProjectDocumentSnapshot,
): DocumentState => ({
  files: snapshot.files,
  sourceRevision: snapshot.revision,
  canUndo: snapshot.canUndo,
  canRedo: snapshot.canRedo,
  pendingWrites: snapshot.pendingWrites,
  writeError: snapshot.writeError,
});

export const reduceDocument = <State extends DocumentState>(
  state: State,
  action: DocumentAction,
): State => {
  const next = getDocumentState(action.snapshot);
  return next.files === state.files &&
    next.sourceRevision === state.sourceRevision &&
    next.canUndo === state.canUndo &&
    next.canRedo === state.canRedo &&
    next.pendingWrites === state.pendingWrites &&
    next.writeError === state.writeError
    ? state
    : { ...state, ...next };
};
