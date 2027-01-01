"use client";

import {
  findEditorLayers,
  getCanvasLayerMove,
  getCanvasLayerMoveChanges,
  getCanvasNudgeDelta,
  getEditorSelectionItemKey,
  getEditorSequenceActions,
  getEditorSequenceSplit,
  getTimelineDeletion,
  getTimelineLayerDuplication,
  type EditorSelectionItem,
  type EditorSequenceActions,
} from "@remotion/sdk";
import { useCallback, useEffect, useRef } from "react";
import type { CodemodProject } from "@remotion/codemods";
import type {
  PreviewClipboardEvent,
  PreviewHost,
  PreviewKeyEvent,
} from "../preview/bridge";
import { getLayerPropStatuses } from "../preview/prop-statuses";
import { getSourceVersion } from "../project/project-files";
import type { CompositionInfo } from "../compositions/compositions";
import { getSelectedEasings } from "../timeline/keyframes";
import { getNodeReference, type ResolvedLayer } from "../layers/layers";
import type { EditorState } from "../editor/editor-store";
import type { EditorActions } from "../editor/use-editor-actions";
import type { PlaybackStore } from "../playback/use-playback";
import { isTextField, readClipboardEvent } from "./clipboard-events";

const isEditableElement = (target: EventTarget | null) =>
  isTextField(target) || target instanceof HTMLSelectElement;

