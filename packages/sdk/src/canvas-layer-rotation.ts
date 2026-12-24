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
import type {
	CanvasLayerInput,
	CanvasLayerOptimisticValuesResolver,
} from './canvas-layer-props';
import {getCanvasLayerProps} from './canvas-layer-props';
import type {SelectedOutlineScaleDragChange} from './canvas-layer-scale';
import {startCanvasPointerDrag} from './canvas-pointer-drag';
import {getTimelineDisplayDecimalPlaces} from './decimal-places';
import type {EditorOptimisticValuesController} from './editor-controller';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './keyframe-frames';
import type {CanvasOutline, CanvasOutlinePoint} from './outline-geometry';
import {getCanvasOutlinePoint} from './outline-geometry';
import {getCanvasOutlineSelectionInteraction} from './outline-interaction';
import {
	parseCssRotationToDegrees,
	parseCssRotationToEuler,
	serializeEditorRotation,
	serializeRotationFromEuler,
} from './rotation-value';
import type {EditorSelectionInteraction} from './selection';
import {getEditorNodePathInfoKey} from './selection';
import type {
	EditorSequencePropChange,
	EditorSequencePropStatusResolver,
} from './sequence-props-change';
import {propStatusHas3DTransformValue} from './transform-3d-mode';
import {
	parsedTransformOriginToUv,
	parseTransformOrigin,
} from './transform-origin-value';

const rotateFieldKey = 'style.rotate';
const transformOriginFieldKey = 'style.transformOrigin';

export type RotationFieldSchema = Extract<
	InteractivitySchemaField,
	{type: 'rotation-css'}
>;

export type SelectedOutlineRotationDragTarget = {
	readonly propStatus:
		| CanUpdateSequencePropStatusStatic
		| CanUpdateSequencePropStatusKeyframed;
	readonly fieldDefault: string | undefined;
	readonly fieldSchema: RotationFieldSchema;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly schema: InteractivitySchema;
	readonly transform3DMode: boolean;
	readonly transformOriginValue: string;
};

export type SelectedOutlineRotationDragState = {
	readonly defaultValue: string | null;
	readonly key: string;
	readonly sourceFrame: number;
	readonly startDegrees: number;
	readonly startRotation: readonly [number, number, number];
	readonly startValue: string;
	readonly target: SelectedOutlineRotationDragTarget;
};

export type SelectedOutlineRotationDragChange = SelectedOutlineScaleDragChange;

/** Why a layer cannot be rotated. The application writes the text. */
export type CanvasLayerRotationReason =
	| 'not-linked-to-source'
	| 'no-rotate-prop'
	| 'status-unknown'
	| 'computed'
	| 'unsupported-keyframes';

/** Where a rotated layer starts from. */
export type CanvasLayerRotationStart = SelectedOutlineRotationDragState & {
	readonly nodePathInfo: SequenceNodePathInfo;
	/** The `transform-origin` that the layer rotates around. */
	readonly transformOrigin: string;
	/** Whether the layer rotates around its z axis in 3D. */
	readonly transform3DMode: boolean;
};

/** The start of a rotation. Use it in the document that computed it. */
export type CanvasLayerRotation = {
	/**
	 * One entry per layer that rotates. Two instances of one source node each
	 * get an entry.
	 */
	readonly layers: readonly CanvasLayerRotationStart[];
	/**
	 * One entry per layer that was passed, in the same order. It is why the
	 * layer cannot be rotated, or `null` if it rotates.
	 */
	readonly reasons: readonly (CanvasLayerRotationReason | null)[];
};

