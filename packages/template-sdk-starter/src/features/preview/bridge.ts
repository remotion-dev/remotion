import type { BrowserBundle } from "@remotion/browser-bundler";
import type {
  EditorController,
  EditorControllerPort,
  EditorOptimisticValue,
  SequenceNodePathInfo,
} from "@remotion/sdk";
import type { PlayerRef } from "@remotion/player";
import type {
  CanRenderMediaOnWebResult,
  WebRendererContainer,
  WebRendererQuality,
  WebRendererVideoCodec,
} from "@remotion/web-renderer";
import type {
  CanUpdateSequencePropSource,
  InteractivitySchema,
  SequencePropsSubscriptionKey,
} from "remotion";
import { z } from "zod";
import type {
  SourceChange,
  SourceVersion,
  SourceVersionTracker,
} from "./source-versions";

// The preview runs the code of the project in another document that the
// editor cannot be reached from: a sandboxed iframe, or an iframe on another
// origin. The two only exchange the messages of this file over a
// `MessageChannel`. The editor treats what it receives as untrusted.

export type PreviewZoom = "fit" | number;

export type PreviewOptions = {
  showOutlines: boolean;
  checkerboard: boolean;
  zoom: PreviewZoom;
  loop: boolean;
  playbackRate: number;
  inFrame: number | null;
  outFrame: number | null;
};

export type PreviewCompositionSelection = {
  compositionId: string;
  inputProps: Record<string, unknown>;
};

/** The composition that the preview shows, without its component. */
export const previewCompositionSchema = z.object({
  id: z.string(),
  width: z.number().positive(),
  height: z.number().positive(),
  fps: z.number().positive(),
  durationInFrames: z.number().positive(),
  computedByCalculateMetadata: z.object({
    width: z.boolean(),
    height: z.boolean(),
    fps: z.boolean(),
    durationInFrames: z.boolean(),
  }),
});

export type PreviewComposition = z.infer<typeof previewCompositionSchema>;

export const previewSnapshotSchema = z.object({
  composition: previewCompositionSchema.nullable(),
  playerReady: z.boolean(),
});

export type PreviewSnapshot = z.infer<typeof previewSnapshotSchema>;

export const previewKeyEventSchema = z.object({
  key: z.string(),
  code: z.string(),
  shiftKey: z.boolean(),
  metaKey: z.boolean(),
  ctrlKey: z.boolean(),
  altKey: z.boolean(),
  repeat: z.boolean(),
  isEditable: z.boolean(),
});

export type PreviewKeyEvent = z.infer<typeof previewKeyEventSchema>;

export const previewClipboardEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.enum(["copy", "cut"]) }),
  z.object({ type: z.literal("paste"), text: z.string(), html: z.string() }),
]);

export type PreviewClipboardEvent = z.infer<typeof previewClipboardEventSchema>;

export const previewMediaDropSchema = z.object({
  /** `null` for a local file. */
  url: z.string().nullable(),
  /** In pixels of the composition. */
  dropPosition: z.object({ centerX: z.number(), centerY: z.number() }),
});

export type PreviewMediaDrop = z.infer<typeof previewMediaDropSchema>;

export type PreviewMediaRenderRequest = {
  kind: "media";
  container: WebRendererContainer;
  videoCodec: WebRendererVideoCodec | null;
  videoBitrate: WebRendererQuality;
  scale: number;
  frameRange: [number, number] | null;
  muted: boolean;
};

export type PreviewStillRenderRequest = {
  kind: "still";
  frame: number;
  format: "png" | "jpeg";
  scale: number;
};

export type PreviewRenderRequest =
  | PreviewMediaRenderRequest
  | PreviewStillRenderRequest;

export const previewRenderProgressSchema = z.object({
  progress: z.number(),
  renderedFrames: z.number(),
  encodedFrames: z.number(),
});

export type PreviewRenderProgress = z.infer<typeof previewRenderProgressSchema>;

export type PreviewRenderResult = {
  url: string;
  sizeInBytes: number;
  mimeType: string;
};

export const previewPlayerStateSchema = z.object({
  frame: z.number(),
  playing: z.boolean(),
  muted: z.boolean(),
  volume: z.number(),
  scale: z.number(),
});

export type PreviewPlayerState = z.infer<typeof previewPlayerStateSchema>;

/** The player of the preview, as far as the editor can drive it. */
export type PreviewPlayer = Pick<
  PlayerRef,
  | "play"
  | "pause"
  | "toggle"
  | "seekTo"
  | "getCurrentFrame"
  | "isPlaying"
  | "isMuted"
  | "mute"
  | "unmute"
  | "getVolume"
  | "setVolume"
  | "getScale"
  | "isFullscreen"
  | "requestFullscreen"
  | "exitFullscreen"
  | "addEventListener"
  | "removeEventListener"
