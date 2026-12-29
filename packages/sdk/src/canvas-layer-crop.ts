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
import {getTransformOriginValueForRotation} from './canvas-layer-rotation';
import type {SelectedOutlineScaleDragChange} from './canvas-layer-scale';
import {startCanvasPointerDrag} from './canvas-pointer-drag';
import type {EditorOptimisticValuesController} from './editor-controller';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import type {KeyframeSourceFrame} from './keyframe-frames';
import {resolveKeyframeSourceFrame} from './keyframe-frames';
import {clamp} from './linked-scale';
import type {
	CanvasOutline,
	CanvasOutlineCrop,
	CanvasOutlinePoint,
	CanvasOutlineUv,
} from './outline-geometry';
import {getCanvasOutlineUv} from './outline-geometry';
import type {
	EditorSequencePropChange,
	EditorSequencePropStatusResolver,
} from './sequence-props-change';
import {
	parsedTransformOriginToUv,
	parseTransformOrigin,
	serializeTransformOrigin,
} from './transform-origin-value';
import {roundToDecimalPlaces} from './translate-value';

const transformOriginFieldKey = 'style.transformOrigin';

export const cropFieldKeys = {
	left: 'cropLeft',
	right: 'cropRight',
	top: 'cropTop',
	bottom: 'cropBottom',
} as const;

export type SelectedOutlineCropEdge = keyof typeof cropFieldKeys;
export type SelectedOutlineCropFieldKey =
	(typeof cropFieldKeys)[SelectedOutlineCropEdge];

export const canEditSelectedOutlineCrop = ({
	schema,
	propStatuses,
}: {
	readonly schema: InteractivitySchema | null;
	readonly propStatuses:
		| Record<string, CanUpdateSequencePropStatus>
		| undefined;
}): boolean => {
	for (const fieldKey of Object.values(cropFieldKeys)) {
		const fieldSchema = schema?.[fieldKey];
		const propStatus = propStatuses?.[fieldKey];
		const canEditStatus =
			propStatus?.status === 'static' ||
			(propStatus?.status === 'keyframed' &&
				propStatus.interpolationFunction === 'interpolate');

		if (fieldSchema?.type !== 'number' || !canEditStatus) {
			return false;
		}
	}

	return true;
};

/** A crop handle of an outline: a corner or the middle of an edge. */
export type CanvasLayerCropHandle =
	| 'top-left'
	| 'top-right'
	| 'bottom-left'
	| 'bottom-right'
	| 'top'
	| 'right'
	| 'bottom'
	| 'left';

type CropNumberFieldSchema = Extract<
	InteractivitySchemaField,
	{type: 'number'}
>;

export type SelectedOutlineCropField = {
	readonly defaultValue: number | null | undefined;
	readonly fieldSchema: CropNumberFieldSchema;
	readonly propStatus:
		| CanUpdateSequencePropStatusStatic
		| CanUpdateSequencePropStatusKeyframed;
	readonly value: number;
};

export type SelectedOutlineCropDragTarget = {
	readonly fields: Record<
		SelectedOutlineCropFieldKey,
		SelectedOutlineCropField
	>;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly schema: InteractivitySchema;
	readonly sourceFrame: KeyframeSourceFrame;
	readonly transformOrigin: {
		readonly defaultValue: string | undefined;
		readonly propStatus: CanUpdateSequencePropStatus;
		readonly value: string;
	} | null;
};

/** Why the crop of a layer cannot be dragged. The application writes the text. */
export type CanvasLayerCropReason =
	| 'not-linked-to-source'
	| 'no-crop-prop'
	| 'status-unknown'
	| 'computed'
	| 'unsupported-keyframes';

export type SelectedOutlineCropDragChange = SelectedOutlineScaleDragChange;

export type SelectedOutlineCropValues = Record<
	SelectedOutlineCropFieldKey,
	number
>;

const getSelectedOutlineCropCenter = (
	crop: SelectedOutlineCropValues,
): CanvasOutlineUv => [
	(crop.cropLeft + 1 - crop.cropRight) / 2,
	(crop.cropTop + 1 - crop.cropBottom) / 2,
];

