import {
  connectEditorController,
  createEditorController,
  type EditorSequencePropChange,
} from "@remotion/sdk";
import type { WebRendererContainer } from "@remotion/web-renderer";
import { z } from "zod";
import {
  canRenderMediaOnWebResultSchema,
  parsePreviewComposition,
  parsePreviewMessage,
  previewApplyBundleResultSchema,
  previewRenderBlobSchema,
  type EditorMessage,
  type MessageHub,
  type PreviewHost,
  type PreviewKeyEvent,
  type PreviewPlayer,
  type PreviewPlayerState,
  type PreviewRenderProgress,
  type PreviewRequest,
  type PreviewSnapshot,
} from "./bridge";
import { createRemoteSourceVersionTracker } from "./source-versions";

type PlayerListener = (event: { detail: unknown }) => void;

const mimeTypeByContainer: Record<WebRendererContainer, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mkv: "video/x-matroska",
  mov: "video/quicktime",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
};

const responseEnvelopeSchema = z.object({
  type: z.literal("response"),
  id: z.number(),
});

/**
 * The preview as the editor sees it: an object with the methods the editor
 * calls, backed by messages to the document that runs the project.
 */
export const createRemotePreviewHost = ({
  hub,
  iframe,
  onReady,
  onError,
  onKeyDown,
  onChangeCommitted,
}: {
  hub: MessageHub;
  iframe: HTMLIFrameElement;
  onReady: () => void;
  onError: (message: string) => void;
  onKeyDown: (event: PreviewKeyEvent) => void;
  onChangeCommitted: (changes: readonly EditorSequencePropChange[]) => void;
}): PreviewHost => {
  const port = hub.channel("preview");
  const send = (message: EditorMessage) => port.postMessage(message);
  const controller = createEditorController();
  const connection = connectEditorController({
    controller,
    port: hub.channel("controller"),
    side: "editor",
  });
  const sourceVersions = createRemoteSourceVersionTracker(send);
  let disposed = false;
  let snapshot: PreviewSnapshot = { composition: null, playerReady: false };
  const listeners = new Set<() => void>();

  let nextRequestId = 0;
  const requests = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      onProgress: ((progress: PreviewRenderProgress) => void) | null;
    }
  >();
  const request = (
    payload: PreviewRequest,
    onProgress: ((progress: PreviewRenderProgress) => void) | null,
  ) => {
    const id = nextRequestId++;
    const result = new Promise<unknown>((resolve, reject) => {
      if (disposed) {
        reject(new Error("The preview was disposed."));
        return;
      }

      requests.set(id, { resolve, reject, onProgress });
      send({ type: "request", id, ...payload });
    });
    return { id, result };
  };

  let playerState: PreviewPlayerState = {
    frame: 0,
    playing: false,
    muted: false,
    volume: 1,
    scale: 1,
  };
  const playerListeners = new Map<string, Set<PlayerListener>>();
  const emit = (name: string, detail: unknown) => {
    for (const listener of playerListeners.get(name) ?? []) {
      listener({ detail });
    }
  };

  const setPlayerState = (next: PreviewPlayerState) => {
    const previous = playerState;
    playerState = next;
    if (next.frame !== previous.frame) {
      emit("frameupdate", { frame: next.frame });
    }

    if (next.playing !== previous.playing) {
      emit(next.playing ? "play" : "pause", undefined);
    }

    if (next.muted !== previous.muted) {
      emit("mutechange", { isMuted: next.muted });
    }

    if (next.volume !== previous.volume) {
      emit("volumechange", { volume: next.volume });
    }

    if (next.scale !== previous.scale) {
      emit("scalechange", { scale: next.scale });
    }
  };

  // The getters answer from the last state that the preview reported.
  const player: PreviewPlayer = {
    play: () => send({ type: "player", method: "play" }),
    pause: () => send({ type: "player", method: "pause" }),
    toggle: () => send({ type: "player", method: "toggle" }),
    mute: () => send({ type: "player", method: "mute" }),
    unmute: () => send({ type: "player", method: "unmute" }),
    seekTo: (frame) => {
      // Known before the preview confirms it, so stepping twice in a row
      // moves two frames.
      setPlayerState({ ...playerState, frame });
      send({ type: "player", method: "seek-to", value: frame });
    },
    setVolume: (volume) =>
      send({ type: "player", method: "set-volume", value: volume }),
    getCurrentFrame: () => playerState.frame,
    isPlaying: () => playerState.playing,
    isMuted: () => playerState.muted,
    getVolume: () => playerState.volume,
    getScale: () => playerState.scale,
    // The preview cannot leave its iframe, so the editor shows the whole
    // iframe in fullscreen.
    isFullscreen: () => document.fullscreenElement === iframe,
    requestFullscreen: () => {
      void iframe.requestFullscreen();
    },
    exitFullscreen: () => {
      if (document.fullscreenElement === iframe) {
        void document.exitFullscreen();
      }
    },
    addEventListener: (name, listener) => {
      const named = playerListeners.get(name) ?? new Set();
      named.add(listener as PlayerListener);
      playerListeners.set(name, named);
    },
    removeEventListener: (name, listener) => {
      playerListeners.get(name)?.delete(listener as PlayerListener);
    },
  };

  // A source edit must not swap the preview in the middle of a gesture in
  // the editor, such as scrubbing a value.
  let pointerDown = false;
  let releaseWaiters: (() => void)[] = [];
  const onPointerDown = () => {
    pointerDown = true;
  };
  const onPointerUpdate = (event: PointerEvent) => {
    // Also a move without buttons: the release may have happened outside.
    if (!pointerDown || event.buttons !== 0) {
      return;
    }

    pointerDown = false;
    window.setTimeout(() => {
      if (pointerDown) {
        return;
      }

      const pending = releaseWaiters;
      releaseWaiters = [];
      for (const resolve of pending) {
        resolve();
      }
    });
  };
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointerup", onPointerUpdate, true);
  window.addEventListener("pointercancel", onPointerUpdate, true);
  window.addEventListener("pointermove", onPointerUpdate, true);

  const onMessage = ({ data }: { readonly data: unknown }) => {
    if (disposed) {
      return;
    }

    const message = parsePreviewMessage(data);
    if (message === null) {
      // A malformed response must still settle the request it answers.
      const response = responseEnvelopeSchema.safeParse(data);
      if (response.success) {
        const pending = requests.get(response.data.id);
        if (pending) {
          requests.delete(response.data.id);
          pending.reject(new Error("The preview sent an invalid response."));
        }
      }

      return;
    }

    switch (message.type) {
      case "ready":
        onReady();
        break;
      case "response": {
        const pending = requests.get(message.id);
        requests.delete(message.id);
        if (message.ok) {
          pending?.resolve(message.value);
        } else {
          pending?.reject(new Error(message.error));
        }

        break;
      }

      case "render-progress":
        requests.get(message.id)?.onProgress?.(message.progress);
        break;
      case "snapshot":
        snapshot = {
          composition: message.composition,
          playerReady: message.playerReady,
        };
        for (const listener of listeners) {
          listener();
        }

        break;
      case "player-state":
        setPlayerState(message.state);
        break;
      case "mounted":
        sourceVersions.setMounted(message.version);
        break;
      case "error":
        onError(message.message);
        break;
      case "key-down":
        onKeyDown(message.event);
        break;
      case "change-committed":
        onChangeCommitted(message.changes);
        break;
      default:
        break;
    }
  };

  port.addEventListener("message", onMessage);
  hub.start();

  return {
    controller,
    sourceVersions: sourceVersions.tracker,
    applyBundle: async (bundle, version) => {
      if (pointerDown) {
        await new Promise<void>((resolve) => {
          releaseWaiters.push(resolve);
        });
      }

      const result = previewApplyBundleResultSchema.safeParse(
        await request({ method: "apply-bundle", bundle, version }, null).result,
      );
      if (!result.success) {
        throw new Error("The preview reported an invalid result.");
      }

      return result.data === "reload" ? "reload" : "applied";
    },
    selectComposition: async (selection) => {
      const composition = parsePreviewComposition(
        await request({ method: "select-composition", selection }, null).result,
      );
      if (composition === null) {
        throw new Error("The preview reported an invalid composition.");
      }

      return composition;
    },
    setOptions: (options) => send({ type: "set-options", options }),
    setPropStatuses: (statuses) =>
      send({ type: "set-prop-statuses", statuses }),
    getPlayer: () => (snapshot.playerReady ? player : null),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    canRenderMedia: async (media) => {
      const result = canRenderMediaOnWebResultSchema.safeParse(
        await request({ method: "can-render-media", request: media }, null)
          .result,
      );
      if (!result.success) {
        throw new Error("The preview reported an invalid result.");
      }

      return result.data;
    },
    render: async (render, { onProgress, signal }) => {
      const { id, result } = request(
        { method: "render", request: render },
        onProgress,
      );
      const onAbort = () => send({ type: "abort", id });
      signal.addEventListener("abort", onAbort);
      try {
        const parsedBlob = previewRenderBlobSchema.safeParse(await result);
        if (!parsedBlob.success) {
          throw new Error("The preview did not return a file.");
        }

        // The URL belongs to the editor origin, so the preview must not
        // choose its content type when the file is opened in a new tab.
        const type =
          render.kind === "still"
            ? `image/${render.format}`
            : mimeTypeByContainer[render.container];
        const file = new Blob([parsedBlob.data], { type });
        return {
          url: URL.createObjectURL(file),
          sizeInBytes: file.size,
          mimeType: file.type,
        };
      } finally {
        signal.removeEventListener("abort", onAbort);
      }
    },
    dispose: () => {
      if (disposed) {
        return;
      }

      disposed = true;
      port.removeEventListener("message", onMessage);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUpdate, true);
      window.removeEventListener("pointercancel", onPointerUpdate, true);
      window.removeEventListener("pointermove", onPointerUpdate, true);
      for (const resolve of releaseWaiters) {
        resolve();
      }

      for (const pending of requests.values()) {
        pending.reject(new Error("The preview was disposed."));
      }

      requests.clear();
      connection.disconnect();
      hub.close();
    },
  };
};
