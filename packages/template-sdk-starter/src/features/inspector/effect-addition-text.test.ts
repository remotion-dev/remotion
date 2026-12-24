import { expect, test } from "bun:test";
import {
  getEffectAdditionText,
  type StarterEffectAdditionReason,
} from "./effect-addition-text";

test("a layer that cannot get an effect has a text for each reason", () => {
  const texts: Record<StarterEffectAdditionReason, string> = {
    "not-linked-to-source":
      "Title is not linked to the source code, so no effect can be added to it.",
    audio: "Title is audio. Effects can only be added to visual layers.",
    marker: "Title is a marker. Effects can only be added to layers.",
    transition:
      "Title is a transition. Add effects to the layers around it instead.",
    "effects-not-inline":
      "The effects of Title are not an inline array in the code, so no effect can be added to them.",
    "overridden-by-spread":
      "The effects of Title may be overridden by a spread after them in the code, so no effect can be added to them.",
    "needs-html-in-canvas":
      "Title cannot hold effects. Wrap it in <HtmlInCanvas> in the code to add effects to it.",
  };

  for (const [reason, text] of Object.entries(texts)) {
    expect(
      getEffectAdditionText(reason as StarterEffectAdditionReason, "Title"),
    ).toBe(text);
  }
});