export const getSelectedOutlineCropFollowingTransformOrigin = ({
	dimensions,
	initialCrop,
	nextCrop,
	transformOrigin,
}: {
	readonly dimensions: CanvasOutline['dimensions'];
	readonly initialCrop: SelectedOutlineCropValues;
	readonly nextCrop: SelectedOutlineCropValues;
	readonly transformOrigin: SelectedOutlineCropDragTarget['transformOrigin'];
}): string | null => {
	if (
		dimensions === null ||
		transformOrigin === null ||
		transformOrigin.propStatus.status !== 'static'
	) {
		return null;
	}

	const parsed = parseTransformOrigin(transformOrigin.value);
	if (parsed === null) {
		return null;
	}

	const currentOrigin = parsedTransformOriginToUv({
		parsed,
		width: dimensions.width,
		height: dimensions.height,
	});
	if (currentOrigin === null) {
		return null;
	}

	const initialCenter = getSelectedOutlineCropCenter(initialCrop);
	const originIsAbsent = transformOrigin.propStatus.codeValue === undefined;
	const originIsAtCropCenter =
		Math.abs(currentOrigin[0] - initialCenter[0]) <= 0.0001 &&
		Math.abs(currentOrigin[1] - initialCenter[1]) <= 0.0001;
	if (!originIsAbsent && !originIsAtCropCenter) {
		return null;
	}

	return serializeTransformOrigin({
		uv: getSelectedOutlineCropCenter(nextCrop),
		z: parsed.z,
	});
};

const cropHandleIncludes = (
	handle: CanvasLayerCropHandle,
	edge: 'left' | 'right' | 'top' | 'bottom',
) => handle === edge || handle.includes(edge);

export const getSelectedOutlineCropDragValues = ({
	crop,
	dimensions,
	handle,
	uv,
}: {
	readonly crop: SelectedOutlineCropValues;
	readonly dimensions: CanvasOutline['dimensions'];
	readonly handle: CanvasLayerCropHandle;
	readonly uv: readonly [number, number];
}): SelectedOutlineCropValues => {
	const minimumVisibleX = dimensions === null ? 0.001 : 1 / dimensions.width;
	const minimumVisibleY = dimensions === null ? 0.001 : 1 / dimensions.height;
	const roundCrop = (value: number, max: number) =>
		clamp(roundToDecimalPlaces(value, 4), 0, Math.max(0, max));
	const next = {...crop};

	if (cropHandleIncludes(handle, 'left')) {
		next.cropLeft = roundCrop(uv[0], 1 - crop.cropRight - minimumVisibleX);
	}

	if (cropHandleIncludes(handle, 'right')) {
		next.cropRight = roundCrop(1 - uv[0], 1 - crop.cropLeft - minimumVisibleX);
	}

	if (cropHandleIncludes(handle, 'top')) {
		next.cropTop = roundCrop(uv[1], 1 - crop.cropBottom - minimumVisibleY);
	}

	if (cropHandleIncludes(handle, 'bottom')) {
		next.cropBottom = roundCrop(1 - uv[1], 1 - crop.cropTop - minimumVisibleY);
	}

	return next;
};

