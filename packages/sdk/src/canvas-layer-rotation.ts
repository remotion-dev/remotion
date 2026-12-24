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
import type {SelectedOutlineScaleDragChange} from './canvas-layer-scale';
import {startCanvasPointerDrag} from './canvas-pointer-drag';
import {getTimelineDisplayDecimalPlaces} from './decimal-places';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './keyframe-frames';
import type {CanvasOutline, CanvasOutlinePoint} from './outline-geometry';
import {getCanvasOutlinePoint} from './outline-geometry';
import {
	parseCssRotationToDegrees,
	parseCssRotationToEuler,
	serializeEditorRotation,
	serializeRotationFromEuler,
} from './rotation-value';
import {propStatusHas3DTransformValue} from './transform-3d-mode';
import {
	parsedTransformOriginToUv,
	parseTransformOrigin,
} from './transform-origin-value';

const rotateFieldKey = 'style.rotate';

export type RotationFieldSchema = Extract<
	InteractivitySchemaField,
	{type: 'rotation-css'}
>;

export type SelectedOutlineRotationDragTarget = {
	readonly propStatus:
		| CanUpdateSequencePropStatusStatic
		| CanUpdateSequencePropStatusKeyframed;
	readonly clientId: string;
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

export type SelectedOutlineRotationDragReason =
	| 'not-linked-to-source'
	| 'no-rotate-prop'
	| 'status-unknown'
	| 'computed'
	| 'unsupported-keyframes';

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

export const getSelectedOutlineRotationDragTarget = ({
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
			readonly target: Omit<SelectedOutlineRotationDragTarget, 'clientId'>;
			readonly reason: null;
	  }
	| {
			readonly target: null;
			readonly reason: SelectedOutlineRotationDragReason;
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

export const getSelectedOutlineRotationPivot = ({
	dimensions,
	points,
	transformOriginValue,
}: {
	readonly dimensions: CanvasOutline['dimensions'];
	readonly points: CanvasOutline['points'];
	readonly transformOriginValue: string;
}): CanvasOutlinePoint => {
	if (dimensions === null) {
		return getOutlineCenter(points);
	}

	const parsed = parseTransformOrigin(transformOriginValue);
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

const setSelectedOutlineRotationDragOverrides = ({
	dragStates,
	lastValues,
	setDragOverrides,
}: {
	readonly dragStates: readonly SelectedOutlineRotationDragState[];
	readonly lastValues: ReadonlyMap<string, string>;
	readonly setDragOverrides: SetSelectedOutlineRotationDragOverrides;
}) => {
	for (const dragState of dragStates) {
		const value = lastValues.get(dragState.key);
		if (value === undefined) {
			throw new Error('Expected rotation drag value to be available');
		}

		if (dragState.target.propStatus.status === 'keyframed') {
			setDragOverrides(
				dragState.target.nodePath,
				rotateFieldKey,
				Internals.makeKeyframedDragOverride({
					status: dragState.target.propStatus,
					frame: dragState.sourceFrame,
					value,
				}),
			);
		} else {
			setDragOverrides(
				dragState.target.nodePath,
				rotateFieldKey,
				Internals.makeStaticDragOverride(value),
			);
		}
	}
};

type SetSelectedOutlineRotationDragOverrides = (
	nodePath: SequencePropsSubscriptionKey,
	key: string,
	value: DragOverrideValue,
) => void;

type SelectedOutlineRotationDragEnd = (end: {
	readonly commit: boolean;
	readonly dragStarted: boolean;
	readonly changes: SelectedOutlineRotationDragChange[];
}) => void;

type SelectedOutlineRotationPointerEvent = Pick<
	PointerEvent,
	'button' | 'pointerId' | 'clientX' | 'clientY' | 'shiftKey'
>;

export const startSelectedOutlineRotationCornerDrag = ({
	event,
	captureTarget,
	center,
	dragTargets,
	getDragOverrides,
	timelinePosition,
	snapping,
	setDragOverrides,
	onDragStart,
	onRotationChange,
	onDragEnd,
}: {
	readonly event: SelectedOutlineRotationPointerEvent;
	readonly captureTarget: Element;
	/** The pivot, in client pixels. */
	readonly center: CanvasOutlinePoint;
	readonly dragTargets: readonly SelectedOutlineRotationDragTarget[];
	readonly getDragOverrides: GetDragOverrides;
	readonly timelinePosition: number;
	readonly snapping: boolean;
	readonly setDragOverrides: SetSelectedOutlineRotationDragOverrides;
	readonly onDragStart: () => void;
	readonly onRotationChange: (rotationDeltaDegrees: number) => void;
	readonly onDragEnd: SelectedOutlineRotationDragEnd;
}): (() => void) => {
	const dragStates = getSelectedOutlineRotationDragStates({
		dragTargets,
		getDragOverrides,
		timelinePosition,
	});
	let previousAngle = getAngleDegrees(center, {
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
		onRotationChange(rotationDeltaDegrees);
		setSelectedOutlineRotationDragOverrides({
			dragStates,
			lastValues,
			setDragOverrides,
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
				const nextAngle = getAngleDegrees(center, {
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
			onDragEnd({
				commit: released,
				dragStarted: dragged,
				changes: getSelectedOutlineRotationDragChanges({
					dragStates,
					lastValues,
				}),
			});
		},
	});
	update = drag.update;
	window.addEventListener('keydown', onKeyChange);
	window.addEventListener('keyup', onKeyChange);

	return drag.cancel;
};

const rotationDegreesPerPixel = 0.5;

export const startSelectedOutlineRotationSurfaceDrag = ({
	event,
	captureTarget,
	center,
	dragTargets,
	getDragOverrides,
	timelinePosition,
	transform3DMode,
	snapping,
	setDragOverrides,
	onDragStart,
	onDragEnd,
}: {
	readonly event: SelectedOutlineRotationPointerEvent;
	readonly captureTarget: Element;
	/** The pivot, in client pixels. */
	readonly center: CanvasOutlinePoint;
	readonly dragTargets: readonly SelectedOutlineRotationDragTarget[];
	readonly getDragOverrides: GetDragOverrides;
	readonly timelinePosition: number;
	readonly transform3DMode: boolean;
	readonly snapping: boolean;
	readonly setDragOverrides: SetSelectedOutlineRotationDragOverrides;
	readonly onDragStart: () => void;
	readonly onDragEnd: SelectedOutlineRotationDragEnd;
}): (() => void) => {
	const dragStates = getSelectedOutlineRotationDragStates({
		dragTargets,
		getDragOverrides,
		timelinePosition,
	});
	let previousAngle = getAngleDegrees(center, {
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
				const nextAngle = getAngleDegrees(center, {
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

			setSelectedOutlineRotationDragOverrides({
				dragStates,
				lastValues,
				setDragOverrides,
			});
		},
		onDragStart,
		onDragEnd: ({released, dragged}) => {
			onDragEnd({
				commit: released,
				dragStarted: dragged,
				changes: getSelectedOutlineRotationDragChanges({
					dragStates,
					lastValues,
				}),
			});
		},
	}).cancel;
};
