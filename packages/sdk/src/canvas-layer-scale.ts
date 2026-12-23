import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
	DragOverrideValue,
	GetDragOverrides,
	InteractivitySchema,
	InteractivitySchemaField,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {getSelectedOutlineActiveSchema} from './active-schema';
import {startCanvasPointerDrag} from './canvas-pointer-drag';
import {getTimelineDisplayDecimalPlaces} from './decimal-places';
import type {
	EditorOptimisticValuesController,
	EditorOptimisticValuesSetOptions,
} from './editor-controller';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './keyframe-frames';
import {
	getKeyframeRanges,
	getLayerKeyframeTiming,
	withKeyframeTiming,
} from './keyframe-ranges';
import {clamp, getLinkedScale} from './linked-scale';
import type {EditorOptimisticValue} from './optimistic-value';
import type {CanvasOutline, CanvasOutlinePoint} from './outline-geometry';
import {mixPoint} from './outline-geometry';
import {getCanvasOutlineSelectionInteraction} from './outline-interaction';
import {parseEditorScale, serializeEditorScale} from './scale-value';
import type {EditorSelectionInteraction} from './selection';
import type {
	EditorSequencePropChange,
	EditorSequencePropStatusResolver,
} from './sequence-props-change';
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

/** Why a layer cannot be scaled. The application writes the text. */
export type CanvasLayerScaleReason =
	| 'not-linked-to-source'
	| 'no-scale-prop'
	| 'status-unknown'
	| 'computed'
	| 'unsupported-keyframes';

/** Where a scaled layer starts from. */
export type CanvasLayerScaleStart = SelectedOutlineScaleDragState & {
	readonly nodePathInfo: SequenceNodePathInfo;
};

/** The start of a scale. It can be sent to another document. */
export type CanvasLayerScale = {
	/**
	 * One entry per layer that scales. Two instances of one source node each
	 * get an entry.
	 */
	readonly layers: readonly CanvasLayerScaleStart[];
	/**
	 * One entry per layer that was passed, in the same order: why it cannot be
	 * scaled, or `null` if it scales.
	 */
	readonly reasons: readonly (CanvasLayerScaleReason | null)[];
};

