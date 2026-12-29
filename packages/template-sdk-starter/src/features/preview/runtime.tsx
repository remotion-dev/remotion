import {
  BrowserBundleReloadRequiredError,
  createBrowserBundleRuntime,
  type BrowserComposition,
} from "@remotion/browser-bundler/runtime";
import {
  Canvas,
  connectEditorController,
  createEditorController,
  findEditorLayers,
  getCanvasLayerMove,
  type EditorSequencePropsChangeHandler,
  type EditorSequencePropStatusResolver,
} from "@remotion/sdk";
import { Player, type PlayerRef } from "@remotion/player";
import {
  canRenderMediaOnWeb,
  renderMediaOnWeb,
  renderStillOnWeb,
} from "@remotion/web-renderer";
import React, { useCallback, useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Internals } from "remotion";
import { readClipboardEvent } from "../shortcuts/clipboard-events";
import { isEditorShortcut } from "../shortcuts/shortcuts";
import {
  getPreviewPropStatusesKey,
  type EditorMessage,
  type MessageHub,
  type PreviewComposition,
  type PreviewCompositionSelection,
  type PreviewKeyEvent,
  type PreviewMessage,
  type PreviewOptions,
  type PreviewPropStatuses,
  type PreviewRequest,
} from "./bridge";
import { observeGestures } from "./gestures";
import { observeMediaDrops } from "./media-drop";
import { SelectionHandles } from "./selection-handles";
import { createSourceVersionTracker } from "./source-versions";

type PreviewState = {
  selection: PreviewCompositionSelection | null;
  composition: BrowserComposition | null;
  compositionRevision: number;
  options: PreviewOptions;
  revision: number;
  player: PlayerRef | null;
};

const defaultOptions: PreviewOptions = {
  showOutlines: true,
  checkerboard: false,
  zoom: "fit",
  loop: true,
  playbackRate: 1,
  inFrame: null,
  outFrame: null,
};

const createPreviewStore = () => {
  let state: PreviewState = {
    selection: null,
    composition: null,
    compositionRevision: 0,
    options: defaultOptions,
    revision: 0,
    player: null,
  };
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    getState: () => state,
    setState: (patch: Partial<PreviewState>) => {
      state = { ...state, ...patch };
      emit();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

type PreviewStore = ReturnType<typeof createPreviewStore>;

const checkerboard =
  "repeating-conic-gradient(#1c2029 0% 25%, #12151c 0% 50%) 50% / 28px 28px";

const PreviewApp: React.FC<{
  readonly store: PreviewStore;
  readonly controller: ReturnType<typeof createEditorController>;
  readonly sourceVersions: ReturnType<typeof createSourceVersionTracker>;
  readonly onReady: (revision: number) => void;
  readonly onChangeCommitted: EditorSequencePropsChangeHandler;
  readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
}> = ({
  store,
  controller,
  sourceVersions,
  onReady,
  onChangeCommitted,
  getSequencePropStatuses,
}) => {
  const state = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );
  const { composition, options, compositionRevision } = state;

  useEffect(() => {
    if (composition) {
      onReady(compositionRevision);
    }
  }, [composition, onReady, compositionRevision]);

  // A stable ref callback: a new function on every render would be re-invoked
  // by React on each commit and loop through the store.
  const setPlayer = useCallback(
    (player: PlayerRef | null) => {
      if (store.getState().player !== player) {
        store.setState({ player });
      }
    },
    [store],
  );

  if (!composition) {
    return (
      <div
        className="preview-loading"
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
        }}
      >
        Waiting for the first compilation…
      </div>
    );
  }

  const fit = options.zoom === "fit";
  const zoom = typeof options.zoom === "number" ? options.zoom : 1;
  const container = state.player?.getContainerNode() ?? null;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: fit ? "hidden" : "auto",
        background: options.checkerboard ? checkerboard : "#050608",
      }}
    >
      <div
        style={
          fit
            ? {
                position: "absolute",
                inset: 20,
              }
            : {
                // Grows with the composition, so every edge can be scrolled to.
                width: "max-content",
                minWidth: "100%",
                minHeight: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxSizing: "border-box",
                padding: 40,
              }
        }
      >
        <div
          style={
            fit
              ? { position: "absolute", inset: 0 }
              : {
                  position: "relative",
                  width: composition.width * zoom,
                  height: composition.height * zoom,
                  flexShrink: 0,
                }
          }
        >
          <Canvas
            key={composition.id}
            controller={controller}
            interaction={options.showOutlines ? "select" : "interact"}
            onChangeCommitted={onChangeCommitted}
            getSequencePropStatuses={getSequencePropStatuses}
          >
            <Player
              ref={setPlayer}
              component={composition.component}
              inputProps={composition.props}
              compositionWidth={composition.width}
              compositionHeight={composition.height}
              fps={composition.fps}
              durationInFrames={composition.durationInFrames}
              controls={false}
              loop={options.loop}
              playbackRate={options.playbackRate}
              inFrame={options.inFrame}
              outFrame={options.outFrame}
              spaceKeyToPlayOrPause={false}
              clickToPlay={false}
              doubleClickToFullscreen={false}
              acknowledgeRemotionLicense
              errorFallback={({ error }) => (
                <div
                  role="alert"
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 32,
                    color: "#fca5a5",
                    backgroundColor: "#1a0f12",
                    fontFamily: "monospace",
                    fontSize: 14,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {error.message}
                </div>
              )}
              style={{ width: "100%", height: "100%" }}
            />
          </Canvas>
          {options.showOutlines && state.player && container ? (
            <SelectionHandles
              key={`selection-handles-${composition.id}`}
              controller={controller}
              player={state.player}
              container={container}
              getSequencePropStatuses={getSequencePropStatuses}
              optimisticValues={sourceVersions.optimisticValues}
              getOptimisticValues={sourceVersions.getOptimisticValues}
              onChangeCommitted={onChangeCommitted}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};

const isEditableTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "SELECT" ||
    target.tagName === "TEXTAREA");