>;

/**
 * How the props of each layer are written in the source, by
 * `getPreviewPropStatusesKey()`. The canvas reads them when a gesture starts,
 * so the editor sends them ahead of time.
 */
export type PreviewPropStatuses = Record<
  string,
  Record<string, CanUpdateSequencePropSource>
>;

/** The instances of a JSX node share one key. */
export const getPreviewPropStatusesKey = ({
  sequenceSubscriptionKey: { absolutePath, nodePath },
}: SequenceNodePathInfo): string => JSON.stringify([absolutePath, nodePath]);

export type PreviewHost = {
  readonly controller: EditorController;
  readonly sourceVersions: Omit<SourceVersionTracker, "setMounted">;
  /** Returns "reload" if the bundle needs a fresh preview document. */
  applyBundle: (
    bundle: BrowserBundle,
    version: SourceVersion,
  ) => Promise<"applied" | "reload">;
  selectComposition: (
    selection: PreviewCompositionSelection,
  ) => Promise<PreviewComposition>;
  setOptions: (options: Partial<PreviewOptions>) => void;
  setPropStatuses: (statuses: PreviewPropStatuses) => void;
  getPlayer: () => PreviewPlayer | null;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => PreviewSnapshot;
  canRenderMedia: (
    request: PreviewMediaRenderRequest,
  ) => Promise<CanRenderMediaOnWebResult>;
  render: (
    request: PreviewRenderRequest,
    callbacks: {
      onProgress: (progress: PreviewRenderProgress) => void;
      signal: AbortSignal;
    },
  ) => Promise<PreviewRenderResult>;
  dispose: () => void;
};

export type PreviewRequest =
  | { method: "apply-bundle"; bundle: BrowserBundle; version: SourceVersion }
  | { method: "select-composition"; selection: PreviewCompositionSelection }
  | { method: "can-render-media"; request: PreviewMediaRenderRequest }
  | { method: "render"; request: PreviewRenderRequest };

export type EditorMessage =
  | ({ type: "request"; id: number } & PreviewRequest)
  | { type: "abort"; id: number }
  | { type: "set-options"; options: Partial<PreviewOptions> }
  | { type: "set-prop-statuses"; statuses: PreviewPropStatuses }
  | { type: "player"; method: "play" | "pause" | "toggle" | "mute" | "unmute" }
  | { type: "player"; method: "seek-to" | "set-volume"; value: number }
  | { type: "queue-change"; change: SourceChange }
  | {
      type: "set-node-paths";
      nodePaths: Record<string, SequencePropsSubscriptionKey>;
    }
  | {
      type: "set-optimistic-value";
      nodePathInfo: SequenceNodePathInfo;
      effectIndex: number | null;
      key: string;
      value: EditorOptimisticValue;
    }
  | {
      type: "clear-optimistic-values";
      nodePathInfo: SequenceNodePathInfo;
      /** Wait until the preview shows this version; `null` clears right away. */
      atVersion: SourceVersion | null;
    };

/** What the editor posts to the window of the preview to hand over a port. */
export const CONNECT_MESSAGE = "remotion-sdk-starter:connect";

const sourceVersionSchema = z.union([z.string(), z.number()]);

const sequenceNodePathInfoSchema = z.object({
  sequenceSubscriptionKey: z.object({
    absolutePath: z.string(),
    nodePath: z.array(z.union([z.string(), z.number()])),
    sequenceKeys: z.array(z.string()),
    effectKeys: z.array(z.array(z.string())),
    videoConfigValues: z
      .object({
        durationInFrames: z.number(),
        fps: z.number(),
        height: z.number(),
        width: z.number(),
      })
      .nullable(),
  }),
  auxiliaryKeys: z.array(z.string()),
  index: z.number(),
  numberOfSequencesWithThisNodePath: z.number(),
  supportsEffects: z.boolean(),
});

const recordSchema = z.record(z.string(), z.unknown());

const interactivitySchemaSchema = z.custom<InteractivitySchema>(
  (value) => recordSchema.safeParse(value).success,
);

const editorSequencePropChangeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("static"),
    nodePathInfo: sequenceNodePathInfoSchema,
    key: z.string(),
    value: z.unknown(),
    schema: interactivitySchemaSchema,
    defaultValue: z.unknown(),
  }),
  z.object({
    type: z.literal("keyframe"),
    nodePathInfo: sequenceNodePathInfoSchema,
    key: z.string(),
    value: z.unknown(),
    schema: interactivitySchemaSchema,
    frame: z.number(),
  }),
]);

