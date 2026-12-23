import type { PlayerRef } from "@remotion/player";
import {
  getCanvasLayerScale,
  getCanvasLayerScaleEdge,
  getCanvasSelectableOutlines,
  startCanvasLayerScaleDrag,
  useCanvasOutlines,
  useEditorSelection,
  type CanvasOutlineEdge,
  type CanvasOutlineLayoutTarget,
  type EditorController,
  type EditorOptimisticValue,
  type EditorOptimisticValuesController,
  type EditorSequencePropsChangeHandler,
  type EditorSequencePropStatusResolver,
  type SequenceNodePathInfo,
} from "@remotion/sdk";
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

const edges: CanvasOutlineEdge[] = ["top", "right", "bottom", "left"];
const noCrop = { left: 0, right: 0, top: 0, bottom: 0 };
const getTargets = ({
  targets,
}: {
  targets: readonly CanvasOutlineLayoutTarget[];
}) => targets.map((target) => ({ ...target, crop: noCrop }));

const getScaleCursor = (normal: { x: number; y: number }): string => {
  const degrees = Math.atan2(normal.y, normal.x) * (180 / Math.PI);
  const normalizedDegrees = ((degrees % 180) + 180) % 180;
  const snappedDegrees = Math.round(normalizedDegrees / 45) * 45;

  if (snappedDegrees === 0 || snappedDegrees === 180) {
    return "ew-resize";
  }

  if (snappedDegrees === 45) {
    return "nwse-resize";
  }

  if (snappedDegrees === 90) {
    return "ns-resize";
  }

  return "nesw-resize";
};

export const ScaleEdges: React.FC<{
  readonly controller: EditorController;
  readonly player: PlayerRef;
  readonly container: HTMLElement;
  readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
  readonly optimisticValues: EditorOptimisticValuesController;
  readonly getOptimisticValues: (
    nodePathInfo: SequenceNodePathInfo,
  ) => Record<string, EditorOptimisticValue>;
  readonly onChangeCommitted: EditorSequencePropsChangeHandler;
}> = ({
  controller,
  player,
  container,
  getSequencePropStatuses,
  optimisticValues,
  getOptimisticValues,
  onChangeCommitted,
}) => {
  const layers = useSyncExternalStore(
    controller.layers.subscribe,
    controller.layers.getSnapshot,
    controller.layers.getSnapshot,
  );
  const { selectedItems } = useEditorSelection(controller.selection);
  const [frame, setFrame] = useState(() => player.getCurrentFrame());
  useEffect(() => {
    const onFrame = (event: { detail: { frame: number } }) =>
      setFrame(event.detail.frame);
    player.addEventListener("frameupdate", onFrame);
    player.addEventListener("seeked", onFrame);
    return () => {
      player.removeEventListener("frameupdate", onFrame);
      player.removeEventListener("seeked", onFrame);
    };
  }, [player]);

  const cancelDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelDrag.current?.(), []);

  const selectableOutlines = useMemo(
    () =>
      getCanvasSelectableOutlines({
        layers,
        frame: null,
        resolveSequenceNodePathInfo: null,
      }),
    [layers],
  );
  const sequences = useMemo(
    () => layers.map((layer) => layer.sequence),
    [layers],
  );
  const { outlines, targetsByKey } = useCanvasOutlines({
    contentRoot: container,
    selectableOutlines,
    sequences,
    frame,
    selectedItems,
    hoverController: controller.hover,
    measureAll: false,
    freezeOrder: false,
    clearStaleCanvasHover: false,
    runtimeValueLayers: "active",
    getTargets,
  });

  const getScale = (targets: readonly CanvasOutlineLayoutTarget[]) =>
    getCanvasLayerScale({
      layers: targets.map((target) => ({
        ...target,
        nodePathInfo: target.registeredNodePathInfo,
      })),
      frame: player.getCurrentFrame(),
      getSequencePropStatuses,
      getOptimisticValues,
      getLinked: null,
    });

  return (
    <svg
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        overflow: "visible",
        pointerEvents: "none",
      }}
    >
      {outlines.flatMap((outline) => {
        const target = targetsByKey.get(outline.key);
        if (!target?.containsSelection) {
          return [];
        }

        const [reason] = getScale([target]).reasons;
        const mayScaleAtPress = reason === null || reason === "status-unknown";
        if (!mayScaleAtPress) {
          return [];
        }

        return edges.flatMap((name) => {
          const edge = getCanvasLayerScaleEdge({
            points: outline.points,
            edge: name,
          });
          if (edge === null) {
            return [];
          }

          const onPointerDown = (event: React.PointerEvent<SVGLineElement>) => {
            cancelDrag.current?.();
            cancelDrag.current = startCanvasLayerScaleDrag({
              event,
              captureTarget: event.currentTarget,
              edge,
              selected: target.selected,
              containsSelection: target.containsSelection,
              onSelect: ({ mode }) =>
                controller.selection.select({
                  item: target.selection,
                  mode,
                  allSelectableItems: selectableOutlines.map(
                    ({ nodePathInfo }) => ({ type: "sequence", nodePathInfo }),
                  ),
                }),
              getScale: (scaled) =>
                getScale(
                  scaled === "pressed"
                    ? [target]
                    : [...targetsByKey.values()].filter(
                        ({ selected }) => selected,
                      ),
                ),
              optimisticValues,
              onDragStart: null,
              onDragEnd: ({ changes }) => {
                cancelDrag.current = null;
                if (changes.length > 0) {
                  onChangeCommitted(changes);
                }
              },
            });
          };

          return [
            <line
              key={`${outline.key}-${name}`}
              x1={edge.start.x}
              y1={edge.start.y}
              x2={edge.end.x}
              y2={edge.end.y}
              stroke="transparent"
              strokeWidth={10}
              data-scale-edge={name}
              onPointerDown={onPointerDown}
              style={{
                cursor: getScaleCursor(edge.normal),
                pointerEvents: "stroke",
                touchAction: "none",
              }}
            />,
          ];
        });
      })}
    </svg>
  );
};