export const useEditorShortcuts = ({
  actions,
  playback,
  context,
}: {
  actions: EditorActions;
  playback: PlaybackStore;
  context: {
    state: EditorState;
    host: PreviewHost | null;
    layers: ResolvedLayer[];
    project: CodemodProject;
    compositions: CompositionInfo[];
    fps: number;
  };
}) => {
  const ref = useRef(context);
  ref.current = context;

  // The distance adds up while an arrow key is held, and is written as one
  // edit when it is released.
  const nudgeRef = useRef<
    Parameters<typeof getCanvasLayerMoveChanges>[0] | null
  >(null);

  const nudge = useCallback(
    (delta: NonNullable<ReturnType<typeof getCanvasNudgeDelta>>): boolean => {
      const { state, host, layers, project } = ref.current;
      if (
        !host ||
        !state.playback.showOutlines ||
        playback.getPlayer()?.isFullscreen()
      ) {
        return false;
      }

      const previous = nudgeRef.current ?? {
        move: getCanvasLayerMove({
          layers: getLayersContainingSelection(host, layers),
          frame: playback.getSnapshot().frame,
          getSequencePropStatuses: (nodePathInfo) =>
            getLayerPropStatuses({ host, project, nodePathInfo }),
          getOptimisticValues: null,
        }),
        deltaX: 0,
        deltaY: 0,
      };
      if (previous.move.layers.length === 0) {
        // The layer has a position that cannot be changed. Do not seek
        // instead, as in Remotion Studio.
        return previous.move.reasons.some(
          (reason) => reason === "computed" || reason === "not-in-pixels",
        );
      }

      nudgeRef.current = {
        move: previous.move,
        deltaX: previous.deltaX + delta.deltaX,
        deltaY: previous.deltaY + delta.deltaY,
      };
      for (const value of getCanvasLayerMoveChanges(nudgeRef.current)
        .optimisticValues) {
        host.sourceVersions.optimisticValues.set(value);
      }

      return true;
    },
    [playback],
  );

  const finishNudge = useCallback(() => {
    const { state, host } = ref.current;
    const finished = nudgeRef.current;
    if (finished === null) {
      return;
    }

    nudgeRef.current = null;
    const { changes } = getCanvasLayerMoveChanges(finished);
    for (const { nodePathInfo } of finished.move.layers) {
      if (!changes.some((change) => change.nodePathInfo === nodePathInfo)) {
        host?.sourceVersions.optimisticValues.clearAtSourceVersion(
          nodePathInfo,
          getSourceVersion(state.files),
        );
      }
    }

    if (changes.length > 0) {
      actions.commitSequencePropChanges(changes);
    }
  }, [actions]);

  const deleteItems = useCallback(
    (selectedItems: readonly EditorSelectionItem[]) => {
      const deletion = getTimelineDeletion({ selectedItems });
      if (!deletion.canDelete) {
        return;
      }

      switch (deletion.type) {
        case "keyframes":
          actions.deleteSelectedKeyframes();
          break;
        case "effects":
          actions.deleteEffects(selectedItems);
          break;
        case "layers":
          actions.deleteLayers(selectedItems, true);
          break;
        default:
          throw new Error(`Unexpected deletion: ${deletion satisfies never}`);
      }
    },
    [actions],
  );

  const handleKey = useCallback(
    (event: PreviewKeyEvent, canNudge: boolean): boolean => {
      const { state, host, layers, compositions, fps } = ref.current;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key;
      const lower = key.toLowerCase();

      if (state.dialog !== null) {
        return false;
      }

      // Taken so that the browser does not offer to save the page.
      if (mod && lower === "s") {
        return true;
      }

      if (event.isEditable) {
        return false;
      }

      if (mod && !event.altKey) {
        if (lower === "z") {
          if (event.shiftKey) {
            actions.redo();
          } else {
            actions.undo();
          }

          return true;
        }

        if (lower === "y" && !event.shiftKey) {
          actions.redo();
          return true;
        }

        if (lower === "d") {
          if (event.shiftKey) {
            const selectedLayers = getSelectedLayers(host, layers);
            const { frame } = playback.getSnapshot();
            if (
              selectedLayers.some(
                (layer) =>
                  getEditorSequenceSplit({
                    track: layer.track,
                    propStatuses: layer.timingPropStatuses,
                    frame,
                  }).canSplit,
              )
            ) {
              void actions.splitLayersAtPlayhead(selectedLayers);
            }

            return true;
          }

          const selectedItems =
            host?.controller.selection.getSnapshot().selectedItems ?? [];
          if (getTimelineLayerDuplication({ selectedItems }).canDuplicate) {
            actions.duplicateLayers(selectedItems);
          } else {
            actions.duplicateEffects(selectedItems);
          }

          return true;
        }

        if (lower === "a") {
          actions.selectAll();
          return true;
        }

        if (lower === "b") {
          actions.toggleSidebar();
          return true;
        }

        if (lower === "j") {
          actions.toggleInspector();
          return true;
        }

        if (lower === "e") {
          actions.toggleCode();
          return true;
        }

        if (key === ".") {
          actions.toggleTimeline();
          return true;
        }

        if (key === "=" || key === "+") {
          actions.zoomIn();
          return true;
        }

        if (key === "-") {
          actions.zoomOut();
          return true;
        }

        if (key === "0") {
          actions.setZoom("fit");
          return true;
        }

        return false;
      }

      if (event.altKey) {
        if (key === "ArrowUp" || key === "ArrowDown") {
          const [layer] = getSelectedLayers(host, layers);
          if (layer) {
            actions.moveSelectedLayersOneStep(
              layer,
              key === "ArrowUp" ? "up" : "down",
            );
          }

          return true;
        }

        return false;
      }

      const nudgeDelta = canNudge ? getCanvasNudgeDelta(event) : null;
      if (nudgeDelta !== null && nudge(nudgeDelta)) {
        return true;
      }

      switch (key) {
        case " ":
          if (event.repeat) return true;
          actions.togglePlayback();
          return true;
        case "ArrowLeft":
          actions.step(event.shiftKey ? -fps : -1);
          return true;
        case "ArrowRight":
          actions.step(event.shiftKey ? fps : 1);
          return true;
        case "Home":
          actions.seekToStart();
          return true;
        case "End":
          actions.seekToEnd();
          return true;
        case "Enter":
          actions.returnToStart();
          return true;
        case "Escape":
          actions.clearSelection();
          return true;
        case "Backspace":
        case "Delete": {
          if (event.repeat) return true;
          const selectedItems =
            host?.controller.selection.getSnapshot().selectedItems ?? [];
          const selectedEasings = getSelectedEasings(selectedItems);
          if (
            selectedEasings.length > 0 &&
            !selectedItems.some((item) => item.type === "keyframe")
          ) {
            void actions.applyEasing(selectedEasings, { type: "linear" });
            return true;
          }

          deleteItems(selectedItems);
          return true;
        }

        case "PageUp":
        case "PageDown": {
          const index = compositions.findIndex(
            (composition) => composition.id === state.compositionId,
          );
          const next =
            compositions[
              (index + (key === "PageUp" ? -1 : 1) + compositions.length) %
                compositions.length
            ];
          if (next) {
            actions.selectComposition(next.id);
          }

          return true;
        }

        case "+":
        case "=":
          actions.zoomIn();
          return true;
        case "-":
        case "_":
          actions.zoomOut();
          return true;
        case "0":
          actions.setZoom("fit");
          return true;
        case "?":
          actions.openDialog("shortcuts");
          return true;
        default:
          break;
      }

      if (event.shiftKey) {
        if (lower === "l") {
          actions.toggleLoop();
          return true;
        }

        if (lower === "o") {
          actions.toggleOutlines();
          return true;
        }

        return false;
      }

      switch (lower) {
        case "k":
          actions.pause();
          return true;
        case "l": {
          const { playing } = playback.getSnapshot();
          if (playing) {
            const rate = state.playback.playbackRate;
            actions.setPlaybackRate(rate >= 4 ? 1 : rate * 2);
          } else {
            actions.setPlaybackRate(1);
            actions.play();
          }

          return true;
        }

        case "a":
          actions.seekToStart();
          return true;
        case "e":
          actions.seekToEnd();
          return true;
        case "i":
          actions.setInPoint();
          return true;
        case "o":
          actions.setOutPoint();
          return true;
        case "x":
          actions.clearInOut();
          return true;
        case "m":
          actions.toggleMute();
          return true;
        case "t":
          actions.toggleCheckerboard();
          return true;
        case "f":
          actions.toggleFullscreen();
          return true;
        case "r":
          actions.openDialog("render");
          return true;
        case "g": {
          const input =
            document.querySelector<HTMLInputElement>("[data-frame-input]");
          input?.focus();
          input?.select();
          return true;
        }

        default:
          return false;
      }
    },
    [actions, deleteItems, nudge, playback],
  );

  const handleClipboardEvent = useCallback(
    (
      event: PreviewClipboardEvent,
      /** `null` if the event happened in the preview. */
      browserEvent: ClipboardEvent | null,
    ) => {
      const { state, host } = ref.current;
      if (state.dialog !== null || !host) {
        return;
      }

      const { selectedItems } = host.controller.selection.getSnapshot();
      switch (event.type) {
        case "copy":
          void actions.copyItems(selectedItems);
          break;
        case "cut":
          void actions.cutItems(selectedItems, deleteItems, browserEvent);
          break;
        case "paste":
          void actions.pasteOntoItems(selectedItems, event);
          break;
        default:
          throw new Error(`Unexpected event: ${event satisfies never}`);
      }
    },
    [actions, deleteItems],
  );

  useEffect(() => {
    const onClipboardEvent = (event: ClipboardEvent) => {
      const clipboardEvent = readClipboardEvent(event);
      if (clipboardEvent !== null) {
        handleClipboardEvent(clipboardEvent, event);
      }
    };

    window.addEventListener("copy", onClipboardEvent);
    window.addEventListener("cut", onClipboardEvent);
    window.addEventListener("paste", onClipboardEvent);
    return () => {
      window.removeEventListener("copy", onClipboardEvent);
      window.removeEventListener("cut", onClipboardEvent);
      window.removeEventListener("paste", onClipboardEvent);
    };
  }, [handleClipboardEvent]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const handled = handleKey(
        {
          key: event.key,
          code: event.code,
          shiftKey: event.shiftKey,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          repeat: event.repeat,
          isEditable: isEditableElement(event.target),
        },
        // Tabs, menus and dialogs use the arrow keys themselves.
        !event.defaultPrevented &&
          !(
            event.target instanceof Element &&
            event.target.closest(
              '[role="menu"], [role="listbox"], [role="dialog"]',
            )
          ),
      );
      if (handled) {
        event.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleKey]);

  return { handleKey, handleClipboardEvent, finishNudge };
};

