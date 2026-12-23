import { expect, test } from "bun:test";
import {
  getCopyReasonText,
  getCutReasonText,
  getPasteReasonText,
} from "./clipboard-texts";

type Copy = Parameters<typeof getCopyReasonText>[0];
type Cut = Parameters<typeof getCutReasonText>[0];
type Paste = Parameters<typeof getPasteReasonText>[0];

const sourceUnknown =
  "The source code of this layer could not be read. Try again when the preview is ready.";

test("a refused copy or cut has a text for each reason", () => {
  const effects = {
    "mixed-selection":
      "Only effects can be copied together. Select no other items.",
    "source-unknown": sourceUnknown,
    "not-copyable":
      "The effects cannot be copied, because one of them is computed in the code.",
    "unsupported-import":
      "The effects cannot be copied, because the import of one of them is not supported.",
  } satisfies Record<Extract<Copy, { type: "effects" }>["reason"], string>;
  for (const [reason, text] of Object.entries(effects)) {
    expect(
      getCopyReasonText({ canCopy: false, type: "effects", reason } as Copy),
    ).toBe(text);
    expect(getCutReasonText({ canCut: false, reason } as Cut)).toBe(
      reason === "source-unknown" ? text : text.replace("copied", "cut"),
    );
  }

  const value = {
    "multiple-selected": "Select one prop to copy its value.",
    "source-unknown": sourceUnknown,
    "not-copyable":
      "This value cannot be copied. It is not set, it is computed in the code, or its type is not supported.",
  } satisfies Record<Extract<Copy, { type: "layer-prop" }>["reason"], string>;
  for (const [reason, text] of Object.entries(value)) {
    for (const type of ["layer-prop", "effect-prop"]) {
      expect(getCopyReasonText({ canCopy: false, type, reason } as Copy)).toBe(
        text,
      );
    }
  }

  const timeline = {
    keyframes: {
      "mixed-selection":
        "Only keyframes and the easings between them can be copied together. Select no other items.",
      "source-unknown": sourceUnknown,
      "not-continuous":
        "Select keyframes of one prop without a gap, and only easings between them.",
    },
    easing: {
      "multiple-selected": "Select a single easing to copy it.",
      "source-unknown": sourceUnknown,
      "not-copyable":
        "This easing cannot be copied, because it could not be read from the code.",
      "segment-not-found": null,
    },
  } satisfies {
    [Type in "keyframes" | "easing"]: Record<
      Extract<Copy, { type: Type }>["reason"],
      string | null
    >;
  };
  for (const [type, reasons] of Object.entries(timeline)) {
    for (const [reason, text] of Object.entries(reasons)) {
      expect(getCopyReasonText({ canCopy: false, type, reason } as Copy)).toBe(
        text,
      );
    }
  }
});

test("a refused paste has a text for each reason", () => {
  const unsupportedVersion =
    "This was copied with a different version of Remotion and cannot be pasted.";
  const effectsNotSupported = "This layer cannot hold effects.";
  const notEditable =
    "The value cannot be pasted, because this prop cannot be edited.";
  const incompatible = "The copied value does not fit this prop.";
  const texts = {
    keyframes: {
      "unsupported-version": unsupportedVersion,
      "nothing-selected":
        "Select one layer or a keyframe to paste the keyframes onto. Keyframes of an effect cannot be pasted onto a layer.",
      "multiple-props": "Select only one prop to paste the keyframes onto.",
      "source-unknown": sourceUnknown,
      "not-editable":
        "The keyframes cannot be pasted, because this prop cannot be edited.",
      incompatible:
        "The copied keyframes do not fit this prop, or the layer does not have it.",
    },
    easing: {
      "unsupported-version": unsupportedVersion,
      "nothing-selected": "Select only easings to paste the easing onto.",
      "source-unknown": sourceUnknown,
      "not-editable":
        "The easing cannot be pasted, because the selected easing cannot be edited.",
      "segment-not-found": null,
    },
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
  } satisfies {
    [Type in NonNullable<Paste["type"]>]: Record<
      Extract<Paste, { type: Type }>["reason"],
      string | null
    >;
  };
  for (const [type, reasons] of Object.entries(texts)) {
    for (const [reason, text] of Object.entries(reasons)) {
      expect(
        getPasteReasonText({ canPaste: false, type, reason } as Paste),
      ).toBe(text);
    }
  }
});

test("nothing to copy, cut or paste has no text", () => {
  expect(
    getCopyReasonText({
      canCopy: false,
      type: null,
      reason: "nothing-selected",
    }),
  ).toBe(null);
  expect(getCutReasonText({ canCut: false, reason: "nothing-selected" })).toBe(
    null,
  );
  expect(
    getPasteReasonText({
      canPaste: false,
      type: null,
      reason: "nothing-to-paste",
    }),
  ).toBe(null);
});
