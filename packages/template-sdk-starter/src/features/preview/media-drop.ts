import type { PlayerRef } from "@remotion/player";
import { getDroppedMediaUrl, mayContainMedia } from "../layers/media-drag";
import type { PreviewMediaDrop } from "./bridge";

// A drag over an iframe sends its events to the iframe, not to the page around it.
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

    const scale = player.getScale();
    const x =
      (event.clientX - rect.left - rect.width / 2) / scale +
      composition.width / 2;
    const y =
      (event.clientY - rect.top - rect.height / 2) / scale +
      composition.height / 2;
    onDrop({
      url: getDroppedMediaUrl(event.dataTransfer!),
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