/** Also a layer of which only a keyframe or an easing is selected. */
const getLayersContainingSelection = (
  host: PreviewHost,
  layers: ResolvedLayer[],
) => {
  const selected = new Set(
    findEditorLayers({
      layers,
      nodePathInfos: host.controller.selection
        .getSnapshot()
        .selectedItems.flatMap((item) =>
          item.type === "guide" || item.type === "marker"
            ? []
            : [item.nodePathInfo],
        ),
    }),
  );
  return layers
    .filter((layer) => selected.has(layer))
    .map(({ track }) => track);
};

const getSelectedLayers = (
  host: PreviewHost | null,
  layers: ResolvedLayer[],
) => {
  if (!host) {
    return [];
  }

  const selectedKeys = new Set(
    host.controller.selection
      .getSnapshot()
      .selectedItems.map(getEditorSelectionItemKey),
  );
  return layers.filter((layer) =>
    selectedKeys.has(getEditorSelectionItemKey(layer.selectionItem)),
  );
};

export const getSelectedNodes = (
  host: PreviewHost | null,
  layers: ResolvedLayer[],
  action: keyof EditorSequenceActions,
) => {
  const nodes = new Map<string, ReturnType<typeof getNodeReference>>();
  for (const layer of getSelectedLayers(host, layers)) {
    const node = getNodeReference(layer.selectionItem);
    if (
      node &&
      getEditorSequenceActions({
        track: layer.track,
        propStatuses: layer.timingPropStatuses,
      })[action]
    ) {
      nodes.set(JSON.stringify(node), node);
    }
  }

  return [...nodes.values()].filter(
    (node): node is NonNullable<typeof node> => node !== null,
  );
};
