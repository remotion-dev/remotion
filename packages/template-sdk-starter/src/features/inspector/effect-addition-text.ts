import type { EffectAdditionReason } from "@remotion/sdk";

export type StarterEffectAdditionReason =
  | EffectAdditionReason
  | "needs-html-in-canvas";

export const getEffectAdditionText = (
  reason: StarterEffectAdditionReason,
  label: string,
) => {
  const texts: Record<StarterEffectAdditionReason, string> = {
    "not-linked-to-source": `${label} is not linked to the source code, so no effect can be added to it.`,
    audio: `${label} is audio. Effects can only be added to visual layers.`,
    marker: `${label} is a marker. Effects can only be added to layers.`,
    transition: `${label} is a transition. Add effects to the layers around it instead.`,
    "effects-not-inline": `The effects of ${label} are not an inline array in the code, so no effect can be added to them.`,
    "overridden-by-spread": `The effects of ${label} may be overridden by a spread after them in the code, so no effect can be added to them.`,
    "needs-html-in-canvas": `${label} cannot hold effects. Wrap it in <HtmlInCanvas> in the code to add effects to it.`,
  };
  return texts[reason];
};
