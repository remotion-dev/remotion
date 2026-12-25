import { afterAll, expect, test } from "bun:test";
import type { EditorControllerPort } from "@remotion/sdk";
import type {
  MessageHub,
  PreviewMediaDrop,
  PreviewMediaRenderRequest,
} from "./bridge";
import { createRemotePreviewHost } from "./remote-host";

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    setTimeout: (callback: () => void) => setTimeout(callback, 0),
  },
});

afterAll(() => {
  if (originalWindow) {
    Object.defineProperty(globalThis, "window", originalWindow);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

const createPort = () => {
  const listeners = new Set<(event: { readonly data: unknown }) => void>();
  const sent: unknown[] = [];
  const port: EditorControllerPort = {
    postMessage: (message) => {
      sent.push(message);
    },
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
  };

  return {
    port,
    sent,
    receive: (data: unknown) => {
      for (const listener of listeners) {
        listener({ data });
      }
    },
  };
};

const createHost = () => {
  const preview = createPort();
  const controller = createPort();
  const hub: MessageHub = {
    channel: (name) => (name === "preview" ? preview.port : controller.port),
    batch: (callback) => callback(),
    start: () => undefined,
    close: () => undefined,
  };
  const mediaDrops: PreviewMediaDrop[] = [];
  const host = createRemotePreviewHost({
    hub,
    iframe: {} as HTMLIFrameElement,
    onReady: () => undefined,
    onError: () => undefined,
    onKeyDown: () => undefined,
    onClipboardEvent: () => undefined,
    onMediaDrop: (drop) => mediaDrops.push(drop),
    onArrowKeyReleased: () => undefined,
    onChangeCommitted: () => undefined,
  });

  return { host, preview, mediaDrops };
};

const mediaRequest: PreviewMediaRenderRequest = {
  kind: "media",
  container: "mp4",
  videoCodec: null,
  videoBitrate: "high",
  scale: 1,
  frameRange: null,
  muted: false,
};

const getRequestId = (sent: readonly unknown[], method: string) => {
  const message = sent.find(
    (candidate): candidate is { id: number; method: string } =>
      typeof candidate === "object" &&
      candidate !== null &&
      "type" in candidate &&
      candidate.type === "request" &&
      "method" in candidate &&
      candidate.method === method,
  );
  expect(message).toBeDefined();
  return message!.id;
};

test("a malformed response rejects the pending request", async () => {
  const { host, preview } = createHost();
  try {
    const pending = host.canRenderMedia(mediaRequest);
    const id = getRequestId(preview.sent, "can-render-media");
    preview.receive({ type: "response", id, ok: false });
    await expect(pending).rejects.toThrow(
      "The preview sent an invalid response.",
    );
  } finally {
    host.dispose();
  }
});

test("an invalid response value rejects the pending request", async () => {
  const { host, preview } = createHost();
  try {
    const pending = host.canRenderMedia(mediaRequest);
    const id = getRequestId(preview.sent, "can-render-media");
    preview.receive({ type: "response", id, ok: true, value: {} });
    await expect(pending).rejects.toThrow(
      "The preview reported an invalid result.",
    );
  } finally {
    host.dispose();
  }
});

test("a malformed message does not change the snapshot", () => {
  const { host, preview } = createHost();
  try {
    preview.receive({ type: "snapshot", composition: null, playerReady: true });
    const snapshot = host.getSnapshot();
    expect(snapshot).toEqual({ composition: null, playerReady: true });

    preview.receive({
      type: "snapshot",
      composition: {
        id: "Broken",
        width: 0,
        height: 1080,
        fps: 30,
        durationInFrames: 150,
        computedByCalculateMetadata: {
          width: false,
          height: false,
          fps: false,
          durationInFrames: false,
        },
      },
      playerReady: false,
    });
    expect(host.getSnapshot()).toBe(snapshot);
  } finally {
    host.dispose();
  }
});

test("dropped media is passed to the editor", () => {
  const { host, preview, mediaDrops } = createHost();
  const drop = {
    url: "https://example.com/a.png",
    dropPosition: { centerX: 20, centerY: 30 },
  };
  try {
    preview.receive({ type: "media-drop", drop: { ...drop, url: 1 } });
    preview.receive({ type: "media-drop", drop });
    expect(mediaDrops).toEqual([drop]);
  } finally {
    host.dispose();
  }
});
