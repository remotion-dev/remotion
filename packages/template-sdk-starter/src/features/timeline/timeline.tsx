"use client";

import {
  editorKeyframeEasingPresets,
  findEditorLayers,
  getEditorPropStatuses,
  getEditorSelectionItemKey,
  getEditorSequenceActions,
  getEditorSequenceTimingLimits,
  startTimelineKeyframeDrag,
  useEditorSelection,
  useEditorSequenceHover,
  type EditorKeyframeEasingSegment,
  type EditorSelectionInteraction,
  type TimelineLayerMoveResult,
  type TimelineLayerTrimResult,
} from "@remotion/sdk";
import { getNodeProps } from "@remotion/codemods";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FilmIcon,
  ImageIcon,
  LayersIcon,
  Music2Icon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "../../components/ui/context-menu";
import { cn } from "../../lib/utils";
import { usePlaybackFrame } from "../playback/use-playback";
import { getErrorMessage } from "../preview/use-preview-host";
import {
  findKeyframedProp,
  getEasingSelectionItem,
  getKeyframeSelectionItem,
  getSelectedEasings,
  type EasingSelectionItem,
  type KeyframedProp,
  type KeyframeSelectionItem,
} from "./keyframes";
import { getLayerLabel, getNodeReference, type ResolvedLayer } from "../layers/layers";
import { getMoveReasonText } from "../layers/move-reason";
import { getTrimReasonText } from "../layers/trim-reason";
import { getReorderReasonText } from "../layers/layer-action-texts";
import {
  getLayerReorder,
  getLayerReorderSources,
  type LayerReorder,
  type LayerReorderSources,
} from "../layers/layer-reorder";
import { getLayerSchema, hasTimingProps } from "../inspector/schemas";
import { clamp, formatTimecode } from "../inspector/values";
import { useEditor } from "../editor/editor-context";
import { fallbackSelectionController } from "../layers/fallback-selection";
import { EasingCurve } from "./easing-curve";
import { LayerContextMenu } from "../layers/layer-actions";
import { KeyframeControls } from "./keyframe-controls";
import { KeyframeDiamond } from "./keyframe-diamond";
import { ToolbarButton } from "../editor/top-bar";

const getSelectionInteraction = (event: {
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}): EditorSelectionInteraction => {
  if (event.shiftKey) {
    return { mode: "range" };
  }

  if (event.metaKey || event.ctrlKey) {
    return { mode: "toggle" };
  }

  return { mode: "replace" };
};

const LABEL_WIDTH = 240;
const RULER_HEIGHT = 40;
const ROW_HEIGHT = 30;
const KEYFRAME_ROW_HEIGHT = 22;
const EDGE_WIDTH = 7;

type DragState = {
  layerId: string;
  mode: "move" | "start" | "end";
  startX: number;
  deltaFrames: number;
};

type ReorderDragState = {
  sources: LayerReorderSources;
  targetId: string | null;
  position: "before" | "after" | null;
  reorder: LayerReorder | null;
};

type KeyframeDragState = {
  keys: ReadonlySet<string>;
  delta: number;
};

type KeyframePointerDownHandler = (
  event: React.PointerEvent<HTMLButtonElement>,
  item: KeyframeSelectionItem | EasingSelectionItem,
) => void;

const getTickInterval = (pxPerFrame: number, fps: number) => {
  const candidates = [
    1,
    2,
    5,
    10,
    fps / 2,
    fps,
    fps * 2,
    fps * 5,
    fps * 10,
    fps * 30,
    fps * 60,
  ].filter((value) => Number.isInteger(value) && value > 0);
  return (
    candidates.find((interval) => interval * pxPerFrame >= 70) ??
    candidates.at(-1)!
  );
};

const TypeIcon: React.FC<{ readonly layer: ResolvedLayer }> = ({ layer }) => {
  const className = "size-3 shrink-0 opacity-70";
  switch (layer.track.sequence.type) {
    case "video":
      return <FilmIcon className={className} />;
    case "audio":
      return <Music2Icon className={className} />;
    case "image":
      return <ImageIcon className={className} />;
    default:
      return <LayersIcon className={className} />;
  }
};

const FrameInput: React.FC = () => {
  const { playback, actions, composition } = useEditor();
  const frame = usePlaybackFrame(playback);
  const [draft, setDraft] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const fps = composition?.fps ?? 30;
  const duration = composition?.durationInFrames ?? 1;

  return (
    <div className="flex items-center gap-1 text-[10px] tabular-nums">
      <input
        data-frame-input
        aria-label="Current frame"
        className="bg-input border-border focus-visible:border-ring h-6 w-12 rounded border px-1 text-right tabular-nums outline-none"
        value={draft ?? String(frame)}
        onFocus={(event) => {
          setDraft(String(frame));
          event.target.select();
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const typedFrame = Number(draft);
          if (
            !cancelledRef.current &&
            draft?.trim() &&
            Number.isFinite(typedFrame)
          ) {
            actions.seek(typedFrame);
          }

          cancelledRef.current = false;
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            // The blur handler still sees the draft of this render.
            cancelledRef.current = true;
            event.currentTarget.blur();
          }
        }}
      />
      <span className="text-muted-foreground tabular-nums">
        {formatTimecode(frame, fps)}
      </span>
      <span className="text-muted-foreground-dim">/</span>
      <span className="text-muted-foreground-dim tabular-nums">
        {formatTimecode(Math.max(0, duration - 1), fps)}
      </span>
    </div>
  );
};

const Playhead: React.FC<{
  readonly pxPerFrame: number;
  readonly height: number;
}> = ({ pxPerFrame, height }) => {
  const { playback } = useEditor();
  const frame = usePlaybackFrame(playback);

  return (
    <div
      className="pointer-events-none absolute top-0 z-[45]"
      style={{
        left: LABEL_WIDTH + frame * pxPerFrame,
        height,
        width: 1,
        backgroundColor: "#f43f5e",
      }}
    >
      <div
        className="absolute -top-0 left-1/2 -translate-x-1/2 border-x-[5px] border-t-[7px] border-x-transparent"
        style={{ borderTopColor: "#f43f5e" }}
      />
    </div>
  );
};

