import {EditorInternals} from '@remotion/sdk';
import React, {useCallback, useLayoutEffect, useMemo, useRef} from 'react';
import {timelineSequenceNodePathToKey} from '../helpers/timeline-node-path-key';
import {ContextMenuForTarget} from './ContextMenu';
import type {SelectedOutline} from './selected-outline-geometry';
import type {GetSelectedOutlineMove} from './selected-outline-move';
import type {orderOutlinesForRendering} from './selected-outline-order';
import type {
	GetSelectedOutlineRotation,
	GetSelectedOutlineScale,
	SelectedOutlineContextMenuOpenHandler,
	SelectedOutlineLayoutTarget,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {getEffectUvOutline} from './selected-outline-uv';
import {SelectedOutlineEditingHandles} from './SelectedOutlineEditingHandles';
import {SelectedOutlineElement} from './SelectedOutlineElement';
import {SelectedOutlinePathPoints} from './SelectedOutlinePathPoints';
import {SELECTED_OUTLINE_KEY_ATTR} from './SelectedOutlinePolygon';
import {
	SelectedOutlineSnapIndicators,
	type UpdateSelectedOutlineSnapPoints,
} from './SelectedOutlineSnapIndicators';
import {SelectedOutlineTransformOriginHandle} from './SelectedOutlineTransformOriginHandle';
import {
	SelectedOutlineUvHandleCircleLayer,
	SelectedOutlineUvHandleConnectionLayer,
} from './SelectedOutlineUvControls';
import type {
	TimelineSelection,
	TimelineSelectionInteraction,
} from './Timeline/TimelineSelection';

const {scaleCanvasOutline} = EditorInternals;

const outlineContainer: React.CSSProperties = {
	position: 'absolute',
	inset: 0,
	pointerEvents: 'none',
	overflow: 'visible',
};

const SelectedOutlineRendererUnmemoized: React.FC<{
	readonly compositionHeight: number;
	readonly compositionWidth: number;
	readonly dragging: boolean;
	readonly getLatestOutlineTargetByKey: (
		key: string,
	) => SelectedOutlineTarget | undefined;
	readonly getOutlineMove: GetSelectedOutlineMove;
	readonly getOutlineRotation: GetSelectedOutlineRotation;
	readonly getOutlineScale: GetSelectedOutlineScale;
	readonly hoveredNodePathKey: string | null;
	readonly outlineTargets: readonly SelectedOutlineLayoutTarget[];
	readonly outlinesByKey: ReadonlyMap<string, SelectedOutline>;
	readonly outlinesForRendering: ReturnType<typeof orderOutlinesForRendering>;
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly onContextMenuOpenChange: (open: boolean) => void;
	readonly onSelect: (
		item: TimelineSelection,
		interaction?: TimelineSelectionInteraction,
	) => void;
	readonly scale: number;
	readonly targetsByKey: ReadonlyMap<string, SelectedOutlineLayoutTarget>;
}> = ({
	compositionHeight,
	compositionWidth,
	dragging,
	getLatestOutlineTargetByKey,
	getOutlineMove,
	getOutlineRotation,
	getOutlineScale,
	hoveredNodePathKey,
	outlineTargets,
	outlinesByKey,
	outlinesForRendering,
	onDraggingChange,
	onContextMenuOpenChange,
	onSelect,
	scale,
	targetsByKey,
}) => {
	const overlayRef = useRef<SVGSVGElement>(null);
	const contextMenuOpenHandlersRef = useRef(
		new Map<string, SelectedOutlineContextMenuOpenHandler>(),
	);
	const registerContextMenuOpen = useCallback(
		(key: string, handler: SelectedOutlineContextMenuOpenHandler | null) => {
			if (handler === null) {
				contextMenuOpenHandlersRef.current.delete(key);
			} else {
				contextMenuOpenHandlersRef.current.set(key, handler);
			}
		},
		[],
	);
	const getContextMenuOpenByKey = useCallback(
		(key: string) => contextMenuOpenHandlersRef.current.get(key),
		[],
	);
	const getDelegatedContextMenuItems = useCallback(
		(event: MouseEvent) => {
			if (!(event.target instanceof Element)) {
				return false;
			}

			const polygon = event.target.closest<SVGPolygonElement>(
				`polygon[${SELECTED_OUTLINE_KEY_ATTR}]`,
			);
			if (polygon?.ownerSVGElement !== overlayRef.current) {
				return false;
			}

			const key = polygon.getAttribute(SELECTED_OUTLINE_KEY_ATTR);
			return key === null ? false : (getContextMenuOpenByKey(key)?.() ?? false);
		},
		[getContextMenuOpenByKey],
	);
	const {
		outlinesForEditingHandles,
		outlinesForTransformOrigin,
		outlinesForUvHandles,
	} = useMemo(() => {
		const editingHandles: SelectedOutline[] = [];
		const transformOrigin: SelectedOutline[] = [];
		const uvHandles: SelectedOutline[] = [];
		for (const outline of outlinesForRendering) {
			const target = targetsByKey.get(outline.key);
			if (
				target?.containsSelection === true ||
				(target !== undefined &&
					timelineSequenceNodePathToKey(
						target.nodePathInfo.sequenceSubscriptionKey,
					) === hoveredNodePathKey)
			) {
				editingHandles.push(outline);
			}

			if (target?.selectedForUvHandles === true) {
				uvHandles.push(getEffectUvOutline(outline));
			}

			if (
				target?.selectedForTransformOrigin === true ||
				target?.selectedForRotation === true
			) {
				transformOrigin.push(outline);
			}
		}

		return {
			outlinesForEditingHandles: editingHandles,
			outlinesForTransformOrigin: transformOrigin,
			outlinesForUvHandles: uvHandles,
		};
	}, [hoveredNodePathKey, outlinesForRendering, targetsByKey]);
	const targetsRef = useRef(outlineTargets);
	const outlinesByKeyRef = useRef(outlinesByKey);
	const scaleRef = useRef(scale);
	useLayoutEffect(() => {
		targetsRef.current = outlineTargets;
		outlinesByKeyRef.current = outlinesByKey;
		scaleRef.current = scale;
	}, [outlineTargets, outlinesByKey, scale]);
	const getAllDragOutlines = useCallback(
		() =>
			targetsRef.current.flatMap((target) => {
				if (!target.selected && !target.containsSelection) {
					return [];
				}

				const outlineMove = getOutlineMove(target.key);
				if (outlineMove === null || outlineMove.move.layers.length === 0) {
					return [];
				}

				const outline = outlinesByKeyRef.current.get(target.key);
				return outline === undefined
					? []
					: [scaleCanvasOutline(outline, scaleRef.current)];
			}),
		[getOutlineMove],
	);
	const getAllScaleDragKeys = useCallback(
		() =>
			targetsRef.current.flatMap((target) => {
				const outline = outlinesByKeyRef.current.get(target.key);
				if (outline !== undefined && outline.path !== null) {
					// Path outlines do not render scale handles.
					return [];
				}

				return target.selected &&
					getLatestOutlineTargetByKey(target.key)?.canScale
					? [target.key]
					: [];
			}),
		[getLatestOutlineTargetByKey],
	);
	const getAllRotationDragKeys = useCallback(
		() =>
			targetsRef.current.flatMap((target) => {
				const outline = outlinesByKeyRef.current.get(target.key);
				if (outline !== undefined && outline.path !== null) {
					// Path outlines do not render rotation handles.
					return [];
				}

				return target.selected &&
					getLatestOutlineTargetByKey(target.key)?.rotationDrag
					? [target.key]
					: [];
			}),
		[getLatestOutlineTargetByKey],
	);
	const updateSnapPointsRef = useRef<UpdateSelectedOutlineSnapPoints>(
		() => undefined,
	);
	const onSnapPointsChange = useCallback<UpdateSelectedOutlineSnapPoints>(
		(snapPoints) => updateSnapPointsRef.current(snapPoints),
		[],
	);

	return (
		<svg
			ref={overlayRef}
			style={outlineContainer}
			width="100%"
			height="100%"
			aria-hidden="true"
		>
			<ContextMenuForTarget
				triggerRef={overlayRef}
				getItems={getDelegatedContextMenuItems}
				onOpenChange={onContextMenuOpenChange}
			/>
			<SelectedOutlineSnapIndicators
				compositionHeight={compositionHeight}
				compositionWidth={compositionWidth}
				scale={scale}
				updateSnapPointsRef={updateSnapPointsRef}
			/>
			{outlinesForRendering.map((outline) => (
				<SelectedOutlineElement
					key={outline.key}
					compositionHeight={compositionHeight}
					compositionWidth={compositionWidth}
					dragging={dragging}
					getAllDragOutlines={getAllDragOutlines}
					getLatestTargetByKey={getLatestOutlineTargetByKey}
					getOutlineMove={getOutlineMove}
					getOutlineRotation={getOutlineRotation}
					outline={scaleCanvasOutline(outline, scale)}
					onDraggingChange={onDraggingChange}
					onSnapPointsChange={onSnapPointsChange}
					onSelect={onSelect}
					registerContextMenuOpen={registerContextMenuOpen}
					scale={scale}
					layoutTarget={targetsByKey.get(outline.key)}
				/>
			))}
			{outlinesForRendering.map((outline) => {
				const target = targetsByKey.get(outline.key);
				const pathDrag = target?.containsSelection
					? (getLatestOutlineTargetByKey(outline.key)?.pathDrag ?? null)
					: null;
				return outline.path !== null && pathDrag !== null ? (
					<SelectedOutlinePathPoints
						key={`${outline.key}-path-points`}
						outline={scaleCanvasOutline(outline, scale)}
						pathDrag={pathDrag}
						onDraggingChange={onDraggingChange}
					/>
				) : null;
			})}
			{/* Render editing handles after all outline polygons so selected controls stay visible and hit-testable over unrelated sequences. */}
			{outlinesForEditingHandles.map((outline) => (
				<SelectedOutlineEditingHandles
					key={`${outline.key}-editing-handles`}
					dragging={dragging}
					getAllRotationDragKeys={getAllRotationDragKeys}
					getAllScaleDragKeys={getAllScaleDragKeys}
					getContextMenuOpenByKey={getContextMenuOpenByKey}
					getOutlineRotation={getOutlineRotation}
					getOutlineScale={getOutlineScale}
					getLatestTargetByKey={getLatestOutlineTargetByKey}
					layoutTarget={targetsByKey.get(outline.key)}
					onContextMenuOpenChange={onContextMenuOpenChange}
					onDraggingChange={onDraggingChange}
					onSelect={onSelect}
					outline={scaleCanvasOutline(outline, scale)}
				/>
			))}
			{/* Keep UV controls above every transparent outline polygon so SVG hit-testing reaches the handles first. */}
			{outlinesForUvHandles.map((outline) => (
				<SelectedOutlineUvHandleConnectionLayer
					key={`${outline.key}-uv-connection-lines`}
					outline={scaleCanvasOutline(outline, scale)}
					layoutTarget={targetsByKey.get(outline.key)}
				/>
			))}
			{outlinesForUvHandles.map((outline) => (
				<SelectedOutlineUvHandleCircleLayer
					key={`${outline.key}-uv-handles`}
					onDraggingChange={onDraggingChange}
					onSelect={onSelect}
					outline={scaleCanvasOutline(outline, scale)}
					layoutTarget={targetsByKey.get(outline.key)}
				/>
			))}
			{/* Keep transform-origin handles above the canvas rotation surface so the knob stays visible in rotation mode and hit-testable while editing the origin. */}
			{outlinesForTransformOrigin.map((outline) => (
				<SelectedOutlineTransformOriginHandle
					key={`${outline.key}-transform-origin`}
					outline={scaleCanvasOutline(outline, scale)}
					onDraggingChange={onDraggingChange}
					getLatestTargetByKey={getLatestOutlineTargetByKey}
					layoutTarget={targetsByKey.get(outline.key)}
				/>
			))}
		</svg>
	);
};

export const SelectedOutlineRenderer = React.memo(
	SelectedOutlineRendererUnmemoized,
);