export const previewMessageSchema = z.union([
  /** The first message: the preview listens on the port. */
  z.object({ type: z.literal("ready") }),
  z.union([
    z.object({
      type: z.literal("response"),
      id: z.number(),
      ok: z.literal(true),
      value: z.unknown(),
    }),
    z.object({
      type: z.literal("response"),
      id: z.number(),
      ok: z.literal(false),
      error: z.string(),
    }),
  ]),
  z.object({
    type: z.literal("render-progress"),
    id: z.number(),
    progress: previewRenderProgressSchema,
  }),
  previewSnapshotSchema.extend({ type: z.literal("snapshot") }),
  z.object({
    type: z.literal("player-state"),
    state: previewPlayerStateSchema,
  }),
  /** Fast Refresh starts to mount the bundle that was compiled from `version`. */
  z.object({ type: z.literal("mounted"), version: sourceVersionSchema }),
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({ type: z.literal("key-down"), event: previewKeyEventSchema }),
  /**
   * Copying, cutting or pasting while the preview has the focus. The editor
   * does it, because it knows the source code.
   */
  z.object({
    type: z.literal("clipboard"),
    event: previewClipboardEventSchema,
  }),
  z.object({ type: z.literal("media-drop"), drop: previewMediaDropSchema }),
  /** Ends moving layers with the arrow keys that arrived as "key-down". */
  z.object({ type: z.literal("arrow-key-released") }),
  z.object({
    type: z.literal("change-committed"),
    changes: z.array(editorSequencePropChangeSchema),
  }),
]);

export type PreviewMessage = z.infer<typeof previewMessageSchema>;

export const previewApplyBundleResultSchema = z.union([
  z.literal("reload"),
  z.null(),
]);

export const previewRenderBlobSchema = z.instanceof(Blob);

export const canRenderMediaOnWebResultSchema = z.object({
  canRender: z.boolean(),
  issues: z.array(
    z.object({
      type: z.enum([
        "video-codec-unsupported",
        "audio-codec-unsupported",
        "webgl-unsupported",
        "webcodecs-unavailable",
        "container-codec-mismatch",
        "transparent-video-unsupported",
        "invalid-dimensions",
        "output-target-unsupported",
      ]),
      message: z.string(),
      severity: z.enum(["error", "warning"]),
    }),
  ),
  resolvedVideoCodec: z.enum(["h264", "h265", "vp8", "vp9", "av1"]).nullable(),
  resolvedAudioCodec: z
    .enum(["aac", "opus", "mp3", "vorbis", "pcm-s16", "flac"])
    .nullable(),
  resolvedOutputTarget: z.enum(["arraybuffer", "web-fs"]),
});

/** Checks a message of the preview, which runs code the editor cannot trust. */
export const parsePreviewMessage = (value: unknown): PreviewMessage | null => {
  const result = previewMessageSchema.safeParse(value);
  return result.success ? result.data : null;
};

export const parsePreviewComposition = (
  value: unknown,
): PreviewComposition | null => {
  const result = previewCompositionSchema.safeParse(value);
  return result.success ? result.data : null;
};

const messageHubBatchSchema = z.array(
  z.object({
    channel: z.string(),
    message: z.unknown().optional(),
  }),
);

type HubListener = (event: { readonly data: unknown }) => void;

/**
 * Shares one `MessagePort` between the controller connection of
 * `@remotion/sdk` and the messages of this file, so both arrive in the order
 * they were sent.
 */
export const createMessageHub = (port: MessagePort) => {
  const listeners = new Map<string, Set<HubListener>>();
  let batch: { channel: string; message: unknown }[] | null = null;

  const onMessage = (event: MessageEvent) => {
    const items = messageHubBatchSchema.safeParse(event.data);
    if (!items.success) {
      return;
    }

    for (const item of items.data) {
      for (const listener of listeners.get(item.channel) ?? []) {
        listener({ data: item.message });
      }
    }
  };

  port.addEventListener("message", onMessage);

  return {
    channel: (name: string): EditorControllerPort => ({
      postMessage: (message) => {
        if (batch) {
          batch.push({ channel: name, message });
        } else {
          port.postMessage([{ channel: name, message }]);
        }
      },
      addEventListener: (_type, listener) => {
        const channelListeners = listeners.get(name) ?? new Set();
        channelListeners.add(listener);
        listeners.set(name, channelListeners);
      },
      removeEventListener: (_type, listener) => {
        listeners.get(name)?.delete(listener);
      },
    }),
    /**
     * Sends everything that `callback` posts as one message. The receiver
     * handles it in one task and never sees only a part of it.
     */
    batch: (callback: () => void) => {
      if (batch) {
        callback();
        return;
      }

      batch = [];
      try {
        callback();
      } finally {
        const items = batch;
        batch = null;
        if (items.length > 0) {
          port.postMessage(items);
        }
      }
    },
    start: () => port.start(),
    close: () => {
      port.removeEventListener("message", onMessage);
      port.close();
    },
  };
};

export type MessageHub = ReturnType<typeof createMessageHub>;