const toPreviewComposition = (
  composition: BrowserComposition,
): PreviewComposition => ({
  id: composition.id,
  width: composition.width,
  height: composition.height,
  fps: composition.fps,
  durationInFrames: composition.durationInFrames,
  computedByCalculateMetadata: {
    width: composition.metadataSource.width === "calculate-metadata",
    height: composition.metadataSource.height === "calculate-metadata",
    fps: composition.metadataSource.fps === "calculate-metadata",
    durationInFrames:
      composition.metadataSource.durationInFrames === "calculate-metadata",
  },
});

const playerEvents = [
  "frameupdate",
  "seeked",
  "play",
  "pause",
  "ended",
  "mutechange",
  "volumechange",
  "scalechange",
] as const;

/**
 * Runs the preview for the editor on the other end of the hub. Everything
 * the editor asks for arrives as a message, and everything it learns leaves
 * as one.
 */
export const startPreview = (hub: MessageHub) => {
  const container = document.getElementById("preview-root");
  if (!container) {
    throw new Error("The preview container was not found.");
  }

  const port = hub.channel("preview");
  const send = (message: PreviewMessage) => port.postMessage(message);
  const store = createPreviewStore();
  const controller = createEditorController();
  const sourceVersions = createSourceVersionTracker(controller);
  const connection = connectEditorController({
    controller,
    port: hub.channel("controller"),
    side: "preview",
  });
  let propStatuses: PreviewPropStatuses = {};
  let disposed = false;
  let bundleApplied = false;
  const renders = new Map<number, AbortController>();
  let waiters: {
    resolve: (composition: BrowserComposition) => void;
    reject: (error: Error) => void;
    timeout: number;
  }[] = [];

  const settleWaiters = (
    result:
      | { type: "resolved"; composition: BrowserComposition }
      | { type: "rejected"; error: Error },
  ) => {
    const pending = waiters;
    waiters = [];
    for (const waiter of pending) {
      window.clearTimeout(waiter.timeout);
      if (result.type === "resolved") {
        waiter.resolve(result.composition);
      } else {
        waiter.reject(result.error);
      }
    }
  };

  const reportError = (error: unknown) => {
    if (disposed) {
      return;
    }

    // React does not log errors itself when custom error handlers are set.
    console.error(error);
    const message = error instanceof Error ? error.message : String(error);
    settleWaiters({ type: "rejected", error: new Error(message) });
    send({ type: "error", message });
  };

  const onReady = (readyRevision: number) => {
    const { composition, revision } = store.getState();
    if (composition && readyRevision === revision) {
      settleWaiters({ type: "resolved", composition });
    }
  };

  const getSequencePropStatuses: EditorSequencePropStatusResolver = (
    nodePathInfo,
  ) => propStatuses[getPreviewPropStatusesKey(nodePathInfo)] ?? null;

  const root = createRoot(container, {
    onCaughtError: reportError,
    onUncaughtError: reportError,
  });
  root.render(
    <PreviewApp
      store={store}
      controller={controller}
      sourceVersions={sourceVersions}
      onReady={onReady}
      onChangeCommitted={(changes) => {
        send({ type: "change-committed", changes: [...changes] });
      }}
      getSequencePropStatuses={getSequencePropStatuses}
    />,
  );

  const runtime = createBrowserBundleRuntime({
    onCompositionChange: (composition) => {
      store.setState({
        composition,
        compositionRevision: store.getState().revision,
      });
    },
    onCompositionError: reportError,
  });

  const resolveSelection = (selection: PreviewCompositionSelection) => {
    if (!bundleApplied) {
      throw new Error("Compile the project before selecting a composition.");
    }

    const revision = store.getState().revision + 1;
    store.setState({ revision, selection });
    return new Promise<BrowserComposition>((resolve, reject) => {
      waiters.push({
        resolve,
        reject,
        timeout: window.setTimeout(() => {
          reportError(
            new Error(
              `Timed out while resolving the composition "${selection.compositionId}".`,
            ),
          );
        }, 30_000),
      });
      runtime.selectComposition({
        compositionId: selection.compositionId,
        inputProps: selection.inputProps,
      });
    });
  };

  // The editor learns about the composition and the player from messages.
  let sentComposition: BrowserComposition | null = null;
  let sentPlayerReady = false;
  let attachedPlayer: PlayerRef | null = null;
  let detachPlayer = () => {};
  const sendPlayerState = () => {
    if (attachedPlayer) {
      send({
        type: "player-state",
        state: {
          frame: attachedPlayer.getCurrentFrame(),
          playing: attachedPlayer.isPlaying(),
          muted: attachedPlayer.isMuted(),
          volume: attachedPlayer.getVolume(),
          scale: attachedPlayer.getScale(),
        },
      });
    }
  };

  const onPlayerError = (event: { detail: { error: Error } }) =>
    send({ type: "error", message: event.detail.error.message });
  const unsubscribeFromStore = store.subscribe(() => {
    const { composition, player } = store.getState();
    if (player !== attachedPlayer) {
      detachPlayer();
      attachedPlayer = player;
      detachPlayer = () => {};
      if (player) {
        for (const name of playerEvents) {
          player.addEventListener(name, sendPlayerState);
        }

        player.addEventListener("error", onPlayerError);
        detachPlayer = () => {
          for (const name of playerEvents) {
            player.removeEventListener(name, sendPlayerState);
          }

          player.removeEventListener("error", onPlayerError);
        };
        sendPlayerState();
      }
    }

    if (
      composition !== sentComposition ||
      (player !== null) !== sentPlayerReady
    ) {
      sentComposition = composition;
      sentPlayerReady = player !== null;
      send({
        type: "snapshot",
        composition: composition ? toPreviewComposition(composition) : null,
        playerReady: sentPlayerReady,
      });
    }
  });

  const selectionUsesArrowKeys = () => {
    const { options, player } = store.getState();
    if (!options.showOutlines) {
      return false;
    }

    const layers = findEditorLayers({
      layers: controller.layers.getSnapshot(),
      nodePathInfos: controller.selection
        .getSnapshot()
        .selectedItems.flatMap((item) =>
          item.type === "guide" || item.type === "marker"
            ? []
            : [item.nodePathInfo],
        ),
    });
    const { reasons } = getCanvasLayerMove({
      layers: layers.filter((layer) => layer !== null),
      frame: player?.getCurrentFrame() ?? 0,
      getSequencePropStatuses,
      getOptimisticValues: null,
    });
    // Right after an edit, this document can lack a layer or a status that the
    // editor already has. The editor then decides.
    return (
      layers.includes(null) ||
      reasons.some(
        (reason) =>
          reason === null ||
          reason === "computed" ||
          reason === "not-in-pixels" ||
          reason === "status-unknown",
      )
    );
  };

  const keyListener = (event: KeyboardEvent) => {
    const normalized: PreviewKeyEvent = {
      key: event.key,
      code: event.code,
      shiftKey: event.shiftKey,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      repeat: event.repeat,
      isEditable: isEditableTarget(event.target),
    };
    // The editor answers too late to prevent the default of the browser, so
    // the preview decides which keys belong to the editor.
    if (isEditorShortcut(normalized, selectionUsesArrowKeys)) {
      event.preventDefault();
      event.stopPropagation();
      send({ type: "key-down", event: normalized });
    }
  };
  window.addEventListener("keydown", keyListener);
  const clipboardListener = (event: ClipboardEvent) => {
    const clipboardEvent = readClipboardEvent(event);
    if (clipboardEvent !== null) {
      send({ type: "clipboard", event: clipboardEvent });
    }
  };
  window.addEventListener("copy", clipboardListener);
  window.addEventListener("cut", clipboardListener);
  window.addEventListener("paste", clipboardListener);
  const stopObservingMediaDrops = observeMediaDrops({
    getCanvas: store.getState,
    onDrop: (drop) => send({ type: "media-drop", drop }),
  });
  const gestures = observeGestures({
    onArrowKeyReleased: () => send({ type: "arrow-key-released" }),
  });

  const getComposition = () => {
    const { composition } = store.getState();
    if (!composition) {
      throw new Error("There is no composition to render yet.");
    }

    return composition;
  };

  const handleRequest = async (
    id: number,
    request: PreviewRequest,
  ): Promise<unknown> => {
    if (request.method === "apply-bundle") {
      await gestures.waitForRelease();
      if (disposed) throw new Error("The preview was disposed.");

      let transitionApplied = false;
      const applyTransition = () => {
        if (transitionApplied) return;
        transitionApplied = true;
        // One message: the editor must not see the remapped selection while
        // it still takes the changes for queued.
        hub.batch(() => {
          send({ type: "mounted", version: request.version });
          sourceVersions.setMounted(request.version);
        });
      };
      window.addEventListener(
        Internals.REACT_REFRESH_STARTED_EVENT,
        applyTransition,
        { capture: true, once: true },
      );
      try {
        await runtime.applyBundle(request.bundle);
        if (disposed) throw new Error("The preview was disposed.");
        applyTransition();
        bundleApplied = true;
        const { selection } = store.getState();
        if (selection) await resolveSelection(selection);
      } catch (error) {
        if (error instanceof BrowserBundleReloadRequiredError) {
          return "reload";
        }

        throw error;
      } finally {
        window.removeEventListener(
          Internals.REACT_REFRESH_STARTED_EVENT,
          applyTransition,
          true,
        );
      }

      return null;
    }

    if (request.method === "select-composition") {
      return toPreviewComposition(await resolveSelection(request.selection));
    }

    if (request.method === "can-render-media") {
      const composition = getComposition();
      const { container: format, videoCodec, scale } = request.request;
      return canRenderMediaOnWeb({
        container: format,
        videoCodec,
        width: Math.round(composition.width * scale),
        height: Math.round(composition.height * scale),
        muted: request.request.muted,
        videoBitrate: request.request.videoBitrate,
      });
    }

    const composition = getComposition();
    store.getState().player?.pause();
    const abort = new AbortController();
    renders.set(id, abort);
    try {
      const compositionForRenderer = {
        component: composition.component,
        id: composition.id,
        width: composition.width,
        height: composition.height,
        fps: composition.fps,
        durationInFrames: composition.durationInFrames,
      };
      const render = request.request;
      if (render.kind === "still") {
        const still = await renderStillOnWeb({
          composition: compositionForRenderer,
          inputProps: composition.props,
          frame: render.frame,
          scale: render.scale,
          signal: abort.signal,
        });
        return await still.blob({ format: render.format });
      }

      const { getBlob } = await renderMediaOnWeb({
        composition: compositionForRenderer,
        inputProps: composition.props,
        container: render.container,
        videoCodec: render.videoCodec,
        videoBitrate: render.videoBitrate,
        scale: render.scale,
        muted: render.muted,
        frameRange: render.frameRange,
        signal: abort.signal,
        onProgress: (progress) => {
          send({
            type: "render-progress",
            id,
            progress: {
              progress: progress.progress,
              renderedFrames: progress.renderedFrames,
              encodedFrames: progress.encodedFrames,
            },
          });
        },
      });
      // The editor cannot load a blob URL of this document, so the file
      // itself is sent.
      return await getBlob();
    } finally {
      renders.delete(id);
    }
  };

  const onMessage = ({ data }: { readonly data: unknown }) => {
    if (disposed) {
      return;
    }

    // The editor is trusted, so its messages are not validated.
    const message = data as EditorMessage;
    switch (message.type) {
      case "request": {
        const { id } = message;
        handleRequest(id, message).then(
          (value) => send({ type: "response", id, ok: true, value }),
          (error: unknown) =>
            send({
              type: "response",
              id,
              ok: false,
              error: error instanceof Error ? error.message : String(error),
            }),
        );
        break;
      }

      case "abort":
        renders.get(message.id)?.abort();
        break;
      case "set-options":
        store.setState({
          options: { ...store.getState().options, ...message.options },
        });
        break;
      case "set-prop-statuses":
        propStatuses = message.statuses;
        break;
      case "player": {
        const { player } = store.getState();
        if (!player) {
          break;
        }

        if (message.method === "seek-to") {
          player.seekTo(message.value);
        } else if (message.method === "set-volume") {
          player.setVolume(message.value);
        } else {
          player[message.method]();
        }

        break;
      }

      case "queue-change":
        sourceVersions.queueChange(message.change);
        break;
      case "set-node-paths":
        sourceVersions.setSequenceNodePaths(message.nodePaths);
        break;
      case "set-optimistic-value":
        sourceVersions.optimisticValues.set({
          nodePathInfo: message.nodePathInfo,
          effectIndex: message.effectIndex,
          key: message.key,
          value: message.value,
        });
        break;
      case "clear-optimistic-values":
        if (message.atVersion === null) {
          sourceVersions.optimisticValues.clear(message.nodePathInfo);
        } else {
          sourceVersions.optimisticValues.clearAtSourceVersion(
            message.nodePathInfo,
            message.atVersion,
          );
        }

        break;
      default:
        break;
    }
  };

  const dispose = () => {
    if (disposed) {
      return;
    }

    disposed = true;
    port.removeEventListener("message", onMessage);
    window.removeEventListener("pagehide", dispose);
    window.removeEventListener("keydown", keyListener);
    window.removeEventListener("copy", clipboardListener);
    window.removeEventListener("cut", clipboardListener);
    window.removeEventListener("paste", clipboardListener);
    stopObservingMediaDrops();
    gestures.dispose();
    for (const render of renders.values()) {
      render.abort();
    }

    settleWaiters({
      type: "rejected",
      error: new Error("The preview was disposed."),
    });
    unsubscribeFromStore();
    detachPlayer();
    connection.disconnect();
    hub.close();
    try {
      root.unmount();
    } finally {
      runtime.dispose();
    }
  };

  window.addEventListener("pagehide", dispose);
  port.addEventListener("message", onMessage);
  hub.start();
  send({ type: "ready" });
};
