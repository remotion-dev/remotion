"use client";

import type { EditorSequencePropChange } from "@remotion/sdk";
import { useEffect, useReducer, useRef, useState } from "react";
import { BASE_PATH } from "../../lib/base-path";
import {
  CONNECT_MESSAGE,
  createMessageHub,
  type PreviewClipboardEvent,
  type PreviewHost,
  type PreviewKeyEvent,
  type PreviewMediaDrop,
} from "./bridge";
import { createRemotePreviewHost } from "./remote-host";

export const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export const usePreviewHost = ({
  iframeRef,
  previewOrigin,
  onError,
  onKeyDown,
  onClipboardEvent,
  onMediaDrop,
  onArrowKeyReleased,
  onChangeCommitted,
}: {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  /**
   * The origin that serves the preview, such as
   * `https://preview.example.com`. With `null` the preview is loaded from
   * the origin of the editor into a sandboxed iframe.
   */
  previewOrigin: string | null;
  onError: (message: string) => void;
  onKeyDown: (event: PreviewKeyEvent) => void;
  onClipboardEvent: (event: PreviewClipboardEvent) => void;
  onMediaDrop: (drop: PreviewMediaDrop) => void;
  onArrowKeyReleased: () => void;
  onChangeCommitted: (changes: readonly EditorSequencePropChange[]) => void;
}) => {
  const [generation, reloadPreview] = useReducer((n: number) => n + 1, 0);
  const [host, setHost] = useState<PreviewHost | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onErrorRef = useRef(onError);
  const onKeyDownRef = useRef(onKeyDown);
  const onClipboardEventRef = useRef(onClipboardEvent);
  const onMediaDropRef = useRef(onMediaDrop);
  const onArrowKeyReleasedRef = useRef(onArrowKeyReleased);
  const onChangeCommittedRef = useRef(onChangeCommitted);
  onErrorRef.current = onError;
  onKeyDownRef.current = onKeyDown;
  onClipboardEventRef.current = onClipboardEvent;
  onMediaDropRef.current = onMediaDrop;
  onArrowKeyReleasedRef.current = onArrowKeyReleased;
  onChangeCommittedRef.current = onChangeCommitted;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) {
      return;
    }

    if (previewOrigin !== null && previewOrigin === window.location.origin) {
      setError(
        "PREVIEW_ORIGIN is the origin of the editor. Set it to another origin, or leave it unset to use a sandboxed iframe.",
      );
      return;
    }

    let disposed = false;
    let connected = false;
    // The host of the latest load. It replaces the one of an earlier load
    // that never answered, such as the blank document of the iframe.
    let pending: PreviewHost | null = null;
    const timeout = window.setTimeout(() => {
      if (!disposed && !connected) {
        setError(
          "Timed out while loading the preview. Run `npm run build-preview` and reload the page.",
        );
      }
    }, 30_000);

    const onLoad = () => {
      if (disposed || !iframe.contentWindow) {
        return;
      }

      if (connected) {
        setError("The preview reloaded. Reload this page to reconnect.");
        return;
      }

      pending?.dispose();
      const { port1, port2 } = new MessageChannel();
      const created = createRemotePreviewHost({
        hub: createMessageHub(port1),
        iframe,
        onReady: () => {
          if (disposed || connected) {
            return;
          }

          connected = true;
          window.clearTimeout(timeout);
          setHost(created);
        },
        onError: (message) => onErrorRef.current(message),
        onKeyDown: (event) => onKeyDownRef.current(event),
        onClipboardEvent: (event) => onClipboardEventRef.current(event),
        onMediaDrop: (drop) => onMediaDropRef.current(drop),
        onArrowKeyReleased: () => onArrowKeyReleasedRef.current(),
        onChangeCommitted: (changes) => onChangeCommittedRef.current(changes),
      });
      pending = created;
      // A sandboxed document has an opaque origin that cannot be named. The
      // message only carries the port, and it goes to the window of the
      // iframe that this editor created.
      iframe.contentWindow.postMessage(CONNECT_MESSAGE, previewOrigin ?? "*", [
        port2,
      ]);
    };

    const onIframeError = () => {
      if (!disposed) {
        setError("The preview iframe failed to load.");
      }
    };

    iframe.addEventListener("load", onLoad);
    iframe.addEventListener("error", onIframeError);
    // Never `allow-same-origin` for a preview on the origin of the editor:
    // the code of the project would get the privileges of the editor.
    iframe.setAttribute(
      "sandbox",
      previewOrigin === null
        ? "allow-scripts"
        : "allow-scripts allow-same-origin",
    );
    iframe.src = `${previewOrigin ?? ""}${BASE_PATH}/preview.html`;

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      iframe.removeEventListener("load", onLoad);
      iframe.removeEventListener("error", onIframeError);
      pending?.dispose();
      setHost(null);
    };
  }, [iframeRef, previewOrigin, generation]);

  return { host, error, reloadPreview };
};