const TrackRow = memo(function TrackRow({
  layer,
  index,
  pxPerFrame,
  durationInFrames,
  selected,
  drag,
  keyframeRows,
  reorderDropPosition,
  onToggleKeyframeRows,
  onPointerDownBar,
  onDragStartLabel,
  onDragOverLabel,
  onDropLabel,
  onDragEndLabel,
}: {
  readonly layer: ResolvedLayer;
  readonly index: number;
  readonly pxPerFrame: number;
  readonly durationInFrames: number;
  readonly selected: boolean;
  readonly drag: DragState | null;
  readonly keyframeRows: "none" | "expanded" | "collapsed";
  readonly reorderDropPosition: "before" | "after" | null;
  readonly onToggleKeyframeRows: (layer: ResolvedLayer) => void;
  readonly onPointerDownBar: (
    event: React.PointerEvent,
    layer: ResolvedLayer,
    mode: DragState["mode"],
  ) => void;
  readonly onDragStartLabel: (event: React.DragEvent, layer: ResolvedLayer) => void;
  readonly onDragOverLabel: (event: React.DragEvent, layer: ResolvedLayer) => void;
  readonly onDropLabel: (event: React.DragEvent, layer: ResolvedLayer) => void;
  readonly onDragEndLabel: () => void;
}) {
  const { host, actions } = useEditor();
  const { hovered, onPointerEnter, onPointerLeave } = useEditorSequenceHover({
    controller: host!.controller.hover,
    nodePathInfo: layer.nodePathInfo,
    source: "timeline",
  });
  const { sequence, depth } = layer.track;
  const schema = getLayerSchema(layer);
  const editable = layer.source !== null && hasTimingProps(schema);
  const canReorder =
    layer.source !== null &&
    getEditorSequenceActions({ track: layer.track, propStatuses: null })
      .canReorder;
  const isDragging = drag?.layerId === sequence.id;
  const { from, duration } = sequence;
  const label = getLayerLabel(layer);
  const select = (event: React.MouseEvent) =>
    actions.selectLayer(layer, getSelectionInteraction(event));

  return (
    <LayerContextMenu layer={layer}>
      <div
        role="row"
        aria-selected={selected}
        className={cn(
          "group flex",
          selected ? "bg-selection-dim/40" : hovered ? "bg-accent/40" : "",
        )}
        style={{ height: ROW_HEIGHT }}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
      >
        <div
          className={cn(
            "bg-background-panel border-border-dim sticky left-0 z-20 flex shrink-0 items-center gap-1.5 border-r border-b pr-2 text-xs",
            selected && "bg-[#141a2a]",
          )}
          style={{ width: LABEL_WIDTH, paddingLeft: 6 + depth * 14 }}
          draggable={canReorder}
          onDragStart={(event) => onDragStartLabel(event, layer)}
          onDragOver={(event) => onDragOverLabel(event, layer)}
          onDrop={(event) => onDropLabel(event, layer)}
          onDragEnd={onDragEndLabel}
          onClick={select}
          onDoubleClick={() => {
            if (layer.source) {
              actions.reveal(
                layer.source.filePath,
                layer.source.location?.line ?? null,
                layer.source.location?.column ?? null,
              );
            }
          }}
        >
          {keyframeRows === "none" ? (
            <span className="size-3 shrink-0" />
          ) : (
            <button
              type="button"
              className="text-muted-foreground-dim hover:text-foreground flex size-3 shrink-0 items-center justify-center"
              aria-label={
                keyframeRows === "expanded"
                  ? "Hide keyframes"
                  : "Show keyframes"
              }
              aria-expanded={keyframeRows === "expanded"}
              onClick={(event) => {
                event.stopPropagation();
                onToggleKeyframeRows(layer);
              }}
            >
              {keyframeRows === "expanded" ? (
                <ChevronDownIcon className="size-3" />
              ) : (
                <ChevronRightIcon className="size-3" />
              )}
            </button>
          )}
          <TypeIcon layer={layer} />
          <span
            className={cn(
              "min-w-0 flex-1 truncate",
              selected
                ? "text-foreground"
                : "text-muted-foreground group-hover:text-foreground",
            )}
          >
            {label}
          </span>
          {!layer.source ? (
            <span
              className="text-muted-foreground-dim shrink-0 text-[10px]"
              title="This layer has no source location, so it cannot be edited here."
            >
              no source
            </span>
          ) : null}
          {reorderDropPosition ? (
            <div
              className={cn(
                "bg-primary pointer-events-none absolute right-0 left-0 h-0.5",
                reorderDropPosition === "before" ? "top-0" : "bottom-0",
              )}
            />
          ) : null}
        </div>
        <div
          className="border-border-dim relative min-w-0 flex-1 border-b"
          style={{ width: durationInFrames * pxPerFrame }}
          data-track-area
          data-row-index={index}
        >
          <div
            role="button"
            tabIndex={-1}
            aria-label={`${label}: from frame ${from}, ${duration} frames`}
            className={cn(
              "absolute top-[5px] flex h-[20px] items-center overflow-hidden rounded-[4px] text-[10px] whitespace-nowrap select-none",
              selected
                ? "bg-selection text-white"
                : hovered
                  ? "bg-white/15 text-white"
                  : sequence.type === "audio"
                    ? "bg-emerald-400/15 text-emerald-100"
                    : sequence.type === "video" || sequence.type === "image"
                      ? "bg-violet-400/15 text-violet-100"
                      : "bg-white/8 text-slate-200",
              isDragging && "opacity-80 ring-1 ring-white/40",
            )}
            style={{
              left: from * pxPerFrame,
              width: Math.max(4, duration * pxPerFrame),
            }}
            onClick={select}
            onPointerDown={(event) => {
              if (event.button !== 0) {
                return;
              }

              if (!editable) {
                return;
              }

              const rect = event.currentTarget.getBoundingClientRect();
              const offset = event.clientX - rect.left;
              const mode: DragState["mode"] =
                offset <= EDGE_WIDTH && rect.width > EDGE_WIDTH * 3
                  ? "start"
                  : rect.width - offset <= EDGE_WIDTH &&
                      rect.width > EDGE_WIDTH * 3
                    ? "end"
                    : "move";
              onPointerDownBar(event, layer, mode);
            }}
          >
            {editable ? (
              <>
                <div className="absolute top-0 left-0 h-full w-[7px]" />
                <div className="absolute top-0 right-0 h-full w-[7px]" />
              </>
            ) : null}
            <span className="truncate px-2">
              {isDragging
                ? `${from} · ${duration}f`
                : duration * pxPerFrame > 60
                  ? `${label}`
                  : ""}
            </span>
          </div>
        </div>
      </div>
    </LayerContextMenu>
  );
});