export const getSelectedOutlineCropDragChanges = ({
	dimensions,
	target,
	values,
}: {
	readonly dimensions: CanvasOutline['dimensions'];
	readonly target: SelectedOutlineCropDragTarget;
	readonly values: SelectedOutlineCropValues;
}): SelectedOutlineCropDragChange[] => {
	const changes: SelectedOutlineCropDragChange[] = [];

	for (const fieldKey of Object.values(cropFieldKeys)) {
		const field = target.fields[fieldKey];
		const value = values[fieldKey];
		if (value === field.value) {
			continue;
		}

		if (field.propStatus.status === 'keyframed') {
			changes.push({
				type: 'keyframed',
				fileName: target.nodePath.absolutePath,
				nodePath: target.nodePath,
				fieldKey,
				sourceFrame: resolveKeyframeSourceFrame(
					target.sourceFrame,
					field.propStatus,
				),
				value,
				schema: target.schema,
			});
			continue;
		}

		const defaultValue =
			field.defaultValue === undefined
				? null
				: JSON.stringify(field.defaultValue);
		const stringifiedValue = JSON.stringify(value);
		const shouldSave =
			value !== field.propStatus.codeValue &&
			!(
				defaultValue === stringifiedValue &&
				field.propStatus.codeValue === undefined
			);

		if (shouldSave) {
			changes.push({
				type: 'static',
				fileName: target.nodePath.absolutePath,
				nodePath: target.nodePath,
				fieldKey,
				value,
				defaultValue,
				schema: target.schema,
			});
		}
	}

	if (
		changes.length === 0 ||
		target.transformOrigin === null ||
		target.transformOrigin.propStatus.status !== 'static'
	) {
		return changes;
	}

	const transformOrigin = getSelectedOutlineCropFollowingTransformOrigin({
		dimensions,
		initialCrop: {
			cropLeft: target.fields.cropLeft.value,
			cropRight: target.fields.cropRight.value,
			cropTop: target.fields.cropTop.value,
			cropBottom: target.fields.cropBottom.value,
		},
		nextCrop: values,
		transformOrigin: target.transformOrigin,
	});
	if (transformOrigin === null) {
		return changes;
	}

	const transformOriginDefaultValue =
		target.transformOrigin.defaultValue === undefined
			? null
			: JSON.stringify(target.transformOrigin.defaultValue);
	const shouldSaveTransformOrigin =
		transformOrigin !== target.transformOrigin.propStatus.codeValue &&
		!(
			transformOriginDefaultValue === JSON.stringify(transformOrigin) &&
			target.transformOrigin.propStatus.codeValue === undefined
		);
	if (shouldSaveTransformOrigin) {
		changes.push({
			type: 'static',
			fileName: target.nodePath.absolutePath,
			nodePath: target.nodePath,
			fieldKey: transformOriginFieldKey,
			value: transformOrigin,
			defaultValue: transformOriginDefaultValue,
			schema: target.schema,
		});
	}

	return changes;
};

const getEffectiveCropValue = ({
	activeSchema,
	dragOverrides,
	fieldKey,
	frame,
	propStatuses,
	runtimeValues,
}: {
	readonly activeSchema: InteractivitySchema | null;
	readonly dragOverrides: ReturnType<GetDragOverrides>;
	readonly fieldKey: string;
	readonly frame: number;
	readonly propStatuses: ReturnType<typeof Internals.getPropStatusesCtx>;
	readonly runtimeValues: Readonly<Record<string, unknown>>;
}): number => {
	const fieldSchema = activeSchema?.[fieldKey];
	if (fieldSchema?.type !== 'number') {
		return 0;
	}

	const propStatus = propStatuses?.[fieldKey];
	const value =
		propStatus?.status === 'static' || propStatus?.status === 'keyframed'
			? Internals.getEffectiveVisualModeValue({
					propStatus,
					dragOverrideValue: dragOverrides[fieldKey],
					defaultValue: fieldSchema.default,
					frame,
					shouldResortToDefaultValueIfUndefined: true,
				})
			: (runtimeValues[fieldKey] ?? fieldSchema.default);

	return typeof value === 'number' && Number.isFinite(value) ? value : 0;
};

const getSelectedOutlineCropValues = ({
	activeSchema,
	dragOverrides,
	frame,
	propStatuses,
	runtimeValues,
}: {
	readonly activeSchema: InteractivitySchema | null;
	readonly dragOverrides: ReturnType<GetDragOverrides>;
	readonly frame: number;
	readonly propStatuses: ReturnType<typeof Internals.getPropStatusesCtx>;
	readonly runtimeValues: Readonly<Record<string, unknown>>;
}): SelectedOutlineCropValues => ({
	cropLeft: getEffectiveCropValue({
		activeSchema,
		dragOverrides,
		fieldKey: cropFieldKeys.left,
		frame,
		propStatuses,
		runtimeValues,
	}),
	cropRight: getEffectiveCropValue({
		activeSchema,
		dragOverrides,
		fieldKey: cropFieldKeys.right,
		frame,
		propStatuses,
		runtimeValues,
	}),
	cropTop: getEffectiveCropValue({
		activeSchema,
		dragOverrides,
		fieldKey: cropFieldKeys.top,
		frame,
		propStatuses,
		runtimeValues,
	}),
	cropBottom: getEffectiveCropValue({
		activeSchema,
		dragOverrides,
		fieldKey: cropFieldKeys.bottom,
		frame,
		propStatuses,
		runtimeValues,
	}),
});

