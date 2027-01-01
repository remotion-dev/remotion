import { expect, test } from "bun:test";
import {
  canRenderMediaOnWebResultSchema,
  parsePreviewComposition,
  parsePreviewMessage,
} from "./bridge";

const composition = {
  id: "SquarePost",
  width: 1080,
  height: 1080,
  fps: 30,
  durationInFrames: 150,
  computedByCalculateMetadata: {
    width: false,
    height: false,
    fps: false,
    durationInFrames: true,
  },
};

const nodePathInfo = {
  sequenceSubscriptionKey: {
    absolutePath: "/src/SquarePost.tsx",
    nodePath: ["children", 0, "openingElement"],
    sequenceKeys: [],
    effectKeys: [],
    videoConfigValues: null,
  },
  auxiliaryKeys: [],
  index: 0,
  numberOfSequencesWithThisNodePath: 1,
  supportsEffects: true,
};

const change = {
  type: "static",
  nodePathInfo,
  key: "style.opacity",
  value: 0.5,
  schema: {},
  defaultValue: 1,
};

test("accepts the messages of the preview", () => {
  const messages = [
    { type: "ready" },
    { type: "clipboard", event: { type: "copy" } },
    { type: "clipboard", event: { type: "cut" } },
    { type: "clipboard", event: { type: "paste", text: "{}", html: "" } },
    {
      type: "media-drop",
      drop: {
        url: "https://example.com/clip.mp4",
        dropPosition: { centerX: 640, centerY: -12.5 },
      },
    },
    {
      type: "media-drop",
      drop: { url: null, dropPosition: { centerX: 0, centerY: 0 } },
    },
    { type: "response", id: 0, ok: true, value: null },
    { type: "response", id: 1, ok: false, error: "Compile failed" },
    {
      type: "render-progress",
      id: 0,
      progress: { progress: 0.5, renderedFrames: 5, encodedFrames: 4 },
    },
    { type: "snapshot", composition, playerReady: true },
    { type: "snapshot", composition: null, playerReady: false },
    {
      type: "player-state",
      state: { frame: 10, playing: true, muted: false, volume: 1, scale: 1 },
    },
    { type: "mounted", version: "1" },
    { type: "mounted", version: 2 },
    { type: "error", message: "Something broke" },
    {
      type: "key-down",
      event: {
        key: " ",
        code: "Space",
        shiftKey: false,
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        repeat: false,
        isEditable: false,
      },
    },
    { type: "change-committed", changes: [change] },
  ];

  for (const message of messages) {
    expect(parsePreviewMessage(message)).not.toBeNull();
  }
});

test("rejects malformed messages", () => {
  const malformed = [
    null,
    "ready",
    [],
    {},
    { type: "unknown" },
    { type: "response", id: 0, ok: true },
    { type: "response", id: 0, ok: false },
    { type: "response", id: "0", ok: true, value: null },
    { type: "render-progress", id: 0, progress: { progress: 1 } },
    {
      type: "snapshot",
      composition: { ...composition, width: 0 },
      playerReady: true,
    },
    { type: "snapshot", composition, playerReady: "yes" },
    { type: "player-state", state: { frame: 0, playing: false } },
    { type: "mounted", version: Number.NaN },
    { type: "error", message: 123 },
    { type: "key-down", event: { key: "a", code: "KeyA" } },
    { type: "clipboard", event: { type: "paste", text: "{}" } },
    { type: "change-committed", changes: "none" },
    {
      type: "media-drop",
      drop: { dropPosition: { centerX: 0, centerY: 0 } },
    },
    {
      type: "media-drop",
      drop: { url: 1, dropPosition: { centerX: 0, centerY: 0 } },
    },
    { type: "media-drop", drop: { url: null, dropPosition: null } },
    {
      type: "media-drop",
      drop: { url: null, dropPosition: { centerX: Number.NaN, centerY: 0 } },
    },
    {
      type: "media-drop",
      drop: { url: null, dropPosition: { centerX: 0, centerY: Infinity } },
    },
  ];

  for (const message of malformed) {
    expect(parsePreviewMessage(message)).toBeNull();
  }
});

test("rejects malformed committed changes", () => {
  const malformed = [
    { ...change, nodePathInfo: { ...nodePathInfo, supportsEffects: "yes" } },
    {
      ...change,
      nodePathInfo: {
        ...nodePathInfo,
        sequenceSubscriptionKey: {
          ...nodePathInfo.sequenceSubscriptionKey,
          nodePath: ["children", null],
        },
      },
    },
    { ...change, schema: [] },
    { ...change, key: 1 },
    { ...change, type: "keyframe" },
    { ...change, type: "keyframe", frame: Number.POSITIVE_INFINITY },
  ];

  for (const item of malformed) {
    expect(
      parsePreviewMessage({ type: "change-committed", changes: [item] }),
    ).toBeNull();
  }
});

test("parses a composition", () => {
  expect(parsePreviewComposition(composition)).toEqual(composition);
  expect(parsePreviewComposition({ ...composition, fps: -1 })).toBeNull();
  expect(
    parsePreviewComposition({
      ...composition,
      computedByCalculateMetadata: undefined,
    }),
  ).toBeNull();
});

test("validates a can-render result", () => {
  const result = {
    canRender: true,
    issues: [
      {
        type: "webgl-unsupported",
        message: "WebGL is not available",
        severity: "warning",
      },
    ],
    resolvedVideoCodec: "h264",
    resolvedAudioCodec: null,
    resolvedOutputTarget: "arraybuffer",
  };

  expect(canRenderMediaOnWebResultSchema.safeParse(result).success).toBe(true);
  expect(
    canRenderMediaOnWebResultSchema.safeParse({
      canRender: true,
      issues: [],
    }).success,
  ).toBe(false);
  expect(
    canRenderMediaOnWebResultSchema.safeParse({
      ...result,
      resolvedOutputTarget: "filesystem",
    }).success,
  ).toBe(false);
});
