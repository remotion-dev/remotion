import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
	DragOverrideValue,
	GetDragOverrides,
	InteractivitySchema,
	InteractivitySchemaField,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {getTimelineDisplayDecimalPlaces} from './decimal-places';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './keyframe-frames';
import {clamp, getLinkedScale} from './linked-scale';
import type {CanvasOutline, CanvasOutlinePoint} from './outline-geometry';
import {mixPoint} from './outline-geometry';
import {isCanvasOutlineDragPastThreshold} from './outline-translate-drag';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from './pointer-session';
import {parseEditorScale, serializeEditorScale} from './scale-value';
import {roundToDecimalPlaces} from './translate-value';

const scaleFieldKey = 'style.scale';

export type ScaleFieldSchema = Extract<
	InteractivitySchemaField,
	{type: 'scale'}
>;

export type SelectedOutlineScaleDragTarget = {
	readonly propStatus:
		| CanUpdateSequencePropStatusStatic
		| CanUpdateSequencePropStatusKeyframed;
	readonly clientId: string;
	readonly fieldDefault: number | string | undefined;
	readonly fieldSchema: ScaleFieldSchema;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	readonly linked: boolean;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly schema: InteractivitySchema;
};

export type SelectedOutlineScaleDragState = {
	readonly defaultValue: string | null;
	readonly key: string;
	readonly sourceFrame: number;
	readonly startX: number;
	readonly startY: number;
	readonly startZ: number;
	readonly target: SelectedOutlineScaleDragTarget;
};

export type SelectedOutlineScaleStaticDragChange = {
	readonly type: 'static';
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	value: unknown;
	defaultValue: string | null;
	schema: InteractivitySchema;
};

export type SelectedOutlineScaleKeyframedDragChange = {
	readonly type: 'keyframed';
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	sourceFrame: number;
	value: unknown;
	schema: InteractivitySchema;
};

export type SelectedOutlineScaleDragChange =
	| SelectedOutlineScaleStaticDragChange
	| SelectedOutlineScaleKeyframedDragChange;

/** Why the scale of a layer cannot be dragged. The application writes the text. */
export type SelectedOutlineScaleDragReason =
	| 'not-linked-to-source'
	| 'no-scale-prop'
	| 'status-unknown'
	| 'computed'
	| 'unsupported-keyframes';

export const getSelectedOutlineScaleDragTarget = ({
	schema,
	scaleFieldSchema,
	scalePropStatus,
	dragOverrides,
	nodePath,
	keyframeDisplayOffset,
	keyframePlaybackRate,
	getLinked,
}: {
	/** The schema of the layer, `null` if the layer has no controls. */
	readonly schema: InteractivitySchema | null;
	readonly scaleFieldSchema: InteractivitySchemaField | undefined;
	readonly scalePropStatus: CanUpdateSequencePropStatus | undefined;
	readonly dragOverrides: Record<string, DragOverrideValue>;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	readonly getLinked: (defaultValue: boolean) => boolean;
}):
	| {
			readonly target: Omit<SelectedOutlineScaleDragTarget, 'clientId'>;
			readonly reason: null;
	  }
	| {
			readonly target: null;
			readonly reason: SelectedOutlineScaleDragReason;
	  } => {
	if (schema === null) {
		return {target: null, reason: 'not-linked-to-source'};
	}

	if (scaleFieldSchema?.type !== 'scale') {
		return {target: null, reason: 'no-scale-prop'};
	}

	if (scalePropStatus === undefined) {
		return {target: null, reason: 'status-unknown'};
	}

	if (scalePropStatus.status === 'computed') {
		return {target: null, reason: 'computed'};
	}

	if (
		scalePropStatus.status === 'keyframed' &&
		scalePropStatus.interpolationFunction !== 'interpolate'
	) {
		return {target: null, reason: 'unsupported-keyframes'};
	}

	return {
		target: {
			propStatus: scalePropStatus,
			fieldDefault: scaleFieldSchema.default,
			fieldSchema: scaleFieldSchema,
			keyframePlaybackRate,
			keyframeDisplayOffset: getKeyframeDisplayOffset({
				propStatus: scalePropStatus,
				keyframeDisplayOffset,
				keyframePlaybackRate,
			}),
			linked: getLinked(
				(() => {
					const dragOverrideValue = dragOverrides[scaleFieldKey];
					const effectiveValue = Internals.getEffectiveVisualModeValue({
						propStatus: scalePropStatus,
						dragOverrideValue,
						defaultValue: scaleFieldSchema.default,
						shouldResortToDefaultValueIfUndefined: true,
					});
					const [x, y] = parseEditorScale(effectiveValue);
					return x === y;
				})(),
			),
			nodePath,
			schema,
		},
		reason: null,
	};
};