export const getTransformOriginValueForRotation = ({
	transformOriginFieldSchema,
	transformOriginPropStatus,
	dragOverrideValue,
	frame,
}: {
	readonly transformOriginFieldSchema: InteractivitySchemaField | undefined;
	readonly transformOriginPropStatus: CanUpdateSequencePropStatus | undefined;
	readonly dragOverrideValue: DragOverrideValue | undefined;
	readonly frame: number;
}): string => {
	return transformOriginFieldSchema?.type === 'transform-origin' &&
		(transformOriginPropStatus?.status === 'static' ||
			transformOriginPropStatus?.status === 'keyframed')
		? String(
				Internals.getEffectiveVisualModeValue({
					propStatus: transformOriginPropStatus ?? null,
					dragOverrideValue,
					defaultValue: transformOriginFieldSchema.default,
					frame,
					shouldResortToDefaultValueIfUndefined: true,
				}) ?? transformOriginFieldSchema.default,
			)
		: '50% 50%';
};

const getSelectedOutlineRotationDragTarget = ({
	schema,
	rotationFieldSchema,
	propStatuses,
	runtimeValues,
	nodePath,
	keyframeDisplayOffset,
	keyframePlaybackRate,
	transform3DModeEnabled,
	transformOriginValue,
}: {
	readonly schema: InteractivitySchema | null;
	readonly rotationFieldSchema: InteractivitySchemaField | undefined;
	readonly propStatuses:
		| Record<string, CanUpdateSequencePropStatus>
		| undefined;
	readonly runtimeValues: Record<string, unknown>;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	/** Whether the application switched the layer to 3D rotation by hand. */
	readonly transform3DModeEnabled: boolean;
	readonly transformOriginValue: string;
}):
	| {
			readonly target: SelectedOutlineRotationDragTarget;
			readonly reason: null;
	  }
	| {
			readonly target: null;
			readonly reason: CanvasLayerRotationReason;
	  } => {
	const rotationPropStatus = propStatuses?.[rotateFieldKey];
	if (schema === null) {
		return {target: null, reason: 'not-linked-to-source'};
	}

	if (rotationFieldSchema?.type !== 'rotation-css') {
		return {target: null, reason: 'no-rotate-prop'};
	}

	if (rotationPropStatus === undefined) {
		return {target: null, reason: 'status-unknown'};
	}

	if (rotationPropStatus.status === 'computed') {
		return {target: null, reason: 'computed'};
	}

	if (
		rotationPropStatus.status === 'keyframed' &&
		rotationPropStatus.interpolationFunction !== 'interpolate'
	) {
		return {target: null, reason: 'unsupported-keyframes'};
	}

	const transform3DMode =
		transform3DModeEnabled ||
		[
			'style.translate',
			'style.scale',
			'style.rotate',
			'style.transformOrigin',
		].some((fieldKey) =>
			propStatusHas3DTransformValue({
				fieldKey,
				propStatus: propStatuses?.[fieldKey],
				runtimeValue: runtimeValues[fieldKey],
			}),
		);

	return {
		target: {
			propStatus: rotationPropStatus,
			fieldDefault: rotationFieldSchema.default,
			fieldSchema: rotationFieldSchema,
			keyframePlaybackRate,
			keyframeDisplayOffset: getKeyframeDisplayOffset({
				propStatus: rotationPropStatus,
				keyframeDisplayOffset,
				keyframePlaybackRate,
			}),
			nodePath,
			schema,
			transform3DMode,
			transformOriginValue,
		},
		reason: null,
	};
};

export const getOutlineCenter = (
	points: CanvasOutline['points'],
): CanvasOutlinePoint => {
	const [tl, tr, br, bl] = points;
	return {
		x: (tl.x + tr.x + br.x + bl.x) / 4,
		y: (tl.y + tr.y + br.y + bl.y) / 4,
	};
};

export const getAngleDegrees = (
	from: CanvasOutlinePoint,
	to: CanvasOutlinePoint,
): number => {
	return Math.atan2(to.y - from.y, to.x - from.x) * (180 / Math.PI);
};

export const getSelectedOutlineRotationDeltaDegrees = ({
	from,
	to,
}: {
	readonly from: number;
	readonly to: number;
}) => {
	return ((((to - from) % 360) + 540) % 360) - 180;
};

