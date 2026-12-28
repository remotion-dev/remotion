import { useEffect, useState } from "react";
import { useEditor } from "../editor/editor-context";
import { getDroppedMediaUrl, mayContainMedia } from "../layers/media-drag";

export const useMediaDrop = ({
  frameFromClientX,
  labelWidth,
}: {
  readonly frameFromClientX: (clientX: number) => number;
  readonly labelWidth: number;
}) => {
  const { actions, composition, playback } = useEditor();
  const [dropFrame, setDropFrame] = useState<number | null>(null);

  // Escape ends the drag of a link of this page without a "dragleave" event.
  useEffect(() => {
    const onDragEnd = () => setDropFrame(null);
    window.addEventListener("dragend", onDragEnd);
    return () => window.removeEventListener("dragend", onDragEnd);
  }, []);

  const getFrame = (event: React.DragEvent) =>
    event.clientX - event.currentTarget.getBoundingClientRect().left <
    labelWidth
      ? playback.getSnapshot().frame
      : frameFromClientX(event.clientX);

  return {
    dropFrame,
    dropHandlers: {
      onDragOver: (event: React.DragEvent) => {
        if (!mayContainMedia(event.dataTransfer)) {
          return;
        }

        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDropFrame(getFrame(event));
      },
      onDragLeave: (event: React.DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDropFrame(null);
        }
      },
      onDrop: (event: React.DragEvent) => {
        if (!mayContainMedia(event.dataTransfer)) {
          return;
        }

        event.preventDefault();
        setDropFrame(null);
        void actions.addMedia({
          url: getDroppedMediaUrl(event.dataTransfer),
          acceptDataUrl: false,
          dropPosition: composition && {
            centerX: composition.width / 2,
            centerY: composition.height / 2,
          },
          frame: getFrame(event),
          preferCompositionStart: false,
        });
      },
    },
  };
};