const getCropDragFields = ({
	activeSchema,
	cropValues,
	propStatuses,
}: {
	readonly activeSchema: InteractivitySchema | null;
	readonly cropValues: Record<SelectedOutlineCropFieldKey, number>;
	readonly propStatuses: ReturnType<typeof Internals.getPropStatusesCtx>;
}):
	| {
			readonly fields: SelectedOutlineCropDragTarget['fields'];
			readonly reason: null;
	  }
	| {
			readonly fields: null;
			readonly reason: CanvasLayerCropReason;
	  } => {
	const fields: Partial<SelectedOutlineCropDragTarget['fields']> = {};

	if (
		Object.values(cropFieldKeys).some(
			(fieldKey) => activeSchema?.[fieldKey]?.type !== 'number',
		)
	) {
		return {fields: null, reason: 'no-crop-prop'};
	}

	for (const fieldKey of Object.values(cropFieldKeys)) {
		const fieldSchema = activeSchema?.[fieldKey];
		const propStatus = propStatuses?.[fieldKey];

		if (fieldSchema?.type !== 'number') {
			return {fields: null, reason: 'no-crop-prop'};
		}

		if (propStatus === undefined) {
			return {fields: null, reason: 'status-unknown'};
		}

		if (propStatus.status === 'computed') {
			return {fields: null, reason: 'computed'};
		}

		if (
			propStatus.status === 'keyframed' &&
			propStatus.interpolationFunction !== 'interpolate'
		) {
			return {fields: null, reason: 'unsupported-keyframes'};
		}

		fields[fieldKey] = {
			defaultValue: fieldSchema.default,
			fieldSchema,
			propStatus,
			value: cropValues[fieldKey],
		};
	}

	return {
		fields: fields as SelectedOutlineCropDragTarget['fields'],
		reason: null,
	};
};

const getSelectedOutlineCropDragTarget = ({
	schema,
	activeSchema,
	cropValues,
	propStatuses,
	nodePath,
	sourceFrame,
	transformOriginValue,
}: {
	readonly schema: InteractivitySchema | null;
	readonly activeSchema: InteractivitySchema | null;
	readonly cropValues: SelectedOutlineCropValues;
	readonly propStatuses: ReturnType<typeof Internals.getPropStatusesCtx>;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly sourceFrame: KeyframeSourceFrame;
	readonly transformOriginValue: string;
}):
	| {
			readonly target: SelectedOutlineCropDragTarget;
			readonly reason: null;
	  }
	| {
			readonly target: null;
			readonly reason: CanvasLayerCropReason;
	  } => {
	if (schema === null) {
		return {target: null, reason: 'not-linked-to-source'};
	}

	const cropFields = getCropDragFields({
		activeSchema,
		cropValues,
		propStatuses,
	});
	if (cropFields.fields === null) {
		return {target: null, reason: cropFields.reason};
	}

	const transformOriginFieldSchema = activeSchema?.[transformOriginFieldKey];
	const transformOriginPropStatus = propStatuses?.[transformOriginFieldKey];
	return {
		target: {
			fields: cropFields.fields,
			nodePath,
			schema,
			sourceFrame,
			transformOrigin:
				transformOriginFieldSchema?.type === 'transform-origin' &&
				transformOriginPropStatus !== undefined
					? {
							defaultValue: transformOriginFieldSchema.default,
							propStatus: transformOriginPropStatus ?? null,
							value: transformOriginValue,
						}
					: null,
		},
		reason: null,
	};
};

/** Where a crop drag starts from. */
export type CanvasLayerCropStart = SelectedOutlineCropDragTarget & {
	readonly nodePathInfo: SequenceNodePathInfo;
};