const getSelectedOutlineScaleDragTarget = ({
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
			readonly target: SelectedOutlineScaleDragTarget;
			readonly reason: null;
	  }
	| {
			readonly target: null;
			readonly reason: CanvasLayerScaleReason;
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

/**
 * Which layers can be scaled by changing `style.scale`, and from where.
 * Call it once when a scale starts.
 */
export const getCanvasLayerScale = ({
	layers,
	frame,
	getSequencePropStatuses,
	getOptimisticValues,
	getLinked,
}: {
	readonly layers: readonly (Pick<
		EditorLayer,
		'nodePathInfo' | 'keyframeDisplayOffset' | 'keyframePlaybackRate'
	> & {
		readonly sequence: Pick<TSequence, 'controls'>;
	})[];
	/** The frame of the composition at which the layers are scaled. */
	readonly frame: number;
	/** A layer whose statuses are `null` cannot be scaled yet (`'status-unknown'`). */
	readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
	/** The optimistic values that are currently shown, or `null`. */
	readonly getOptimisticValues:
		| ((
				nodePathInfo: SequenceNodePathInfo,
		  ) => Record<string, EditorOptimisticValue>)
		| null;
	/**
	 * Whether both axes of a layer change together. `defaultValue` is whether
	 * its x and y scale are equal. `null` uses `defaultValue`.
	 */
	readonly getLinked:
		| ((options: {
				readonly nodePathInfo: SequenceNodePathInfo;
				readonly defaultValue: boolean;
		  }) => boolean)
		| null;
}): CanvasLayerScale => {
	const scaled: CanvasLayerScaleStart[] = [];
	const reasons = layers.map(
		({
			nodePathInfo,
			keyframeDisplayOffset,
			keyframePlaybackRate,
			sequence,
		}): CanvasLayerScaleReason | null => {
			const {controls} = sequence;
			if (nodePathInfo === null || controls === null) {
				return 'not-linked-to-source';
			}

			const sourcePropStatuses = getSequencePropStatuses(nodePathInfo, [
				scaleFieldKey,
			]);
			const evaluatedPropStatuses =
				sourcePropStatuses === null
					? undefined
					: Internals.evaluateSourcePropStatuses(
							sourcePropStatuses,
							controls.videoConfigValues,
						);
			const keyframeTiming = getLayerKeyframeTiming(sequence as TSequence);
			const propStatuses =
				evaluatedPropStatuses && keyframeTiming
					? Object.fromEntries(
							Object.entries(evaluatedPropStatuses).map(([key, status]) => [
								key,
								withKeyframeTiming(status, keyframeTiming),
							]),
						)
					: evaluatedPropStatuses;
			// The schema variant is chosen at the frame of the first keyframed prop.
			const firstKeyframedStatus = Object.values(propStatuses ?? {}).find(
				(status) => status.status === 'keyframed',
			);
			const localFrame =
				firstKeyframedStatus && getKeyframeRanges(firstKeyframedStatus)
					? getKeyframeLocalFrame(
							getKeyframeSourceFrame({
								displayFrame: frame,
								keyframeDisplayOffset,
								keyframePlaybackRate,
								propStatus: firstKeyframedStatus,
							}),
							firstKeyframedStatus,
						)
					: (frame - keyframeDisplayOffset) * keyframePlaybackRate;
			const optimisticValues = getOptimisticValues?.(nodePathInfo) ?? {};
			const activeSchema = getSelectedOutlineActiveSchema({
				schema: controls.schema,
				currentRuntimeValueDotNotation: controls.runtimeValues.getSnapshot(),
				dragOverrides: optimisticValues,
				propStatus: propStatuses,
				frame: localFrame,
			});
			const {target, reason} = getSelectedOutlineScaleDragTarget({
				schema: controls.schema,
				scaleFieldSchema: activeSchema[scaleFieldKey],
				scalePropStatus: propStatuses?.[scaleFieldKey],
				dragOverrides: optimisticValues,
				nodePath: nodePathInfo.sequenceSubscriptionKey,
				keyframeDisplayOffset,
				keyframePlaybackRate,
				getLinked: (defaultValue) =>
					getLinked === null
						? defaultValue
						: getLinked({nodePathInfo, defaultValue}),
			});
			if (target === null) {
				return reason;
			}

			const [start] = getSelectedOutlineScaleDragStates({
				dragTargets: [target],
				getDragOverrides: () => optimisticValues,
				timelinePosition: frame,
			});
			scaled.push({...start, nodePathInfo});
			return null;
		},
	);

	return {layers: scaled, reasons};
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

/** An edge of an outline. `points` of an outline start at the top left corner and go clockwise. */
export type CanvasOutlineEdge = 'top' | 'right' | 'bottom' | 'left';

/** An edge of an outline that scales the layer when it is dragged. */
export type CanvasLayerScaleEdge = {
	/** The axis of the scale that the edge changes. */
	readonly axis: 'x' | 'y';
	/** A CSS cursor that points along the normal. */
	readonly cursor: string;
	readonly start: CanvasOutlinePoint;
	readonly end: CanvasOutlinePoint;
	/** The distance between the middle of this edge and of the opposite edge. */
	readonly extent: number;
	/** Points away from the opposite edge, with a length of 1. */
	readonly normal: CanvasOutlinePoint;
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

/**
 * The geometry of an edge of an outline, in the coordinates of its points.
 * `null` if the outline has no area.
 */
export const getCanvasLayerScaleEdge = ({
	points,
	edge,
}: {
	readonly points: CanvasOutline['points'];
	readonly edge: CanvasOutlineEdge;
}): CanvasLayerScaleEdge | null => {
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
 * The result of dragging an edge by a distance: the changes to write into the
 * source, and the values that show them on the canvas before that.
 */
export const getCanvasLayerScaleChanges = ({
	scale,
	edge,
	deltaX,
	deltaY,
}: {
	readonly scale: CanvasLayerScale;
	readonly edge: Pick<CanvasLayerScaleEdge, 'axis' | 'extent' | 'normal'>;
	/** The distance from the press, in the coordinates of the edge. */
	readonly deltaX: number;
	readonly deltaY: number;
}): {
	readonly changes: readonly EditorSequencePropChange[];
	readonly optimisticValues: readonly EditorOptimisticValuesSetOptions[];
} => {
	const projectedDelta = dot({x: deltaX, y: deltaY}, edge.normal);
	const scaleFactor = Math.max(0.001, 1 + projectedDelta / edge.extent);
	const lastValues = getSelectedOutlineScaleDragValues({
		dragStates: scale.layers,
		axis: edge.axis,
		scaleFactor,
	});

	const optimisticValues = scale.layers.map(
		(layer): EditorOptimisticValuesSetOptions => {
			const value = lastValues.get(layer.key);
			if (value === undefined) {
				throw new Error('Expected scale drag value to be available');
			}

			return {
				nodePathInfo: layer.nodePathInfo,
				key: scaleFieldKey,
				effectIndex: null,
				value:
					layer.target.propStatus.status === 'keyframed'
						? Internals.makeKeyframedDragOverride({
								status: layer.target.propStatus,
								frame: layer.sourceFrame,
								value,
							})
						: Internals.makeStaticDragOverride(value),
			};
		},
	);
	const changes = scale.layers.flatMap((layer) =>
		getSelectedOutlineScaleDragChanges({dragStates: [layer], lastValues}).map(
			(change): EditorSequencePropChange =>
				change.type === 'keyframed'
					? {
							type: 'keyframe',
							nodePathInfo: layer.nodePathInfo,
							key: change.fieldKey,
							value: change.value,
							schema: change.schema,
							frame: change.sourceFrame,
						}
					: {
							type: 'static',
							nodePathInfo: layer.nodePathInfo,
							key: change.fieldKey,
							value: change.value,
							schema: change.schema,
							defaultValue: layer.target.fieldDefault ?? null,
						},
		),
	);

	return {changes, optimisticValues};
};

type ScaledLayers = 'pressed' | 'selected';

/**
 * Handles a pointer press on an edge of a layer on the canvas: selects the
 * layer, and scales it or the selection while the pointer is dragged.
 * Returns a function that cancels the drag, or `null` if the press cannot
 * become a drag.
 */
export const startCanvasLayerScaleDrag = ({
	event,
	captureTarget,
	edge,
	selected,
	containsSelection,
	onSelect,
	getScale,
	optimisticValues,
	onDragStart,
	onDragEnd,
}: {
	readonly event: Pick<
		PointerEvent,
		| 'button'
		| 'pointerId'
		| 'clientX'
		| 'clientY'
		| 'shiftKey'
		| 'metaKey'
		| 'ctrlKey'
		| 'preventDefault'
		| 'stopPropagation'
	>;
	readonly captureTarget: Element;
	/** In screen pixels, as the pointer moves. */
	readonly edge: CanvasLayerScaleEdge;
	/** Whether the pressed layer itself is selected. Then the selection scales. */
	readonly selected: boolean;
	/**
	 * Whether a prop, keyframe or easing of the pressed layer is selected. The
	 * press then scales only this layer and keeps the selection.
	 */
	readonly containsSelection: boolean;
	readonly onSelect: (interaction: EditorSelectionInteraction) => void;
	/**
	 * Called at most once, after `onSelect()` if the press changes the
	 * selection. No drag starts if it returns `null` or no layer scales.
	 */
	readonly getScale: (layers: ScaledLayers) => CanvasLayerScale | null;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragStart: (() => void) | null;
	/** Called once if a drag was possible, also after a click and a cancellation. */
	readonly onDragEnd: (end: {
		/**
		 * The values that differ from the source. Empty if the pointer did not move
		 * far enough or returned to the start, and if the drag was cancelled. The
		 * optimistic values are cleared then.
		 */
		readonly changes: readonly EditorSequencePropChange[];
		readonly dragged: boolean;
	}) => void;
}): (() => void) | null => {
	if (event.button !== 0) {
		return null;
	}

	event.preventDefault();
	event.stopPropagation();

	const interaction = getCanvasOutlineSelectionInteraction(event);
	if ((!selected && !containsSelection) || interaction.mode !== 'replace') {
		onSelect(interaction);
	}

	if (interaction.mode !== 'replace') {
		return null;
	}

	const scale = getScale(selected ? 'selected' : 'pressed');
	if (scale === null || scale.layers.length === 0) {
		return null;
	}

	let changes: readonly EditorSequencePropChange[] = [];
	return startCanvasPointerDrag({
		event,
		captureTarget,
		onPointerMove: null,
		onUpdate: ({deltaX, deltaY}) => {
			const result = getCanvasLayerScaleChanges({
				scale,
				edge,
				deltaX,
				deltaY,
			});
			changes = result.changes;
			for (const optimisticValue of result.optimisticValues) {
				optimisticValues.set(optimisticValue);
			}
		},
		onDragStart,
		onDragEnd: ({released, dragged}) => {
			if (!released) {
				changes = [];
			}

			if (dragged && changes.length === 0) {
				for (const {nodePathInfo} of scale.layers) {
					optimisticValues.clear(nodePathInfo);
				}
			}

			onDragEnd({changes, dragged});
		},
	}).cancel;
};