/**
 * The point of an outline that a layer rotates around, in the coordinates of
 * its points.
 */
export const getCanvasLayerRotationPivot = ({
	points,
	dimensions,
	transformOrigin,
}: {
	/** The outline without its crop. */
	readonly points: CanvasOutline['points'];
	readonly dimensions: CanvasOutline['dimensions'];
	/** From a layer of `getCanvasLayerRotation()`. */
	readonly transformOrigin: string;
}): CanvasOutlinePoint => {
	if (dimensions === null) {
		return getOutlineCenter(points);
	}

	const parsed = parseTransformOrigin(transformOrigin);
	if (parsed === null) {
		return getOutlineCenter(points);
	}

	const uv = parsedTransformOriginToUv({
		parsed,
		width: dimensions.width,
		height: dimensions.height,
	});
	if (uv === null) {
		return getOutlineCenter(points);
	}

	return getCanvasOutlinePoint(points, uv);
};

export const getSelectedOutlineRotationDragStates = ({
	dragTargets,
	getDragOverrides,
	timelinePosition,
}: {
	readonly dragTargets: readonly SelectedOutlineRotationDragTarget[];
	readonly getDragOverrides: GetDragOverrides;
	readonly timelinePosition: number;
}): SelectedOutlineRotationDragState[] => {
	return dragTargets.map((target) => {
		const dragOverrideValue = (getDragOverrides(target.nodePath) ?? {})[
			rotateFieldKey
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
		const startValue = String(effectiveValue ?? '0deg');

		return {
			defaultValue:
				target.fieldDefault !== undefined
					? JSON.stringify(target.fieldDefault)
					: null,
			key: Internals.makeSequencePropsSubscriptionKey(target.nodePath),
			sourceFrame,
			startDegrees: parseCssRotationToDegrees(startValue),
			startRotation: parseCssRotationToEuler(startValue),
			startValue,
			target,
		};
	});
};

const transform3DFieldKeys = [
	'style.translate',
	'style.scale',
	rotateFieldKey,
	transformOriginFieldKey,
];

/**
 * Which layers can be rotated by changing `style.rotate`, and from where.
 * Call it once when a rotation starts.
 */
export const getCanvasLayerRotation = ({
	layers,
	frame,
	getSequencePropStatuses,
	getOptimisticValues,
	getTransform3DMode,
}: {
	readonly layers: readonly CanvasLayerInput[];
	/** The frame of the composition at which the layers are rotated. */
	readonly frame: number;
	/** A layer whose statuses are `null` cannot be rotated yet (`'status-unknown'`). */
	readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
	/** The optimistic values that are currently shown, or `null`. */
	readonly getOptimisticValues: CanvasLayerOptimisticValuesResolver;
	/**
	 * Whether the application switched a layer to 3D rotation. Layers whose
	 * transform has a 3D value rotate in 3D anyway. `null` for none.
	 */
	readonly getTransform3DMode:
		| ((options: {readonly nodePathInfo: SequenceNodePathInfo}) => boolean)
		| null;
}): CanvasLayerRotation => {
	const rotated: CanvasLayerRotationStart[] = [];
	const reasons = layers.map((layer): CanvasLayerRotationReason | null => {
		const props = getCanvasLayerProps({
			layer,
			frame,
			keys: transform3DFieldKeys,
			getSequencePropStatuses,
			getOptimisticValues,
		});
		if (props === null) {
			return 'not-linked-to-source';
		}

		const {nodePathInfo, propStatuses, optimisticValues, activeSchema} = props;
		const {target, reason} = getSelectedOutlineRotationDragTarget({
			schema: props.controls.schema,
			rotationFieldSchema: activeSchema[rotateFieldKey],
			propStatuses,
			runtimeValues: props.runtimeValues,
			nodePath: nodePathInfo.sequenceSubscriptionKey,
			keyframeDisplayOffset: layer.keyframeDisplayOffset,
			keyframePlaybackRate: layer.keyframePlaybackRate,
			transform3DModeEnabled: getTransform3DMode?.({nodePathInfo}) ?? false,
			transformOriginValue: getTransformOriginValueForRotation({
				transformOriginFieldSchema: activeSchema[transformOriginFieldKey],
				transformOriginPropStatus: propStatuses?.[transformOriginFieldKey],
				dragOverrideValue: optimisticValues[transformOriginFieldKey],
				frame: props.localFrame,
			}),
		});
		if (target === null) {
			return reason;
		}

		const [start] = getSelectedOutlineRotationDragStates({
			dragTargets: [target],
			getDragOverrides: () => optimisticValues,
			timelinePosition: frame,
		});
		rotated.push({
			...start,
			nodePathInfo,
			transformOrigin: target.transformOriginValue,
			transform3DMode: target.transform3DMode,
		});
		return null;
	});

	return {layers: rotated, reasons};
};

export const getSelectedOutline3DRotationDragValues = ({
	dragStates,
	rotationXDeltaDegrees,
	rotationYDeltaDegrees,
}: {
	readonly dragStates: readonly SelectedOutlineRotationDragState[];
	readonly rotationXDeltaDegrees: number;
	readonly rotationYDeltaDegrees: number;
}): Map<string, string> => {
	return new Map(
		dragStates.map((dragState) => {
			const decimalPlaces = Math.max(
				6,
				getTimelineDisplayDecimalPlaces({
					defaultDecimalPlaces: 1,
					step: dragState.target.fieldSchema.step,
				}),
			);
			const {startRotation} = dragState;

			return [
				dragState.key,
				serializeRotationFromEuler({
					rotation: [
						startRotation[0] + rotationXDeltaDegrees,
						startRotation[1] + rotationYDeltaDegrees,
						startRotation[2],
					],
					decimalPlaces,
				}),
			];
		}),
	);
};

export const getSelectedOutlineRotationDragValues = ({
	dragStates,
	rotationDeltaDegrees,
}: {
	readonly dragStates: readonly SelectedOutlineRotationDragState[];
	readonly rotationDeltaDegrees: number;
}): Map<string, string> => {
	return new Map(
		dragStates.map((dragState) => {
			const decimalPlaces = getTimelineDisplayDecimalPlaces({
				defaultDecimalPlaces: 1,
				step: dragState.target.fieldSchema.step,
			});
			const {startRotation} = dragState;
			if (dragState.target.transform3DMode) {
				return [
					dragState.key,
					serializeRotationFromEuler({
						rotation: [
							startRotation[0],
							startRotation[1],
							startRotation[2] + rotationDeltaDegrees,
						],
						decimalPlaces: Math.max(6, decimalPlaces),
					}),
				];
			}

			return [
				dragState.key,
				serializeEditorRotation({
					degrees: dragState.startDegrees + rotationDeltaDegrees,
					decimalPlaces,
				}),
			];
		}),
	);
};

export const selectedOutlineRotationSnapStepDegrees = 15;

export const snapSelectedOutlineRotationDeltaDegrees = ({
	dragStates,
	rotationDeltaDegrees,
}: {
	readonly dragStates: readonly SelectedOutlineRotationDragState[];
	readonly rotationDeltaDegrees: number;
}) => {
	const anchor = dragStates[0];
	if (anchor === undefined) {
		return rotationDeltaDegrees;
	}

	const startDegrees = anchor.startRotation[2];
	return (
		Math.round(
			(startDegrees + rotationDeltaDegrees) /
				selectedOutlineRotationSnapStepDegrees,
		) *
			selectedOutlineRotationSnapStepDegrees -
		startDegrees
	);
};

export const getSelectedOutlineRotationDragChanges = ({
	dragStates,
	lastValues,
}: {
	readonly dragStates: readonly SelectedOutlineRotationDragState[];
	readonly lastValues: ReadonlyMap<string, string>;
}): SelectedOutlineRotationDragChange[] => {
	const changes: SelectedOutlineRotationDragChange[] = [];

	for (const dragState of dragStates) {
		const value = lastValues.get(dragState.key);
		if (value === undefined) {
			continue;
		}

		if (dragState.target.propStatus.status === 'keyframed') {
			const {startValue} = dragState;
			if (value === startValue) {
				continue;
			}

			changes.push({
				type: 'keyframed',
				fileName: dragState.target.nodePath.absolutePath,
				nodePath: dragState.target.nodePath,
				fieldKey: rotateFieldKey,
				sourceFrame: dragState.sourceFrame,
				value,
				schema: dragState.target.schema,
			});
			continue;
		}

		const stringifiedValue = JSON.stringify(value);
		const shouldSave =
			value !== dragState.target.propStatus.codeValue &&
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
			fieldKey: rotateFieldKey,
			value,
			defaultValue: dragState.defaultValue,
			schema: dragState.target.schema,
		});
	}

	return changes;
};

