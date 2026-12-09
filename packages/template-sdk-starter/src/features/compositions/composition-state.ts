export type CompositionState = {
  compositionId: string | null;
  propsOverride: Record<string, unknown> | null;
};

export type CompositionAction =
  | { type: "select-composition"; compositionId: string | null }
  | { type: "set-props-override"; props: Record<string, unknown> | null };

export const initialCompositionState: CompositionState = {
  compositionId: null,
  propsOverride: null,
};

export const reduceComposition = <State extends CompositionState>(
  state: State,
  action: CompositionAction,
): State => {
  switch (action.type) {
    case "select-composition":
      return state.compositionId === action.compositionId
        ? state
        : {
            ...state,
            compositionId: action.compositionId,
            propsOverride: null,
          };

    case "set-props-override":
      return { ...state, propsOverride: action.props };

    default:
      return state;
  }
};