export const midpoint = (
	from: CanvasOutlinePoint,
	to: CanvasOutlinePoint,
): CanvasOutlinePoint => {
	return mixPoint(from, to, 0.5);
};

export const dot = (
	left: CanvasOutlinePoint,
	right: CanvasOutlinePoint,
): number => {
	return left.x * right.x + left.y * right.y;
};

export const vectorLength = (vector: CanvasOutlinePoint): number => {
	return Math.hypot(vector.x, vector.y);
};

export const vectorBetween = (
	from: CanvasOutlinePoint,
	to: CanvasOutlinePoint,
): CanvasOutlinePoint => {
	return {x: to.x - from.x, y: to.y - from.y};
};

export type SelectedOutlineScaleEdge = 'top' | 'right' | 'bottom' | 'left';

export type SelectedOutlineScaleEdgeInfo = {
	readonly axis: 'x' | 'y';
	readonly cursor: string;
	readonly end: CanvasOutlinePoint;
	readonly extent: number;
	readonly normal: CanvasOutlinePoint;
	readonly start: CanvasOutlinePoint;
};

const getScaleCursor = (normal: CanvasOutlinePoint): string => {
	const degrees = Math.atan2(normal.y, normal.x) * (180 / Math.PI);
	const normalizedDegrees = ((degrees % 180) + 180) % 180;
	const snappedDegrees = Math.round(normalizedDegrees / 45) * 45;

	if (snappedDegrees === 0 || snappedDegrees === 180) {
		return 'ew-resize';
	}

	if (snappedDegrees === 45) {
		return 'nwse-resize';
	}

	if (snappedDegrees === 90) {
		return 'ns-resize';
	}

	return 'nesw-resize';
};

export const getSelectedOutlineScaleEdgeInfo = (
	points: CanvasOutline['points'],
	edge: SelectedOutlineScaleEdge,
): SelectedOutlineScaleEdgeInfo | null => {
	const [tl, tr, br, bl] = points;
	const edgePoints = {
		top: {start: tl, end: tr, oppositeStart: bl, oppositeEnd: br},
		right: {start: tr, end: br, oppositeStart: tl, oppositeEnd: bl},
		bottom: {start: bl, end: br, oppositeStart: tl, oppositeEnd: tr},
		left: {start: tl, end: bl, oppositeStart: tr, oppositeEnd: br},
	}[edge];
	const edgeMidpoint = midpoint(edgePoints.start, edgePoints.end);
	const oppositeMidpoint = midpoint(
		edgePoints.oppositeStart,
		edgePoints.oppositeEnd,
	);
	const outward = vectorBetween(oppositeMidpoint, edgeMidpoint);
	const length = vectorLength(outward);

	if (length < 0.001) {
		return null;
	}

	return {
		axis: edge === 'left' || edge === 'right' ? 'x' : 'y',
		cursor: getScaleCursor(outward),
		end: edgePoints.end,
		extent: length,
		normal: {x: outward.x / length, y: outward.y / length},
		start: edgePoints.start,
	};
};