const setCanvasLayerRotationOptimisticValues = ({
	rotation,
	lastValues,
	optimisticValues,
}: {
	readonly rotation: CanvasLayerRotation;
	readonly lastValues: ReadonlyMap<string, string>;
	readonly optimisticValues: EditorOptimisticValuesController;
}) => {
	for (const layer of rotation.layers) {
		const value = lastValues.get(layer.key);
		if (value === undefined) {
			throw new Error('Expected rotation drag value to be available');
		}

		optimisticValues.set({
			nodePathInfo: layer.nodePathInfo,
			key: rotateFieldKey,
			effectIndex: null,
			value:
				layer.target.propStatus.status === 'keyframed'
					? Internals.makeKeyframedDragOverride({
							status: layer.target.propStatus,
							frame: layer.sourceFrame,
							value,
						})
					: Internals.makeStaticDragOverride(value),
		});
	}
};

export type CanvasLayerRotationDragEnd = (end: {
	/**
	 * The values that differ from the source. Empty if the pointer did not move
	 * far enough or returned to the start, or if the drag was cancelled. The
	 * SDK clears the optimistic values of every rotated layer that has no change.
	 */
	readonly changes: readonly EditorSequencePropChange[];
	readonly dragged: boolean;
}) => void;

const endCanvasLayerRotationDrag = ({
	rotation,
	lastValues,
	released,
	dragged,
	optimisticValues,
	onDragEnd,
}: {
	readonly rotation: CanvasLayerRotation;
	readonly lastValues: ReadonlyMap<string, string>;
	readonly released: boolean;
	readonly dragged: boolean;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragEnd: CanvasLayerRotationDragEnd;
}) => {
	const changes = released
		? rotation.layers.flatMap((layer) =>
				getSelectedOutlineRotationDragChanges({
					dragStates: [layer],
					lastValues,
				}).map(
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
			)
		: [];

	if (dragged) {
		const changed = new Set(
			changes.map((change) => getEditorNodePathInfoKey(change.nodePathInfo)),
		);
		for (const {nodePathInfo} of rotation.layers) {
			if (!changed.has(getEditorNodePathInfoKey(nodePathInfo))) {
				optimisticValues.clear(nodePathInfo);
			}
		}
	}

	onDragEnd({changes, dragged});
};

type CanvasLayerRotationPointerEvent = Pick<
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

/** Which layers a press on a corner rotates: only the pressed one, or the selection. */
export type CanvasLayerRotatedLayers = 'pressed' | 'selected';

/**
 * Handles a pointer press on a corner of a layer on the canvas. It selects the
 * layer, and rotates it or the selection around the pivot while the pointer is
 * dragged. Returns a function that cancels the drag, or `null` if the press
 * cannot become a drag.
 */
export const startCanvasLayerRotationDrag = ({
	event,
	captureTarget,
	pivot,
	selected,
	containsSelection,
	onSelect,
	getRotation,
	snapping,
	optimisticValues,
	onDragStart,
	onRotationChange,
	onDragEnd,
}: {
	readonly event: CanvasLayerRotationPointerEvent;
	readonly captureTarget: Element;
	/** In the coordinates of the pointer, usually client pixels. */
	readonly pivot: CanvasOutlinePoint;
	/** Whether the pressed layer itself is selected. Then the selection rotates. */
	readonly selected: boolean;
	/**
	 * Whether a prop, keyframe or easing of the pressed layer is selected. The
	 * press then rotates only this layer and keeps the selection.
	 */
	readonly containsSelection: boolean;
	readonly onSelect: (interaction: EditorSelectionInteraction) => void;
	/**
	 * Called at most once, after `onSelect()` if the press changes the
	 * selection. No drag starts if it returns `null` or no layer rotates.
	 */
	readonly getRotation: (
		layers: CanvasLayerRotatedLayers,
	) => CanvasLayerRotation | null;
	/** Whether Shift snaps the rotation to steps of 15 degrees. */
	readonly snapping: boolean;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragStart: (() => void) | null;
	/** Called on every update with the rotation in degrees since the press. */
	readonly onRotationChange: ((rotationDeltaDegrees: number) => void) | null;
	/** Called once if a drag was possible, also after a click and a cancellation. */
	readonly onDragEnd: CanvasLayerRotationDragEnd;
}): (() => void) | null => {
	if (event.button !== 0) {
		return null;
	}

	event.preventDefault();
	event.stopPropagation();

	const interaction = getCanvasOutlineSelectionInteraction(event);
	const toggle = interaction.mode === 'toggle';
	if ((!selected && !containsSelection) || toggle) {
		onSelect(toggle ? interaction : {mode: 'replace'});
	}

	if (toggle) {
		return null;
	}

	const rotation = getRotation(selected ? 'selected' : 'pressed');
	if (rotation === null || rotation.layers.length === 0) {
		return null;
	}

	const dragStates = rotation.layers;
	let previousAngle = getAngleDegrees(pivot, {
		x: event.clientX,
		y: event.clientY,
	});
	let accumulatedDelta = 0;
	let rotationLocked = event.shiftKey;
	let lastValues = new Map<string, string>();
	let pendingMove: Pick<
		PointerEvent,
		'clientX' | 'clientY' | 'shiftKey'
	> | null = null;

	const updateRotationDragOverrides = () => {
		const rotationDeltaDegrees =
			rotationLocked && snapping
				? snapSelectedOutlineRotationDeltaDegrees({
						dragStates,
						rotationDeltaDegrees: accumulatedDelta,
					})
				: accumulatedDelta;
		lastValues = getSelectedOutlineRotationDragValues({
			dragStates,
			rotationDeltaDegrees,
		});
		onRotationChange?.(rotationDeltaDegrees);
		setCanvasLayerRotationOptimisticValues({
			rotation,
			lastValues,
			optimisticValues,
		});
	};

	let update: () => void = () => undefined;
	const onKeyChange = (keyEvent: KeyboardEvent) => {
		if (keyEvent.key !== 'Shift') {
			return;
		}

		const nextRotationLocked = keyEvent.type === 'keydown';
		if (nextRotationLocked === rotationLocked) {
			return;
		}

		rotationLocked = nextRotationLocked;
		update();
	};

	const drag = startCanvasPointerDrag({
		event,
		captureTarget,
		onPointerMove: (moveEvent) => {
			pendingMove = moveEvent;
		},
		onUpdate: () => {
			if (pendingMove !== null) {
				const nextAngle = getAngleDegrees(pivot, {
					x: pendingMove.clientX,
					y: pendingMove.clientY,
				});
				accumulatedDelta += getSelectedOutlineRotationDeltaDegrees({
					from: previousAngle,
					to: nextAngle,
				});
				previousAngle = nextAngle;
				rotationLocked = pendingMove.shiftKey;
				pendingMove = null;
			}

			updateRotationDragOverrides();
		},
		onDragStart,
		onDragEnd: ({released, dragged}) => {
			window.removeEventListener('keydown', onKeyChange);
			window.removeEventListener('keyup', onKeyChange);
			endCanvasLayerRotationDrag({
				rotation,
				lastValues,
				released,
				dragged,
				optimisticValues,
				onDragEnd,
			});
		},
	});
	update = drag.update;
	window.addEventListener('keydown', onKeyChange);
	window.addEventListener('keyup', onKeyChange);

	return drag.cancel;
};

const rotationDegreesPerPixel = 0.5;

export const startCanvasLayerRotationSurfaceDrag = ({
	event,
	captureTarget,
	pivot,
	rotation,
	snapping,
	optimisticValues,
	onDragStart,
	onDragEnd,
}: {
	readonly event: Pick<
		PointerEvent,
		'button' | 'pointerId' | 'clientX' | 'clientY' | 'shiftKey'
	>;
	readonly captureTarget: Element;
	/** In the coordinates of the pointer, usually client pixels. */
	readonly pivot: CanvasOutlinePoint;
	readonly rotation: CanvasLayerRotation;
	readonly snapping: boolean;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragStart: (() => void) | null;
	readonly onDragEnd: CanvasLayerRotationDragEnd;
}): (() => void) => {
	const dragStates = rotation.layers;
	const transform3DMode = dragStates[0]?.transform3DMode ?? false;
	let previousAngle = getAngleDegrees(pivot, {
		x: event.clientX,
		y: event.clientY,
	});
	let accumulatedDelta = 0;
	let lastValues = new Map<string, string>();
	let moveEvent: Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey'> = event;

	return startCanvasPointerDrag({
		event,
		captureTarget,
		onPointerMove: (pointerEvent) => {
			moveEvent = pointerEvent;
		},
		onUpdate: ({deltaX: screenDeltaX, deltaY: screenDeltaY}) => {
			if (transform3DMode) {
				const startRotation = dragStates[0]?.startRotation ?? [0, 0, 0];
				let rotationXDeltaDegrees = -screenDeltaY * rotationDegreesPerPixel;
				let rotationYDeltaDegrees = screenDeltaX * rotationDegreesPerPixel;
				if (moveEvent.shiftKey && snapping) {
					rotationXDeltaDegrees =
						Math.round((startRotation[0] + rotationXDeltaDegrees) / 15) * 15 -
						startRotation[0];
					rotationYDeltaDegrees =
						Math.round((startRotation[1] + rotationYDeltaDegrees) / 15) * 15 -
						startRotation[1];
				}

				lastValues = getSelectedOutline3DRotationDragValues({
					dragStates,
					rotationXDeltaDegrees,
					rotationYDeltaDegrees,
				});
			} else {
				const nextAngle = getAngleDegrees(pivot, {
					x: moveEvent.clientX,
					y: moveEvent.clientY,
				});
				accumulatedDelta += getSelectedOutlineRotationDeltaDegrees({
					from: previousAngle,
					to: nextAngle,
				});
				previousAngle = nextAngle;
				const rotationDeltaDegrees =
					moveEvent.shiftKey && snapping
						? snapSelectedOutlineRotationDeltaDegrees({
								dragStates,
								rotationDeltaDegrees: accumulatedDelta,
							})
						: accumulatedDelta;
				lastValues = getSelectedOutlineRotationDragValues({
					dragStates,
					rotationDeltaDegrees,
				});
			}

			setCanvasLayerRotationOptimisticValues({
				rotation,
				lastValues,
				optimisticValues,
			});
		},
		onDragStart,
		onDragEnd: ({released, dragged}) => {
			endCanvasLayerRotationDrag({
				rotation,
				lastValues,
				released,
				dragged,
				optimisticValues,
				onDragEnd,
			});
		},
	}).cancel;
};
