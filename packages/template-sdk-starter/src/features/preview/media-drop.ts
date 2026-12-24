import type { PlayerRef } from "@remotion/player";
import { getDroppedMediaUrl, mayContainMedia } from "../layers/media-drag";
import type { PreviewMediaDrop } from "./bridge";

/**
 * Reports media that is dropped on the preview. The editor cannot see a drag
 * over this document, and only plain values can be sent to it.
 */
export const observeMediaDrops = ({
  getCanvas,
  onDrop,
}: {
  getCanvas: () => {
    player: PlayerRef | null;
    composition: { width: number; height: number } | null;
  };
  onDrop: (drop: PreviewMediaDrop) => void;
}) => {
  const onDragOver = (event: DragEvent) => {
    // The composition can have a drop zone of its own.
    if (event.defaultPrevented || !mayContainMedia(event.dataTransfer)) {
      return;
    }

    event.preventDefault();
    event.dataTransfer!.dropEffect = "copy";
  };
  const onDropped = (event: DragEvent) => {
    if (event.defaultPrevented || !mayContainMedia(event.dataTransfer)) {
      return;
    }

    // Otherwise the browser opens the file instead of the preview.
    event.preventDefault();
    const { player, composition } = getCanvas();
    const rect = player?.getContainerNode()?.getBoundingClientRect();
    if (!player || !composition || !rect) {
      return;
    }

    // The player centers the composition in its container.
    const scale = player.getScale();
    const x =
      (event.clientX - rect.left - rect.width / 2) / scale +
      composition.width / 2;
    const y =
      (event.clientY - rect.top - rect.height / 2) / scale +
      composition.height / 2;
    onDrop({
      url: getDroppedMediaUrl(event.dataTransfer!),
      // Next to the composition, the layer would not be visible.
      dropPosition: {
        centerX: Math.min(composition.width, Math.max(0, x)),
        centerY: Math.min(composition.height, Math.max(0, y)),
      },
    });
  };

  window.addEventListener("dragover", onDragOver);
  window.addEventListener("drop", onDropped);
  return () => {
    window.removeEventListener("dragover", onDragOver);
    window.removeEventListener("drop", onDropped);
  };
};
