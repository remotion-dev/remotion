import type { BrowserBundle } from "@remotion/browser-bundler";
import type {
  EditorController,
  EditorControllerPort,
  EditorOptimisticValue,
  EditorSequencePropChange,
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
  CanUpdateSequencePropStatus,
  SequencePropsSubscriptionKey,
} from "remotion";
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
export type PreviewComposition = {
  id: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
};

export type PreviewSnapshot = {
  composition: PreviewComposition | null;
  playerReady: boolean;
};

export type PreviewKeyEvent = {
  key: string;
  code: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
  isEditable: boolean;
};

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

export type PreviewRenderProgress = {
  progress: number;
  renderedFrames: number;
  encodedFrames: number;
};

export type PreviewRenderResult = {
  url: string;
  sizeInBytes: number;
  mimeType: string;
};

export type PreviewPlayerState = {
  frame: number;
  playing: boolean;
  muted: boolean;
  volume: number;
  scale: number;
};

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
 * How the translate prop of each mounted sequence is written in the source,
 * by `Internals.makeSequencePropsSubscriptionKey()`. The canvas reads it when
 * a drag starts, so the editor sends it ahead of time.
 */
export type PreviewPropStatuses = Record<
  string,
  Record<string, CanUpdateSequencePropStatus>
>;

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
      key: string;
      value: EditorOptimisticValue;
    }
  | {
      type: "clear-optimistic-values";
      nodePathInfo: SequenceNodePathInfo;
      /** Wait until the preview shows this version; `null` clears right away. */
      atVersion: SourceVersion | null;
    };

export type PreviewMessage =
  /** The first message: the preview listens on the port. */
  | { type: "ready" }
  | { type: "response"; id: number; ok: true; value: unknown }
  | { type: "response"; id: number; ok: false; error: string }
  | { type: "render-progress"; id: number; progress: PreviewRenderProgress }
  | ({ type: "snapshot" } & PreviewSnapshot)
  | { type: "player-state"; state: PreviewPlayerState }
  /** Fast Refresh starts to mount the bundle that was compiled from `version`. */
  | { type: "mounted"; version: SourceVersion }
  | { type: "error"; message: string }
  | { type: "key-down"; event: PreviewKeyEvent }
  | { type: "change-committed"; changes: EditorSequencePropChange[] };

/** What the editor posts to the window of the preview to hand over a port. */
export const CONNECT_MESSAGE = "remotion-sdk-starter:connect";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const isVersion = (value: unknown): value is SourceVersion =>
  typeof value === "string" || isFiniteNumber(value);

const isComposition = (value: unknown): value is PreviewComposition =>
  isRecord(value) &&
  typeof value.id === "string" &&
  [value.width, value.height, value.fps, value.durationInFrames].every(
    (dimension) => isFiniteNumber(dimension) && dimension > 0,
  );

const isNodePathInfo = (value: unknown) =>
  isRecord(value) &&
  isRecord(value.sequenceSubscriptionKey) &&
  typeof value.sequenceSubscriptionKey.absolutePath === "string" &&
  Array.isArray(value.sequenceSubscriptionKey.nodePath) &&
  Array.isArray(value.sequenceSubscriptionKey.sequenceKeys) &&
  Array.isArray(value.auxiliaryKeys);

/** Checks a message of the preview, which runs code the editor cannot trust. */
export const parsePreviewMessage = (value: unknown): PreviewMessage | null => {
  if (!isRecord(value)) {
    return null;
  }

  const valid = (() => {
    switch (value.type) {
      case "ready":
        return true;
      case "response":
        return (
          isFiniteNumber(value.id) &&
          (value.ok === true ||
            (value.ok === false && typeof value.error === "string"))
        );
      case "render-progress":
        return (
          isFiniteNumber(value.id) &&
          isRecord(value.progress) &&
          isFiniteNumber(value.progress.progress) &&
          isFiniteNumber(value.progress.renderedFrames) &&
          isFiniteNumber(value.progress.encodedFrames)
        );
      case "snapshot":
        return (
          (value.composition === null || isComposition(value.composition)) &&
          typeof value.playerReady === "boolean"
        );
      case "player-state":
        return (
          isRecord(value.state) &&
          isFiniteNumber(value.state.frame) &&
          typeof value.state.playing === "boolean" &&
          typeof value.state.muted === "boolean" &&
          isFiniteNumber(value.state.volume) &&
          isFiniteNumber(value.state.scale)
        );
      case "mounted":
        return isVersion(value.version);
      case "error":
        return typeof value.message === "string";
      case "key-down":
        return (
          isRecord(value.event) &&
          typeof value.event.key === "string" &&
          typeof value.event.code === "string" &&
          [
            value.event.shiftKey,
            value.event.metaKey,
            value.event.ctrlKey,
            value.event.altKey,
            value.event.repeat,
            value.event.isEditable,
          ].every((flag) => typeof flag === "boolean")
        );
      case "change-committed":
        return (
          Array.isArray(value.changes) &&
          value.changes.every(
            (change) =>
              isRecord(change) &&
              isNodePathInfo(change.nodePathInfo) &&
              typeof change.key === "string" &&
              isRecord(change.schema) &&
              (change.type === "static" ||
                (change.type === "keyframe" && isFiniteNumber(change.frame))),
          )
        );
      default:
        return false;
    }
  })();

  return valid ? (value as PreviewMessage) : null;
};

export const parsePreviewComposition = (
  value: unknown,
): PreviewComposition | null => (isComposition(value) ? value : null);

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
    if (!Array.isArray(event.data)) {
      return;
    }

    for (const item of event.data) {
      if (isRecord(item) && typeof item.channel === "string") {
        for (const listener of listeners.get(item.channel) ?? []) {
          listener({ data: item.message });
        }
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
