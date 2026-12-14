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

export type RenderState = { renders: RenderJob[] };

export type RenderAction =
  | { type: "add-render"; job: RenderJob }
  | { type: "update-render"; id: string; patch: Partial<RenderJob> }
  | { type: "remove-render"; id: string };

export const initialRenderState: RenderState = { renders: [] };

export const reduceRenders = <State extends RenderState>(
  state: State,
  action: RenderAction,
): State => {
  switch (action.type) {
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

    default:
      return state;
  }
};
