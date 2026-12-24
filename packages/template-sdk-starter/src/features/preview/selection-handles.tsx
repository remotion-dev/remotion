import type { PlayerRef } from "@remotion/player";
import {
  getCanvasLayerRotation,
  getCanvasLayerRotationPivot,
  getCanvasLayerScale,
  getCanvasLayerScaleEdge,
  getCanvasSelectableOutlines,
  startCanvasLayerRotationDrag,
  startCanvasLayerScaleDrag,
  useCanvasOutlines,
  useEditorSelection,
  type CanvasOutlineEdge,
  type CanvasOutlineLayoutTarget,
  type EditorController,
  type EditorOptimisticValue,
  type EditorOptimisticValuesController,
  type EditorSelectionInteraction,
  type EditorSequencePropChange,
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
const corners = ["top-left", "top-right", "bottom-right", "bottom-left"];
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

const getDirection = (x: number, y: number) => {
  const length = Math.hypot(x, y);
  return length < 0.001 ? null : { x: x / length, y: y / length };
};

export const SelectionHandles: React.FC<{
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
  const [dragging, setDragging] = useState(false);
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
    freezeOrder: dragging,
    clearStaleCanvasHover: false,
    runtimeValueLayers: "active",
    getTargets,
  });

  const getLayers = (
    layersToChange: "pressed" | "selected",
    pressed: CanvasOutlineLayoutTarget,
  ) =>
    (layersToChange === "pressed"
      ? [pressed]
      : [...targetsByKey.values()].filter(({ selected }) => selected)
    ).map((target) => ({
      ...target,
      nodePathInfo: target.registeredNodePathInfo,
    }));
  const getScale = (targets: ReturnType<typeof getLayers>) =>
    getCanvasLayerScale({
      layers: targets,
      frame: player.getCurrentFrame(),
      getSequencePropStatuses,
      getOptimisticValues,
      getLinked: null,
    });
  const getRotation = (targets: ReturnType<typeof getLayers>) =>
    getCanvasLayerRotation({
      layers: targets,
      frame: player.getCurrentFrame(),
      getSequencePropStatuses,
      getOptimisticValues,
      getTransform3DMode: null,
    });
  const onSelect =
    (target: CanvasOutlineLayoutTarget) =>
    ({ mode }: EditorSelectionInteraction) =>
      controller.selection.select({
        item: target.selection,
        mode,
        allSelectableItems: selectableOutlines.map(({ nodePathInfo }) => ({
          type: "sequence",
          nodePathInfo,
        })),
      });
  const onDragEnd = ({
    changes,
  }: {
    changes: readonly EditorSequencePropChange[];
  }) => {
    cancelDrag.current = null;
    setDragging(false);
    if (changes.length > 0) {
      onChangeCommitted(changes);
    }
  };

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

        const [topLeft, topRight, bottomRight, bottomLeft] = outline.points;
        const width =
          (Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y) +
            Math.hypot(
              bottomRight.x - bottomLeft.x,
              bottomRight.y - bottomLeft.y,
            )) /
          2;
        const height =
          (Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y) +
            Math.hypot(
              bottomRight.x - topRight.x,
              bottomRight.y - topRight.y,
            )) /
          2;

        const [scaleReason] = getScale(getLayers("pressed", target)).reasons;
        const mayScaleAtPress =
          scaleReason === null || scaleReason === "status-unknown";
        const scaleEdges = mayScaleAtPress
          ? edges.flatMap((name) => {
              const across =
                name === "top" || name === "bottom" ? height : width;
              if (across < 16) {
                return [];
              }

              const edge = getCanvasLayerScaleEdge({
                points: outline.points,
                edge: name,
              });
              if (edge === null) {
                return [];
              }

              const onPointerDown = (
                event: React.PointerEvent<SVGLineElement>,
              ) => {
                cancelDrag.current?.();
                cancelDrag.current = startCanvasLayerScaleDrag({
                  event,
                  captureTarget: event.currentTarget,
                  edge,
                  selected: target.selected,
                  containsSelection: target.containsSelection,
                  onSelect: onSelect(target),
                  getScale: (scaled) => getScale(getLayers(scaled, target)),
                  optimisticValues,
                  onDragStart: () => setDragging(true),
                  onDragEnd,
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
                  strokeWidth={across < 32 ? 5 : 10}
                  data-scale-edge={name}
                  onPointerDown={onPointerDown}
                  style={{
                    cursor: getScaleCursor(edge.normal),
                    pointerEvents: "stroke",
                    touchAction: "none",
                  }}
                />,
              ];
            })
          : [];

        const [rotationReason] = getRotation(
          getLayers("pressed", target),
        ).reasons;
        const mayRotateAtPress =
          rotationReason === null || rotationReason === "status-unknown";
        if (!mayRotateAtPress || width < 16 || height < 16) {
          return scaleEdges;
        }

        const radius = width < 32 && height < 32 ? 3.375 : 6.75;
        const rotationCorners = outline.points.map((point, index) => {
          const previous = outline.points[(index + 3) % 4];
          const next = outline.points[(index + 1) % 4];
          const fromPrevious = getDirection(
            point.x - previous.x,
            point.y - previous.y,
          );
          const fromNext = getDirection(point.x - next.x, point.y - next.y);
          const outwards =
            fromPrevious && fromNext
              ? getDirection(
                  fromPrevious.x + fromNext.x,
                  fromPrevious.y + fromNext.y,
                )
              : null;

          const onPointerDown = (
            event: React.PointerEvent<SVGCircleElement>,
          ) => {
            const pivot = getCanvasLayerRotationPivot({
              points: outline.uncroppedPoints ?? outline.points,
              dimensions: outline.dimensions,
              transformOrigin:
                getRotation(getLayers("pressed", target)).layers[0]
                  ?.transformOrigin ?? "50% 50%",
            });
            const rect = container.getBoundingClientRect();
            cancelDrag.current?.();
            cancelDrag.current = startCanvasLayerRotationDrag({
              event,
              captureTarget: event.currentTarget,
              pivot: { x: rect.left + pivot.x, y: rect.top + pivot.y },
              selected: target.selected,
              containsSelection: target.containsSelection,
              onSelect: onSelect(target),
              getRotation: (rotated) => getRotation(getLayers(rotated, target)),
              snapping: true,
              optimisticValues,
              onDragStart: () => setDragging(true),
              onRotationChange: null,
              onDragEnd,
            });
          };

          return (
            <circle
              key={`${outline.key}-${corners[index]}`}
              cx={point.x + (outwards?.x ?? 0) * radius}
              cy={point.y + (outwards?.y ?? 0) * radius}
              r={radius}
              fill="transparent"
              data-rotation-corner={corners[index]}
              onPointerDown={onPointerDown}
              style={{
                cursor: "grab",
                pointerEvents: "all",
                touchAction: "none",
              }}
            />
          );
        });

        return [...scaleEdges, ...rotationCorners];
      })}
    </svg>
  );
};
