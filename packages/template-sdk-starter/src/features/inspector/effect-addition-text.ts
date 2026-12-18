import type { EffectAdditionReason } from "@remotion/sdk";

// Remotion Studio wraps such a layer in <HtmlInCanvas> after measuring it in
// the preview. The starter cannot measure across its sandboxed preview.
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
    "needs-html-in-canvas": `${label} cannot hold effects. Wrap it in <HtmlInCanvas> in the code to add effects to it.`,
  };
  return texts[reason];
};