const EasingSegment: React.FC<{
  readonly prop: KeyframedProp;
  readonly segment: EditorKeyframeEasingSegment;
  readonly pxPerFrame: number;
  readonly selectedKeys: ReadonlySet<string>;
  readonly keyframeDrag: KeyframeDragState | null;
  readonly onPointerDownKeyframe: KeyframePointerDownHandler;
}> = ({
  prop,
  segment,
  pxPerFrame,
  selectedKeys,
  keyframeDrag,
  onPointerDownKeyframe,
}) => {
  const { host, actions } = useEditor();
  const item = getEasingSelectionItem(prop, segment);
  const selected = selectedKeys.has(getEditorSelectionItemKey(item));
  const shift = (frame: number) =>
    keyframeDrag?.keys.has(
      getEditorSelectionItemKey(getKeyframeSelectionItem(prop, frame)),
    )
      ? frame + keyframeDrag.delta
      : frame;
  const from = shift(segment.fromFrame);
  const to = shift(segment.toFrame);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${prop.label} easing from frame ${segment.fromFrame} to ${segment.toFrame}`}
          aria-pressed={selected}
          className="group/easing absolute top-1/2 flex h-3 -translate-y-1/2 items-center px-1"
          style={{
            left: Math.min(from, to) * pxPerFrame,
            width: Math.abs(to - from) * pxPerFrame,
          }}
          onPointerDown={(event) => onPointerDownKeyframe(event, item)}
        >
          <div
            className={cn(
              "h-0.5 w-full rounded-full",
              selected
                ? "bg-primary"
                : "bg-border group-hover/easing:bg-muted-foreground",
            )}
          />
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => event.preventDefault()}
        className="min-w-[160px]"
      >
        {editorKeyframeEasingPresets.map((preset) => (
          <ContextMenuItem
            key={preset.id}
            onSelect={() => {
              const selectedEasings = getSelectedEasings(
                host?.controller.selection.getSnapshot().selectedItems ?? [],
              );
              void actions.applyEasing(
                selected && selectedEasings.length > 0
                  ? selectedEasings
                  : [item],
                preset.easing,
              );
            }}
          >
            <EasingCurve easing={preset.easing} width={18} height={14} />
            {preset.label}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
};

const KeyframeRow = memo(function KeyframeRow({
  prop,
  pxPerFrame,
  durationInFrames,
  selectedKeys,
  keyframeDrag,
  onPointerDownKeyframe,
}: {
  readonly prop: KeyframedProp;
  readonly pxPerFrame: number;
  readonly durationInFrames: number;
  readonly selectedKeys: ReadonlySet<string>;
  readonly keyframeDrag: KeyframeDragState | null;
  readonly onPointerDownKeyframe: KeyframePointerDownHandler;
}) {
  const { actions } = useEditor();
  const { label } = prop;
  const layerSelected = selectedKeys.has(
    getEditorSelectionItemKey(prop.layer.selectionItem),
  );

  return (
    <div
      role="row"
      className={cn("flex", layerSelected && "bg-selection-dim/20")}
      style={{ height: KEYFRAME_ROW_HEIGHT }}
    >
      <div
        className="bg-background-panel border-border-dim text-muted-foreground-dim sticky left-0 z-20 flex shrink-0 items-center gap-1.5 border-r border-b pr-2 text-[10px]"
        style={{
          width: LABEL_WIDTH,
          paddingLeft: 24 + (prop.layer.track.depth + 1) * 14,
        }}
      >
        <KeyframeControls prop={prop} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </div>
      <div
        className="border-border-dim relative min-w-0 flex-1 border-b"
        style={{ width: durationInFrames * pxPerFrame }}
        data-track-area
      >
        {prop.easingSegments.map((segment) => (
          <EasingSegment
            key={`${segment.fromFrame}-${segment.toFrame}`}
            prop={prop}
            segment={segment}
            pxPerFrame={pxPerFrame}
            selectedKeys={selectedKeys}
            keyframeDrag={keyframeDrag}
            onPointerDownKeyframe={onPointerDownKeyframe}
          />
        ))}
        {prop.keyframes.map((keyframe) => {
          if (keyframe.frame < 0 || keyframe.frame >= durationInFrames) {
            return null;
          }

          const item = getKeyframeSelectionItem(prop, keyframe.frame);
          const itemKey = getEditorSelectionItemKey(item);
          const dragging = keyframeDrag?.keys.has(itemKey) === true;
          const frame = keyframe.frame + (dragging ? keyframeDrag.delta : 0);
          const selected = selectedKeys.has(itemKey);
          return (
            <button
              key={keyframe.frame}
              type="button"
              aria-label={`${label} keyframe at frame ${keyframe.frame}`}
              aria-pressed={selected}
              className={cn(
                "absolute top-1/2 flex size-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center",
                selected || dragging
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
              style={{ left: frame * pxPerFrame }}
              onPointerDown={(event) => onPointerDownKeyframe(event, item)}
              onDoubleClick={() => actions.seek(keyframe.frame)}
            >
              <KeyframeDiamond filled size={10} />
            </button>
          );
        })}
      </div>
    </div>
  );
});

export const Timeline: React.FC = () => {
  const {
    host,
    layers,
    keyframedProps,
    composition,
    playback,
    actions,
    state,
    project,
    dispatch,
  } = useEditor();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(800);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [snapFrame, setSnapFrame] = useState<number | null>(null);
  const layersDraggedRef = useRef(false);
  const [reorderDrag, setReorderDrag] = useState<ReorderDragState | null>(null);
  const [keyframeDrag, setKeyframeDrag] = useState<KeyframeDragState | null>(
    null,
  );
  const [collapsedLayers, setCollapsedLayers] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const durationInFrames = composition?.durationInFrames ?? 1;
  const fps = composition?.fps ?? 30;
  const basePxPerFrame = Math.max(
    0.05,
    (width - LABEL_WIDTH - 16) / durationInFrames,
  );
  const pxPerFrame = basePxPerFrame * zoom;
  const timelineWidth = durationInFrames * pxPerFrame;
  const { inFrame, outFrame } = state.playback;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const selection = useEditorSelection(
    host?.controller.selection ?? fallbackSelectionController,
  );
  const selectedKeys = useMemo(
    () => new Set(selection.selectedItems.map(getEditorSelectionItemKey)),
    [selection.selectedItems],
  );
  const keyframedPropsByLayer = useMemo(() => {
    const byLayer = new Map<string, KeyframedProp[]>();
    for (const prop of keyframedProps) {
      const key = getEditorSelectionItemKey(prop.layer.selectionItem);
      byLayer.set(key, [...(byLayer.get(key) ?? []), prop]);
    }

    return byLayer;
  }, [keyframedProps]);
  const getVisibleKeyframeRows = (layer: ResolvedLayer): KeyframedProp[] => {
    const key = getEditorSelectionItemKey(layer.selectionItem);
    return collapsedLayers.has(key)
      ? []
      : (keyframedPropsByLayer.get(key) ?? []);
  };
  const toggleKeyframeRows = useCallback((layer: ResolvedLayer) => {
    const key = getEditorSelectionItemKey(layer.selectionItem);
    setCollapsedLayers((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }

      return next;
    });
  }, []);

  const onDragStartLabel = useCallback(
    (event: React.DragEvent, layer: ResolvedLayer) => {
      if (!layer.source || !host) {
        event.preventDefault();
        return;
      }

      const result = getLayerReorderSources({
        layers,
        layer,
        selectedItems: host.controller.selection.getSnapshot().selectedItems,
      });
      if (!result.canReorder) {
        event.preventDefault();
        actions.notifyError(new Error(getReorderReasonText(result.reason)));
        return;
      }

      const orderedLayers = result.movedLayers;
      if (orderedLayers.length > 1) {
        const dragImage = document.createElement("div");
        Object.assign(dragImage.style, {
          backgroundColor: "#141a2a",
          boxShadow: "0 4px 16px #0008",
          color: "#fff",
          fontFamily: "Arial, Helvetica, sans-serif",
          fontSize: "12px",
          left: "0",
          pointerEvents: "none",
          position: "fixed",
          top: "0",
          width: `${LABEL_WIDTH}px`,
          zIndex: "2147483647",
        });
        for (const selectedLayer of orderedLayers) {
          const row = document.createElement("div");
          row.textContent = getLayerLabel(selectedLayer);
          Object.assign(row.style, {
            alignItems: "center",
            borderBottom: "1px solid #ffffff24",
            boxSizing: "border-box",
            display: "flex",
            height: `${ROW_HEIGHT}px`,
            overflow: "hidden",
            paddingLeft: `${6 + selectedLayer.track.depth * 14}px`,
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          });
          dragImage.appendChild(row);
        }

        document.body.appendChild(dragImage);
        const labelRect = event.currentTarget.getBoundingClientRect();
        event.dataTransfer.setDragImage(
          dragImage,
          event.clientX - labelRect.left,
          orderedLayers.indexOf(layer) * ROW_HEIGHT +
            event.clientY -
            labelRect.top,
        );
        requestAnimationFrame(() => dragImage.remove());
      }

      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(
        "application/x-remotion-layer-reorder",
        "move",
      );
      setReorderDrag({
        sources: result.sources,
        targetId: null,
        position: null,
        reorder: null,
      });
    },
    [actions, host, layers],
  );

  const onDragOverLabel = useCallback(
    (event: React.DragEvent, layer: ResolvedLayer) => {
      if (!reorderDrag || !layer.source) {
        return;
      }

      const position =
        event.clientY < event.currentTarget.getBoundingClientRect().top + 15
          ? "before"
          : "after";
      const drop = getLayerReorder({
        layers,
        sources: reorderDrag.sources,
        target: layer,
        position,
      });
      if (!drop.canDrop) {
        setReorderDrag((current) =>
          current?.targetId === null
            ? current
            : current && {
                ...current,
                targetId: null,
                position: null,
                reorder: null,
              },
        );
        return;
      }

      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setReorderDrag((current) =>
        current?.targetId === layer.track.sequence.id &&
        current.position === position
          ? current
          : current && {
              ...current,
              targetId: layer.track.sequence.id,
              position,
              reorder: drop.reorder,
            },
      );
    },
    [layers, reorderDrag],
  );

  const onDropLabel = useCallback(
    (event: React.DragEvent, layer: ResolvedLayer) => {
      if (
        !reorderDrag?.reorder ||
        reorderDrag.targetId !== layer.track.sequence.id
      ) {
        return;
      }

      event.preventDefault();
      const { nodes, target, position } = reorderDrag.reorder;
      void actions.reorderNodes(nodes, target, position);
      setReorderDrag(null);
    },
    [actions, reorderDrag],
  );

  const frameFromClientX = useCallback(
    (clientX: number) => {
      const element = scrollRef.current;
      if (!element) {
        return 0;
      }

      const rect = element.getBoundingClientRect();
      const x = clientX - rect.left + element.scrollLeft - LABEL_WIDTH;
      return clamp(Math.round(x / pxPerFrame), 0, durationInFrames - 1);
    },
    [durationInFrames, pxPerFrame],
  );

  const scrub = useCallback(
    (event: React.PointerEvent) => {
      playback.getPlayer()?.pause();
      actions.seek(frameFromClientX(event.clientX));
    },
    [actions, frameFromClientX, playback],
  );

  const moveLayers = useCallback(
    (event: React.PointerEvent, layer: ResolvedLayer) => {
      const move = actions.getLayerMove(layer);
      if (!move) {
        return;
      }

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is an optimization; the window listeners below track the
        // pointer either way.
      }

      const startX = event.clientX;
      const listeners = new AbortController();
      let deltaFrames = 0;
      let result: TimelineLayerMoveResult | null = null;

      const onMove = (moveEvent: PointerEvent) => {
        const nextDelta = Math.round((moveEvent.clientX - startX) / pxPerFrame);
        if (nextDelta === deltaFrames) {
          return;
        }

        deltaFrames = nextDelta;
        if (!layersDraggedRef.current) {
          layersDraggedRef.current = true;
          if (
            !selectedKeys.has(getEditorSelectionItemKey(layer.selectionItem))
          ) {
            actions.selectLayer(layer, { mode: "replace" });
          }
        }

        setDrag({
          layerId: layer.track.sequence.id,
          mode: "move",
          startX,
          deltaFrames,
        });
        if (move.canMove) {
          result = move.getResult({
            delta: deltaFrames,
            snapping: { pixelsPerFrame: pxPerFrame },
          });
          setSnapFrame(result.snapFrame);
          actions.previewLayerMove(result);
        }
      };

      const end = (released: boolean) => {
        listeners.abort();
        setDrag(null);
        setSnapFrame(null);
        if (!move.canMove) {
          if (released && deltaFrames !== 0) {
            const [blockingLayer] = findEditorLayers({
              layers,
              nodePathInfos: [move.nodePathInfo],
            });
            actions.notifyError(
              new Error(
                getMoveReasonText(
                  move.reason,
                  getLayerLabel(blockingLayer ?? layer),
                ),
              ),
            );
          }
        } else if (result && released && result.delta !== 0) {
          void actions.commitLayerMove(result);
        } else if (result) {
          actions.cancelLayerMove(result);
        }
      };

      const { signal } = listeners;
      window.addEventListener("pointermove", onMove, { signal });
      window.addEventListener("pointerup", () => end(true), { signal });
      window.addEventListener("pointercancel", () => end(false), { signal });
      window.addEventListener(
        "keydown",
        (keyEvent) => {
          if (keyEvent.key === "Escape") {
            // Otherwise the shortcut of the editor clears the selection.
            keyEvent.stopImmediatePropagation();
            keyEvent.preventDefault();
            end(false);
          }
        },
        { capture: true, signal },
      );

      // Escape ends the move before the pointer is released.
      const release = new AbortController();
      const onRelease = () => {
        release.abort();
        // The click of the release comes directly after this event.
        setTimeout(() => {
          layersDraggedRef.current = false;
        });
      };

      window.addEventListener("pointerup", onRelease, {
        signal: release.signal,
      });
      window.addEventListener("pointercancel", onRelease, {
        signal: release.signal,
      });
    },
    [actions, layers, pxPerFrame, selectedKeys],
  );

  const trimLayerEnds = useCallback(
    (event: React.PointerEvent, layer: ResolvedLayer) => {
      const trim = actions.getLayerTrim(layer);
      if (!trim) {
        return;
      }

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is an optimization; the window listeners below track the
        // pointer either way.
      }

      const startX = event.clientX;
      const listeners = new AbortController();
      let deltaFrames = 0;
      let result: TimelineLayerTrimResult | null = null;

      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== event.pointerId) {
          return;
        }

        const nextDelta = Math.round((moveEvent.clientX - startX) / pxPerFrame);
        if (nextDelta === deltaFrames) {
          return;
        }

        deltaFrames = nextDelta;
        layersDraggedRef.current = true;
        setDrag({
          layerId: layer.track.sequence.id,
          mode: "end",
          startX,
          deltaFrames,
        });
        if (trim.canTrim) {
          result = trim.getResult({ delta: deltaFrames });
          actions.previewLayerTrim(result);
        }
      };

      const end = (released: boolean) => {
        listeners.abort();
        setDrag(null);
        if (!trim.canTrim) {
          if (released && deltaFrames !== 0) {
            const [blockingLayer] = findEditorLayers({
              layers,
              nodePathInfos: [trim.nodePathInfo],
            });
            actions.notifyError(
              new Error(
                getTrimReasonText(
                  trim.reason,
                  getLayerLabel(blockingLayer ?? layer),
                ),
              ),
            );
          }
        } else if (result && released && result.propChanges.length > 0) {
          const changed = result.propChanges.map(
            ({ nodePathInfo }) => nodePathInfo,
          );
          actions.cancelLayerTrim(
            trim.nodePathInfos.filter(
              (nodePathInfo) => !changed.includes(nodePathInfo),
            ),
          );
          void actions.commitLayerTrim(result);
        } else {
          actions.cancelLayerTrim(trim.nodePathInfos);
        }
      };

      const { signal } = listeners;
      window.addEventListener("pointermove", onMove, { signal });
      for (const type of ["pointerup", "pointercancel"] as const) {
        window.addEventListener(
          type,
          (endEvent) => {
            if (endEvent.pointerId === event.pointerId) {
              end(type === "pointerup");
            }
          },
          { signal },
        );
      }

      window.addEventListener(
        "keydown",
        (keyEvent) => {
          if (keyEvent.key === "Escape") {
            keyEvent.stopImmediatePropagation();
            keyEvent.preventDefault();
            end(false);
          }
        },
        { capture: true, signal },
      );

      const release = new AbortController();
      const onRelease = () => {
        release.abort();
        // The click of the release comes directly after this event.
        setTimeout(() => {
          layersDraggedRef.current = false;
        });
      };

      window.addEventListener("pointerup", onRelease, {
        signal: release.signal,
      });
      window.addEventListener("pointercancel", onRelease, {
        signal: release.signal,
      });
    },
    [actions, layers, pxPerFrame],
  );

  const onPointerDownBar = useCallback(
    (event: React.PointerEvent, layer: ResolvedLayer, mode: DragState["mode"]) => {
      if (mode === "move") {
        moveLayers(event, layer);
        return;
      }

      if (mode === "end") {
        trimLayerEnds(event, layer);
        return;
      }

      const node = getNodeReference(layer.selectionItem);
      const limits = host
        ? getEditorSequenceTimingLimits({
            track: layer.track,
            tracks: host.controller.layers.getSnapshot(),
            sequences: host.controller.layers.getSequences(),
            compositionDurationInFrames: durationInFrames,
            getSequencePropStatuses: (_, keys) => {
              if (!node) {
                return null;
              }

              try {
                return getNodeProps({ project, node, keys: [...keys] }).props;
              } catch {
                return null;
              }
            },
            getMediaDurationInSeconds: () => null,
          })
        : null;
      if (!limits) {
        return;
      }

      const start: DragState = {
        layerId: layer.track.sequence.id,
        mode,
        startX: event.clientX,
        deltaFrames: 0,
      };
      dragRef.current = start;
      const target = event.currentTarget as HTMLElement;
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // Capture is an optimization; the window listeners below track the
        // pointer either way.
      }

      const { sequence } = layer.track;
      const runtimeValues =
        sequence.controls?.runtimeValues.getSnapshot() ?? {};
      const parentOffset = (frame: number) =>
        limits.getParentFrame(frame) - layer.track.localStart;
      const end = sequence.from + sequence.duration;
      const visibleDuration = parentOffset(end);
      let sourceFrom = 0;
      let sourceTrimBefore =
        typeof runtimeValues.trimBefore === "number"
          ? runtimeValues.trimBefore
          : 0;
      let blocked: string | null = null;
      if (node) {
        try {
          const props = getEditorPropStatuses({
            props: getNodeProps({
              project,
              node,
              keys: ["from", "durationInFrames", "trimBefore"],
            }).props,
            videoConfig: sequence.controls?.videoConfigValues ?? null,
            includeCallbackKeyframes: false,
          });
          const fromStatus = props.from;
          const trimBeforeStatus = props.trimBefore;
          const allowed = getEditorSequenceActions({
            track: layer.track,
            propStatuses: props,
          });
          if (!allowed.canTrimStart) {
            const computedKey = ["from", "durationInFrames", "trimBefore"].find(
              (key) => props[key]?.status === "computed",
            );
            blocked = computedKey
              ? `The "${computedKey}" prop of ${getLayerLabel(layer)} is computed. Edit it in the code instead.`
              : `${getLayerLabel(layer)} cannot be trimmed on the timeline.`;
          }

          if (
            fromStatus?.status === "static" &&
            typeof fromStatus.codeValue === "number"
          ) {
            sourceFrom = fromStatus.codeValue;
          }

          if (
            trimBeforeStatus?.status === "static" &&
            typeof trimBeforeStatus.codeValue === "number"
          ) {
            sourceTrimBefore = trimBeforeStatus.codeValue;
          }
        } catch (error) {
          blocked = getErrorMessage(error);
        }
      }

      const normalizeSourceFrame = (value: number) => {
        const rounded = Math.round(value);
        const tolerance = Number.EPSILON * Math.max(1, Math.abs(value)) * 8;
        return Math.abs(value - rounded) <= tolerance ? rounded : value;
      };

      const getUpdates = (deltaFrames: number) => {
        const hiddenStart = parentOffset(sequence.from);
        const parentDeltaFrames = clamp(
          parentOffset(sequence.from + deltaFrames),
          Math.max(
            limits.minimumFrom - layer.track.localStart,
            parentOffset(layer.track.parentVisibleStart),
          ),
          Math.max(
            hiddenStart,
            Math.min(limits.initialDuration, visibleDuration) -
              limits.minimumDuration,
          ),
        );
        // The ramp starts over at the new left edge. The skipped prefix and
        // the remaining duration can cover different parts of the curve.
        const childDeltaFrames = limits.getSourceDuration(parentDeltaFrames);
        return [
          {
            key: "from",
            value: normalizeSourceFrame(sourceFrom + parentDeltaFrames),
            defaultValue: 0,
          },
          {
            key: "durationInFrames",
            value: normalizeSourceFrame(
              limits.getSourceDuration(
                limits.initialDuration - parentDeltaFrames,
              ),
            ),
            defaultValue: null,
          },
          {
            key: "trimBefore",
            value: normalizeSourceFrame(
              Math.max(0, sourceTrimBefore + childDeltaFrames),
            ),
            defaultValue: 0,
          },
        ];
      };

      const onMove = (move: PointerEvent) => {
        const current = dragRef.current;
        if (!current) {
          return;
        }

        const deltaFrames = Math.round(
          (move.clientX - current.startX) / pxPerFrame,
        );
        if (deltaFrames === current.deltaFrames) {
          return;
        }

        const next = { ...current, deltaFrames };
        dragRef.current = next;
        setDrag(deltaFrames === 0 ? null : next);
        if (node && blocked === null) {
          actions.previewLayerProps(
            layer,
            Object.fromEntries(
              getUpdates(deltaFrames).map(({ key, value }) => [key, value]),
            ),
          );
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        const current = dragRef.current;
        dragRef.current = null;
        setDrag(null);
        if (!current || current.deltaFrames === 0 || !node || !layer.source) {
          actions.cancelLayerPreview(layer);
          return;
        }

        if (blocked !== null) {
          actions.notifyError(new Error(blocked));
          return;
        }

        void actions.commitLayerProps(
          layer,
          getUpdates(current.deltaFrames),
          getLayerSchema(layer),
        );
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [
      actions,
      durationInFrames,
      host,
      moveLayers,
      project,
      pxPerFrame,
      trimLayerEnds,
    ],
  );

  const keyframedPropsRef = useRef(keyframedProps);
  keyframedPropsRef.current = keyframedProps;
  const cancelKeyframeDragRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelKeyframeDragRef.current?.(), []);
  const onPointerDownKeyframe = useCallback(
    (
      event: React.PointerEvent<HTMLButtonElement>,
      item: KeyframeSelectionItem | EasingSelectionItem,
    ) => {
      if (!host) {
        return;
      }

      // The press does not move the focus. The preview would receive Escape
      // instead of the drag, and a text field the shortcuts.
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      // Otherwise Copy takes text that is still selected.
      window.getSelection()?.removeAllRanges();

      const { selection } = host.controller;
      cancelKeyframeDragRef.current = startTimelineKeyframeDrag({
        event,
        captureTarget: event.currentTarget,
        item,
        getSelectedItems: () => selection.getSnapshot().selectedItems,
        onSelect: (interaction) => actions.selectKeyframe(item, interaction),
        getKeyframeProp: (keyframe) =>
          findKeyframedProp(keyframedPropsRef.current, keyframe),
        timelineWidth,
        durationInFrames,
        optimisticValues: host.sourceVersions.optimisticValues,
        onDragStart: (keyframes) =>
          setKeyframeDrag({
            keys: new Set(keyframes.map(getEditorSelectionItemKey)),
            delta: 0,
          }),
        onDragMove: (delta) =>
          setKeyframeDrag((current) => current && { ...current, delta }),
        onDragEnd: ({ changes, selectedItems }) => {
          cancelKeyframeDragRef.current = null;
          setKeyframeDrag(null);
          if (
            changes.length > 0 &&
            actions.commitKeyframeChanges(changes) &&
            selectedItems !== null
          ) {
            selection.setSelectedItems(selectedItems);
          }
        },
      });
    },
    [actions, durationInFrames, host, timelineWidth],
  );

  const ticks = useMemo(() => {
    const interval = getTickInterval(pxPerFrame, fps);
    const result: { frame: number; label: string; major: boolean }[] = [];
    for (let frame = 0; frame <= durationInFrames; frame += interval) {
      result.push({
        frame,
        label:
          interval >= fps ? formatTimecode(frame, fps).slice(3) : String(frame),
        major: true,
      });
    }

    return result;
  }, [durationInFrames, fps, pxPerFrame]);

  if (!host) {
    return null;
  }

  const contentHeight = layers.reduce(
    (height, layer) =>
      height +
      ROW_HEIGHT +
      getVisibleKeyframeRows(layer).length * KEYFRAME_ROW_HEIGHT,
    RULER_HEIGHT,
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={scrollRef}
        className="relative min-h-0 flex-1 overflow-auto"
        onPointerDownCapture={() => {
          layersDraggedRef.current = false;
        }}
        onClickCapture={(event) => {
          // The click at the end of a move would select only one layer.
          if (layersDraggedRef.current) {
            event.stopPropagation();
          }
        }}
        onWheel={(event) => {
          if (event.altKey || event.ctrlKey) {
            event.preventDefault();
            setZoom((value) =>
              clamp(value * (event.deltaY < 0 ? 1.15 : 1 / 1.15), 1, 40),
            );
          }
        }}
        onPointerDown={(event) => {
          const target = event.target as HTMLElement;
          if (
            event.button === 0 &&
            target.closest("[data-track-area]") &&
            !target.closest('[role="button"]')
          ) {
            actions.clearSelection();
            scrub(event);
          }
        }}
      >
        <div
          className="relative"
          style={{
            width: LABEL_WIDTH + timelineWidth,
            minWidth: "100%",
            height: contentHeight,
          }}
        >
          <div
            className="bg-background-panel sticky top-0 z-40 flex"
            style={{ height: RULER_HEIGHT }}
          >
            <div
              className="bg-background-panel border-border sticky left-0 z-50 flex shrink-0 items-center gap-1 border-r border-b px-2"
              style={{ width: LABEL_WIDTH }}
            >
              <FrameInput />
              <span className="flex-1" />
              <ToolbarButton
                size="icon-xs"
                label="Zoom out timeline"
                onClick={() => setZoom((value) => Math.max(1, value / 1.5))}
                disabled={zoom <= 1}
              >
                <ZoomOutIcon />
              </ToolbarButton>
              <ToolbarButton
                size="icon-xs"
                label="Zoom in timeline"
                onClick={() => setZoom((value) => Math.min(40, value * 1.5))}
              >
                <ZoomInIcon />
              </ToolbarButton>
            </div>
            <div
              role="slider"
              aria-label="Timeline ruler"
              aria-valuemin={0}
              aria-valuemax={durationInFrames - 1}
              aria-valuenow={playback.getSnapshot().frame}
              tabIndex={-1}
              className="border-border relative flex-1 border-b select-none"
              style={{ width: timelineWidth }}
              onPointerDown={(event) => {
                if (event.button !== 0) {
                  return;
                }

                const target = event.currentTarget;
                target.setPointerCapture(event.pointerId);
                scrub(event);
              }}
              onPointerMove={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  scrub(event);
                }
              }}
              onPointerUp={(event) =>
                event.currentTarget.releasePointerCapture(event.pointerId)
              }
            >
              {ticks.map((tick) => (
                <div
                  key={tick.frame}
                  className="text-muted-foreground-dim absolute bottom-0 flex flex-col items-start text-[10px] tabular-nums"
                  style={{ left: tick.frame * pxPerFrame }}
                >
                  <span className="translate-x-1 leading-none">
                    {tick.label}
                  </span>
                  <div className="bg-border mt-0.5 h-1.5 w-px" />
                </div>
              ))}
              {inFrame !== null ? (
                <InOutHandle
                  kind="in"
                  frame={inFrame}
                  pxPerFrame={pxPerFrame}
                  onChange={(frame) =>
                    actions.setInOut(
                      frame,
                      outFrame !== null && outFrame <= frame ? null : outFrame,
                    )
                  }
                  frameFromClientX={frameFromClientX}
                />
              ) : null}
              {outFrame !== null ? (
                <InOutHandle
                  kind="out"
                  frame={outFrame}
                  pxPerFrame={pxPerFrame}
                  onChange={(frame) =>
                    actions.setInOut(
                      inFrame !== null && inFrame >= frame ? null : inFrame,
                      frame,
                    )
                  }
                  frameFromClientX={frameFromClientX}
                />
              ) : null}
            </div>
          </div>
          {layers.length === 0 ? (
            <div
              className="text-muted-foreground absolute flex items-center text-xs"
              style={{ left: LABEL_WIDTH + 12, top: RULER_HEIGHT + 10 }}
            >
              {composition
                ? "No layers are mounted at this point in time."
                : "Waiting for the preview…"}
            </div>
          ) : null}
          {layers.map((layer, index) => {
            const layerKey = getEditorSelectionItemKey(layer.selectionItem);
            const hasKeyframeRows = keyframedPropsByLayer.has(layerKey);
            return (
              <React.Fragment key={layerKey}>
                <TrackRow
                  layer={layer}
                  index={index}
                  pxPerFrame={pxPerFrame}
                  durationInFrames={durationInFrames}
                  selected={selectedKeys.has(layerKey)}
                  drag={drag}
                  reorderDropPosition={
                    reorderDrag?.targetId === layer.track.sequence.id
                      ? reorderDrag.position
                      : null
                  }
                  keyframeRows={
                    !hasKeyframeRows
                      ? "none"
                      : collapsedLayers.has(layerKey)
                        ? "collapsed"
                        : "expanded"
                  }
                  onToggleKeyframeRows={toggleKeyframeRows}
                  onPointerDownBar={onPointerDownBar}
                  onDragStartLabel={onDragStartLabel}
                  onDragOverLabel={onDragOverLabel}
                  onDropLabel={onDropLabel}
                  onDragEndLabel={() => setReorderDrag(null)}
                />
                {getVisibleKeyframeRows(layer).map((prop) => (
                  <KeyframeRow
                    key={prop.rowNodePathInfo.auxiliaryKeys.join(".")}
                    prop={prop}
                    pxPerFrame={pxPerFrame}
                    durationInFrames={durationInFrames}
                    selectedKeys={selectedKeys}
                    keyframeDrag={keyframeDrag}
                    onPointerDownKeyframe={onPointerDownKeyframe}
                  />
                ))}
              </React.Fragment>
            );
          })}
          {inFrame !== null && inFrame > 0 ? (
            <div
              className="pointer-events-none absolute top-0 z-20 bg-black/45"
              style={{
                left: LABEL_WIDTH,
                width: inFrame * pxPerFrame,
                height: contentHeight,
              }}
            />
          ) : null}
          {outFrame !== null && outFrame < durationInFrames - 1 ? (
            <div
              className="pointer-events-none absolute top-0 z-20 bg-black/45"
              style={{
                left: LABEL_WIDTH + (outFrame + 1) * pxPerFrame,
                width: (durationInFrames - outFrame - 1) * pxPerFrame,
                height: contentHeight,
              }}
            />
          ) : null}
          <Playhead pxPerFrame={pxPerFrame} height={contentHeight} />
          {snapFrame === null ? null : (
            <div
              className="bg-primary pointer-events-none absolute top-0 z-[45] w-px"
              style={{
                left: LABEL_WIDTH + snapFrame * pxPerFrame,
                height: contentHeight,
              }}
            />
          )}
        </div>
      </div>
      {state.layout.showTimeline && layers.some((layer) => !layer.source) ? (
        <button
          type="button"
          className="text-muted-foreground-dim hover:text-muted-foreground border-border border-t px-3 py-1 text-left text-[10px]"
          onClick={() =>
            dispatch({
              type: "set-layout",
              patch: { showInspector: true, inspectorTab: "inspector" },
            })
          }
        >
          Some layers have no source location and cannot be edited here. They
          are rendered by dependencies or by code the compiler did not process.
        </button>
      ) : null}
    </div>
  );
};

const InOutHandle: React.FC<{
  readonly kind: "in" | "out";
  readonly frame: number;
  readonly pxPerFrame: number;
  readonly onChange: (frame: number) => void;
  readonly frameFromClientX: (clientX: number) => number;
}> = ({ kind, frame, pxPerFrame, onChange, frameFromClientX }) => (
  <div
    role="slider"
    aria-label={kind === "in" ? "In point" : "Out point"}
    aria-valuenow={frame}
    tabIndex={-1}
    className="absolute top-0 z-10 flex h-full w-3 items-end"
    style={{
      left: kind === "in" ? frame * pxPerFrame : (frame + 1) * pxPerFrame - 12,
      justifyContent: kind === "in" ? "flex-start" : "flex-end",
    }}
    onPointerDown={(event) => {
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        onChange(frameFromClientX(event.clientX));
      }
    }}
    onPointerUp={(event) =>
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  >
    <div
      className="h-3 w-1.5 rounded-sm bg-amber-400"
      style={{ borderRadius: kind === "in" ? "2px 0 0 2px" : "0 2px 2px 0" }}
    />
  </div>
);