/** The crop of a layer, and whether it can be dragged. */
export type CanvasLayerCrop = {
	/**
	 * The part of each side that is cropped away, from 0 to 1, as the layer
	 * shows it at the frame, with optimistic values. Use it as the `crop` of
	 * the outline target.
	 */
	readonly crop: CanvasOutlineCrop;
	/** Why the crop cannot be dragged, or `null` if it can. */
	readonly reason: CanvasLayerCropReason | null;
	/**
	 * Where a crop drag starts from. `null` if `reason` is not `null`. Pass the
	 * whole object to `startCanvasLayerCropDrag()`.
	 */
	readonly start: CanvasLayerCropStart | null;
};

const cropPropKeys = [...Object.values(cropFieldKeys), transformOriginFieldKey];

/**
 * The crop of a layer at a frame, and whether it can be cropped by dragging
 * `cropLeft`, `cropRight`, `cropTop` and `cropBottom`.
 */
export const getCanvasLayerCrop = ({
	layer,
	frame,
	keyframeFrame,
	getSequencePropStatuses,
	getOptimisticValues,
}: {
	readonly layer: CanvasLayerInput;
	/** The frame of the composition at which the crop is read. */
	readonly frame: number;
	/**
	 * The frame of the composition at which a keyframed crop gets its keyframe,
	 * usually `displayFrame` of `getCanvasSelectionHandleMode()`. `null` for
	 * `frame`.
	 */
	readonly keyframeFrame: number | null;
	/** A layer whose statuses are `null` cannot be cropped yet (`'status-unknown'`). */
	readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
	/** The optimistic values that are currently shown, or `null`. */
	readonly getOptimisticValues: CanvasLayerOptimisticValuesResolver;
}): CanvasLayerCrop => {
	const props = getCanvasLayerProps({
		layer,
		frame,
		keys: cropPropKeys,
		getSequencePropStatuses,
		getOptimisticValues,
	});
	if (props === null) {
		return {
			crop: {left: 0, right: 0, top: 0, bottom: 0},
			reason: 'not-linked-to-source',
			start: null,
		};
	}

	const {nodePathInfo, propStatuses, optimisticValues, activeSchema} = props;
	const cropValues = getSelectedOutlineCropValues({
		activeSchema,
		dragOverrides: optimisticValues,
		frame: props.localFrame,
		propStatuses,
		runtimeValues: props.runtimeValues,
	});
	const {target, reason} = getSelectedOutlineCropDragTarget({
		schema: props.controls.schema,
		activeSchema,
		cropValues,
		propStatuses,
		nodePath: nodePathInfo.sequenceSubscriptionKey,
		sourceFrame: {
			displayFrame: keyframeFrame ?? frame,
			keyframeDisplayOffset: props.keyframeDisplayOffset,
			keyframePlaybackRate: layer.keyframePlaybackRate,
		},
		transformOriginValue: getTransformOriginValueForRotation({
			transformOriginFieldSchema: activeSchema[transformOriginFieldKey],
			transformOriginPropStatus: propStatuses?.[transformOriginFieldKey],
			dragOverrideValue: optimisticValues[transformOriginFieldKey],
			frame: props.localFrame,
		}),
	});

	return {
		crop: Internals.resolveSequenceCrop(cropValues),
		reason,
		start: target === null ? null : {...target, nodePathInfo},
	};
};

const getCropValues = (
	target: SelectedOutlineCropDragTarget,
): SelectedOutlineCropValues => ({
	cropLeft: target.fields.cropLeft.value,
	cropRight: target.fields.cropRight.value,
	cropTop: target.fields.cropTop.value,
	cropBottom: target.fields.cropBottom.value,
});

/**
 * Handles a pointer press on a crop handle of a layer on the canvas. It crops
 * the layer while the pointer is dragged, and moves a `transform-origin` that
 * is at the center of the crop with it. There is no drag threshold: the first
 * move crops. Returns a function that cancels the drag, or `null` if the press
 * cannot become a drag.
 */