export const getSelectedOutlineScaleDragStates = ({
	dragTargets,
	getDragOverrides,
	timelinePosition,
}: {
	readonly dragTargets: readonly SelectedOutlineScaleDragTarget[];
	readonly getDragOverrides: GetDragOverrides;
	readonly timelinePosition: number;
}): SelectedOutlineScaleDragState[] => {
	return dragTargets.map((target) => {
		const dragOverrideValue = (getDragOverrides(target.nodePath) ?? {})[
			scaleFieldKey
		];
		const sourceFrame = getKeyframeSourceFrame({
			displayFrame: timelinePosition,
			keyframeDisplayOffset: target.keyframeDisplayOffset,
			keyframePlaybackRate: target.keyframePlaybackRate,
			propStatus: target.propStatus,
		});
		const effectiveValue = Internals.getEffectiveVisualModeValue({
			propStatus: target.propStatus,
			dragOverrideValue,
			defaultValue: target.fieldDefault,
			frame: getKeyframeLocalFrame(sourceFrame, target.propStatus),
			shouldResortToDefaultValueIfUndefined: true,
		});
		const [startX, startY, startZ] = parseEditorScale(effectiveValue);

		return {
			defaultValue:
				target.fieldDefault !== undefined
					? JSON.stringify(target.fieldDefault)
					: null,
			key: Internals.makeSequencePropsSubscriptionKey(target.nodePath),
			sourceFrame,
			startX,
			startY,
			startZ,
			target,
		};
	});
};

export const getSelectedOutlineScaleDragValues = ({
	axis,
	dragStates,
	scaleFactor,
}: {
	readonly axis: 'x' | 'y';
	readonly dragStates: readonly SelectedOutlineScaleDragState[];
	readonly scaleFactor: number;
}): Map<string, number | string> => {
	return new Map(
		dragStates.map((dragState) => {
			const min = dragState.target.fieldSchema.min ?? -Infinity;
			const max = dragState.target.fieldSchema.max ?? Infinity;
			const decimalPlaces = getTimelineDisplayDecimalPlaces({
				defaultDecimalPlaces: 3,
				step: dragState.target.fieldSchema.step,
			});
			const baseX = dragState.startX;
			const baseY = dragState.startY;
			const newValue = (axis === 'x' ? baseX : baseY) * scaleFactor;
			const [rawX, rawY] = dragState.target.linked
				? getLinkedScale({
						axis,
						newValue,
						baseX,
						baseY,
						min,
						max,
					})
				: axis === 'x'
					? [clamp(newValue, min, max), baseY]
					: [baseX, clamp(newValue, min, max)];
			const x = roundToDecimalPlaces(rawX, decimalPlaces);
			const y = roundToDecimalPlaces(rawY, decimalPlaces);

			return [dragState.key, serializeEditorScale([x, y, dragState.startZ])];
		}),
	);
};

export const getSelectedOutlineScaleDragChanges = ({
	dragStates,
	lastValues,
}: {
	readonly dragStates: readonly SelectedOutlineScaleDragState[];
	readonly lastValues: ReadonlyMap<string, number | string>;
}): SelectedOutlineScaleDragChange[] => {
	const changes: SelectedOutlineScaleDragChange[] = [];

	for (const dragState of dragStates) {
		const value = lastValues.get(dragState.key);
		if (value === undefined) {
			continue;
		}

		if (dragState.target.propStatus.status === 'keyframed') {
			const startValue = serializeEditorScale([
				dragState.startX,
				dragState.startY,
				dragState.startZ,
			]);
			if (value === startValue) {
				continue;
			}

			changes.push({
				type: 'keyframed',
				fileName: dragState.target.nodePath.absolutePath,
				nodePath: dragState.target.nodePath,
				fieldKey: scaleFieldKey,
				sourceFrame: dragState.sourceFrame,
				value,
				schema: dragState.target.schema,
			});
			continue;
		}

		const stringifiedValue = JSON.stringify(value);
		const shouldSave =
			stringifiedValue !==
				JSON.stringify(dragState.target.propStatus.codeValue) &&
			!(
				dragState.defaultValue === stringifiedValue &&
				dragState.target.propStatus.codeValue === undefined
			);

		if (!shouldSave) {
			continue;
		}

		changes.push({
			type: 'static',
			fileName: dragState.target.nodePath.absolutePath,
			nodePath: dragState.target.nodePath,
			fieldKey: scaleFieldKey,
			value,
			defaultValue: dragState.defaultValue,
			schema: dragState.target.schema,
		});
	}

	return changes;
};

