import type { TimelineCopy, TimelineCut, TimelinePaste } from "@remotion/sdk";

// The starter does not copy and paste keyframes and easings yet.
type KeyframesOrEasing = { type: "keyframes" | "easing" };
type RefusedCopy = Exclude<
  Extract<TimelineCopy, { canCopy: false }>,
  KeyframesOrEasing
>;
type RefusedCut = Extract<TimelineCut, { canCut: false }>;
type RefusedPaste = Exclude<
  Extract<TimelinePaste, { canPaste: false }>,
  KeyframesOrEasing
>;

const sourceUnknown =
  "The source code of this layer could not be read. Try again when the preview is ready.";
const effectsNotSupported = "This layer cannot hold effects.";
const notEditable =
  "The value cannot be pasted, because this prop cannot be edited.";
const incompatible = "The copied value does not fit this prop.";
const unsupportedVersion =
  "This was copied with a different version of Remotion and cannot be pasted.";

const getEffectTexts = (action: "copied" | "cut") => ({
  "mixed-selection": `Only effects can be ${action} together. Select no other items.`,
  "source-unknown": sourceUnknown,
  "not-copyable": `The effects cannot be ${action}, because one of them is computed in the code.`,
  "unsupported-import": `The effects cannot be ${action}, because the import of one of them is not supported.`,
});

const valueTexts = {
  "multiple-selected": "Select one prop to copy its value.",
  "source-unknown": sourceUnknown,
  "not-copyable":
    "This value cannot be copied. It is not set, it is computed in the code, or its type is not supported.",
};

const pasteTexts: {
  [Type in NonNullable<RefusedPaste["type"]>]: Record<
    Extract<RefusedPaste, { type: Type }>["reason"],
    string
  >;
} = {
  effects: {
    "unsupported-version": unsupportedVersion,
    "nothing-selected": "Select a layer to paste the effects onto.",
    "multiple-layers": "Select a single layer to paste the effects onto.",
    "effects-not-supported": effectsNotSupported,
  },
  "layer-prop": {
    "unsupported-version": unsupportedVersion,
    "nothing-selected": "Select the layers to paste the value onto.",
    "different-prop": "The value was copied from a different prop.",
    "source-unknown": sourceUnknown,
    "not-editable": notEditable,
    incompatible,
  },
  "effect-prop": {
    "unsupported-version": unsupportedVersion,
    "nothing-selected": "Select effects of the same type to paste the value.",
    "effects-not-supported": effectsNotSupported,
    "different-effect": "The value was copied from a different effect.",
    "different-prop": "This effect does not have the prop that was copied.",
    "source-unknown": sourceUnknown,
    "not-editable": notEditable,
    incompatible,
  },
};

export const getCopyReasonText = (copy: RefusedCopy): string | null => {
  if (copy.type === null) return null;
  return copy.type === "effects"
    ? getEffectTexts("copied")[copy.reason]
    : valueTexts[copy.reason];
};

export const getCutReasonText = ({ reason }: RefusedCut): string | null =>
  reason === "nothing-selected" ? null : getEffectTexts("cut")[reason];

export const getPasteReasonText = (paste: RefusedPaste): string | null => {
  switch (paste.type) {
    case null:
      return null;
    case "effects":
      return pasteTexts.effects[paste.reason];
    case "layer-prop":
      return pasteTexts["layer-prop"][paste.reason];
    case "effect-prop":
      return pasteTexts["effect-prop"][paste.reason];
    default:
      throw new Error(`Unexpected paste: ${paste satisfies never}`);
  }
};