export const startCanvasLayerCropDrag = ({
	event,
	captureTarget,
	handle,
	points,
	dimensions,
	pointsOrigin,
	getCrop,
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
		| 'preventDefault'
		| 'stopPropagation'
	>;
	readonly captureTarget: Element;
	readonly handle: CanvasLayerCropHandle;
	/** The outline of the layer without its crop (`uncroppedPoints ?? points`). */
	readonly points: CanvasOutline['points'];
	readonly dimensions: CanvasOutline['dimensions'];
	/** Where `{x: 0, y: 0}` of `points` is, in the coordinates of the pointer. */
	readonly pointsOrigin: CanvasOutlinePoint;
	/** Called once, at the press. No drag starts if it returns `null` or a crop that cannot be dragged. */
	readonly getCrop: () => CanvasLayerCrop | null;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragStart: (() => void) | null;
	/** Called once if a drag was possible, also after a click and a cancellation. */
	readonly onDragEnd: (end: {
		/**
		 * The values that differ from the source. Empty if the pointer did not
		 * move or returned to the start, or if the drag was cancelled. The SDK
		 * then clears the optimistic values of the layer.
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

	const cropDrag = getCrop()?.start ?? null;
	if (cropDrag === null) {
		return null;
	}

	const setDragOverrides = (key: string, value: DragOverrideValue) =>
		optimisticValues.set({
			nodePathInfo: cropDrag.nodePathInfo,
			key,
			effectIndex: null,
			value,
		});
	const initialValues = getCropValues(cropDrag);
	let lastValues = initialValues;
	let moveEvent: Pick<PointerEvent, 'clientX' | 'clientY'> = event;

	return startCanvasPointerDrag({
		event,
		captureTarget,
		threshold: null,
		onPointerMove: (pointerEvent) => {
			moveEvent = pointerEvent;
		},
		onUpdate: () => {
			const uv = getCanvasOutlineUv(points, {
				x: moveEvent.clientX - pointsOrigin.x,
				y: moveEvent.clientY - pointsOrigin.y,
			});
			lastValues = getSelectedOutlineCropDragValues({
				crop: initialValues,
				dimensions,
				handle,
				uv,
			});
			const transformOrigin = getSelectedOutlineCropFollowingTransformOrigin({
				dimensions,
				initialCrop: initialValues,
				nextCrop: lastValues,
				transformOrigin: cropDrag.transformOrigin,
			});

			for (const fieldKey of Object.values(cropFieldKeys)) {
				const field = cropDrag.fields[fieldKey];
				const value = lastValues[fieldKey];
				if (value === field.value) {
					continue;
				}

				setDragOverrides(
					fieldKey,
					field.propStatus.status === 'keyframed'
						? Internals.makeKeyframedDragOverride({
								status: field.propStatus,
								frame: resolveKeyframeSourceFrame(
									cropDrag.sourceFrame,
									field.propStatus,
								),
								value,
							})
						: Internals.makeStaticDragOverride(value),
				);
			}

			if (transformOrigin !== null) {
				setDragOverrides(
					transformOriginFieldKey,
					Internals.makeStaticDragOverride(transformOrigin),
				);
			}
		},
		onDragStart,
		onDragEnd: ({released, dragged}) => {
			const changes = released
				? getSelectedOutlineCropDragChanges({
						dimensions,
						target: cropDrag,
						values: lastValues,
					}).map((change): EditorSequencePropChange => {
						const base = {
							nodePathInfo: cropDrag.nodePathInfo,
							key: change.fieldKey,
							value: change.value,
							schema: change.schema,
						};
						if (change.type === 'keyframed') {
							return {...base, type: 'keyframe', frame: change.sourceFrame};
						}

						const defaultValue =
							change.fieldKey === transformOriginFieldKey
								? cropDrag.transformOrigin?.defaultValue
								: Object.entries(cropDrag.fields).find(
										([fieldKey]) => fieldKey === change.fieldKey,
									)?.[1].defaultValue;
						return {
							...base,
							type: 'static',
							defaultValue: defaultValue ?? null,
						};
					})
				: [];
			if (dragged && changes.length === 0) {
				optimisticValues.clear(cropDrag.nodePathInfo);
			}

			onDragEnd({changes, dragged});
		},
	}).cancel;
};