/**
 * Scales the given layers while the pointer drags the edge of an outline.
 * Returns a function that cancels the drag.
 */
export const startSelectedOutlineScaleEdgeDrag = ({
	event,
	captureTarget,
	edgeInfo,
	dragTargets,
	getDragOverrides,
	timelinePosition,
	setDragOverrides,
	onDragStart,
	onDragEnd,
}: {
	readonly event: Pick<
		PointerEvent,
		'button' | 'pointerId' | 'clientX' | 'clientY'
	>;
	readonly captureTarget: Element;
	readonly edgeInfo: SelectedOutlineScaleEdgeInfo;
	readonly dragTargets: readonly SelectedOutlineScaleDragTarget[];
	readonly getDragOverrides: GetDragOverrides;
	readonly timelinePosition: number;
	readonly setDragOverrides: (
		nodePath: SequencePropsSubscriptionKey,
		fieldKey: string,
		value: DragOverrideValue,
	) => void;
	readonly onDragStart: () => void;
	readonly onDragEnd: (end: {
		readonly commit: boolean;
		readonly dragStarted: boolean;
		readonly changes: readonly SelectedOutlineScaleDragChange[];
	}) => void;
}): (() => void) => {
	const startPointer = {x: event.clientX, y: event.clientY};
	const dragStates = getSelectedOutlineScaleDragStates({
		dragTargets,
		getDragOverrides,
		timelinePosition,
	});
	let lastValues = new Map<string, number | string>();
	let dragStarted = false;

	const onPointerMove = (moveEvent: PointerEvent) => {
		moveEvent.preventDefault();

		const delta = {
			x: moveEvent.clientX - startPointer.x,
			y: moveEvent.clientY - startPointer.y,
		};
		if (!dragStarted) {
			if (
				!isCanvasOutlineDragPastThreshold({
					deltaX: delta.x,
					deltaY: delta.y,
				})
			) {
				return;
			}

			dragStarted = true;
			onDragStart();
		}

		const projectedDelta = dot(delta, edgeInfo.normal);
		const scaleFactor = Math.max(0.001, 1 + projectedDelta / edgeInfo.extent);

		lastValues = getSelectedOutlineScaleDragValues({
			dragStates,
			axis: edgeInfo.axis,
			scaleFactor,
		});

		for (const dragState of dragStates) {
			const value = lastValues.get(dragState.key);
			if (value === undefined) {
				throw new Error('Expected scale drag value to be available');
			}

			if (dragState.target.propStatus.status === 'keyframed') {
				setDragOverrides(
					dragState.target.nodePath,
					scaleFieldKey,
					Internals.makeKeyframedDragOverride({
						status: dragState.target.propStatus,
						frame: dragState.sourceFrame,
						value,
					}),
				);
			} else {
				setDragOverrides(
					dragState.target.nodePath,
					scaleFieldKey,
					Internals.makeStaticDragOverride(value),
				);
			}
		}
	};

	const finishDrag = (commit: boolean) => {
		const changes = getSelectedOutlineScaleDragChanges({
			dragStates,
			lastValues,
		});
		onDragEnd({commit, dragStarted, changes});
	};

	return startCapturedPointerSession({
		event,
		captureTarget,
		onMove: onPointerMove,
		onEnd: (reason, endEvent) => {
			finishDrag(isPointerSessionRelease(reason, endEvent));
		},
	});
};
