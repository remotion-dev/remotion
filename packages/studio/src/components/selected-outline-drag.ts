import {
	EditorInternals,
	parseEditorTranslate,
	serializeEditorTranslate,
	type ParsedTranslate,
	type ParsedRotation,
} from '@remotion/sdk';
import type {OutlinePoint, SelectedOutline} from './selected-outline-geometry';
import type {
	SelectedOutlineTarget,
	SelectedOutlineTransformOriginDragTarget,
} from './selected-outline-types';
import {
	transformOriginFieldKey,
	translateFieldKey,
} from './selected-outline-types';
import {getUvHandlePosition, type UvCoordinate} from './selected-outline-uv';
import type {AddSequenceKeyframeChange} from './Timeline/call-add-keyframe';
import {resolveKeyframeSourceFrame} from './Timeline/get-timeline-keyframes';
import type {SaveSequencePropChange} from './Timeline/save-sequence-prop';

// Moving outlines is shared with @remotion/sdk; the Studio adds scale,
// rotation, crop and transform-origin editing on top.
export const {
	isCanvasOutlineDragPastThreshold: isSelectedOutlineDragPastThreshold,
	getSelectedOutlineActiveSchema,
	getSelectedOutlineScaleDragChanges,
	getSelectedOutlineScaleDragStates,
	getSelectedOutlineScaleDragValues,
	getSelectedOutline3DRotationDragValues,
	getSelectedOutlineRotationDragChanges,
	getSelectedOutlineRotationDragStates,
	getSelectedOutlineRotationDragValues,
	selectedOutlineRotationSnapStepDegrees,
	snapSelectedOutlineRotationDeltaDegrees,
	getSelectedOutlineCropDragChanges,
	getSelectedOutlineCropDragValues,
	getSelectedOutlineCropFollowingTransformOrigin,
}: typeof EditorInternals = EditorInternals;

export {getCanvasLayerScaleEdge as getSelectedOutlineScaleEdgeInfo} from '@remotion/sdk';
export type {CanvasOutlineEdge as SelectedOutlineScaleEdge} from '@remotion/sdk';

export const getScaleCursor = (normal: OutlinePoint): string => {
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

export type SelectedOutlineStaticDragChange = SaveSequencePropChange & {
	readonly type: 'static';
};
export type SelectedOutlineKeyframedDragChange = AddSequenceKeyframeChange & {
	readonly type: 'keyframed';
};
export type SelectedOutlineDragChange =
	| SelectedOutlineStaticDragChange
	| SelectedOutlineKeyframedDragChange;

export const compensateTranslateForTransformOrigin = ({
	startTranslate,
	deltaOrigin,
	rotation,
	scale,
}: {
	readonly startTranslate: readonly [number, number];
	readonly deltaOrigin: readonly [number, number];
	readonly rotation: ParsedRotation;
	readonly scale: readonly [number, number, number];
}): readonly [number, number] => {
	const [rawAxisX, rawAxisY, rawAxisZ] = rotation.axis;
	const axisLength = Math.hypot(rawAxisX, rawAxisY, rawAxisZ);
	if (axisLength === 0) {
		return [
			startTranslate[0] + deltaOrigin[0] * (scale[0] - 1),
			startTranslate[1] + deltaOrigin[1] * (scale[1] - 1),
		];
	}

	const axisX = rawAxisX / axisLength;
	const axisY = rawAxisY / axisLength;
	const axisZ = rawAxisZ / axisLength;
	const radians = (rotation.degrees * Math.PI) / 180;
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	const oneMinusCos = 1 - cos;
	const matrixA = (cos + axisX * axisX * oneMinusCos) * scale[0];
	const matrixB = (axisY * axisX * oneMinusCos + axisZ * sin) * scale[0];
	const matrixC = (axisX * axisY * oneMinusCos - axisZ * sin) * scale[1];
	const matrixD = (cos + axisY * axisY * oneMinusCos) * scale[1];
	const transformedDeltaX = matrixA * deltaOrigin[0] + matrixC * deltaOrigin[1];
	const transformedDeltaY = matrixB * deltaOrigin[0] + matrixD * deltaOrigin[1];
	const compensationX = deltaOrigin[0] - transformedDeltaX;
	const compensationY = deltaOrigin[1] - transformedDeltaY;

	return [startTranslate[0] - compensationX, startTranslate[1] - compensationY];
};

export const getSelectedOutlineTransformOriginDragChanges = ({
	target,
	startTranslate,
	origin,
	translate,
}: {
	readonly target: SelectedOutlineTransformOriginDragTarget;
	readonly startTranslate: ParsedTranslate;
	readonly origin: string;
	readonly translate: string;
}): {
	readonly staticChanges: SaveSequencePropChange[];
	readonly keyframedChanges: AddSequenceKeyframeChange[];
} => {
	const staticChanges: SaveSequencePropChange[] = [];
	const keyframedChanges: AddSequenceKeyframeChange[] = [];
	const originChanged = origin !== target.originValue;
	const translateChanged = translate !== target.translateValue;

	if (originChanged) {
		if (target.originPropStatus.status === 'keyframed') {
			keyframedChanges.push({
				fileName: target.nodePath.absolutePath,
				nodePath: target.nodePath,
				fieldKey: transformOriginFieldKey,
				sourceFrame: resolveKeyframeSourceFrame(
					target.sourceFrame,
					target.originPropStatus,
				),
				value: origin,
				schema: target.schema,
			});
		} else {
			staticChanges.push({
				fileName: target.nodePath.absolutePath,
				nodePath: target.nodePath,
				fieldKey: transformOriginFieldKey,
				value: origin,
				defaultValue:
					target.originDefault === undefined
						? null
						: JSON.stringify(target.originDefault),
				schema: target.schema,
			});
		}
	}

	if (!translateChanged) {
		return {staticChanges, keyframedChanges};
	}

	if (target.translatePropStatus.status === 'static') {
		staticChanges.push({
			fileName: target.nodePath.absolutePath,
			nodePath: target.nodePath,
			fieldKey: translateFieldKey,
			value: translate,
			defaultValue:
				target.translateDefault === undefined
					? null
					: JSON.stringify(target.translateDefault),
			schema: target.schema,
		});
		return {staticChanges, keyframedChanges};
	}

	if (target.originPropStatus.status === 'keyframed') {
		keyframedChanges.push({
			fileName: target.nodePath.absolutePath,
			nodePath: target.nodePath,
			fieldKey: translateFieldKey,
			sourceFrame: resolveKeyframeSourceFrame(
				target.sourceFrame,
				target.translatePropStatus,
			),
			value: translate,
			schema: target.schema,
		});
		return {staticChanges, keyframedChanges};
	}

	const nextTranslate = parseEditorTranslate(translate);
	const deltaTranslateX = nextTranslate[0] - startTranslate[0];
	const deltaTranslateY = nextTranslate[1] - startTranslate[1];
	for (const keyframe of target.translatePropStatus.keyframes) {
		const keyframeTranslate = parseEditorTranslate(String(keyframe.value));
		keyframedChanges.push({
			fileName: target.nodePath.absolutePath,
			nodePath: target.nodePath,
			fieldKey: translateFieldKey,
			sourceFrame: keyframe.frame,
			value: serializeEditorTranslate({
				translate: [
					keyframeTranslate[0] + deltaTranslateX,
					keyframeTranslate[1] + deltaTranslateY,
					keyframeTranslate[2],
				],
			}),
			schema: target.schema,
		});
	}

	return {staticChanges, keyframedChanges};
};

export const uvsEqual = (
	left: readonly [number, number],
	right: readonly [number, number],
): boolean =>
	Math.abs(left[0] - right[0]) < 0.000001 &&
	Math.abs(left[1] - right[1]) < 0.000001;

export type SelectedOutlineTransformOriginLockedAxis = 'x' | 'y' | null;

export const getSelectedOutlineTransformOriginLockedAxis = ({
	axisLocked,
	dimensions,
	startUv,
	uv,
}: {
	readonly axisLocked: boolean;
	readonly dimensions: NonNullable<SelectedOutline['dimensions']>;
	readonly startUv: UvCoordinate;
	readonly uv: UvCoordinate;
}): SelectedOutlineTransformOriginLockedAxis => {
	if (!axisLocked) {
		return null;
	}

	const deltaX = (uv[0] - startUv[0]) * dimensions.width;
	const deltaY = (uv[1] - startUv[1]) * dimensions.height;
	return Math.abs(deltaX) >= Math.abs(deltaY) ? 'x' : 'y';
};

export const applySelectedOutlineTransformOriginAxisLock = ({
	lockedAxis,
	startUv,
	uv,
}: {
	readonly lockedAxis: SelectedOutlineTransformOriginLockedAxis;
	readonly startUv: UvCoordinate;
	readonly uv: UvCoordinate;
}): UvCoordinate => {
	if (lockedAxis === 'x') {
		return [uv[0], startUv[1]];
	}

	if (lockedAxis === 'y') {
		return [startUv[0], uv[1]];
	}

	return uv;
};

const selectedOutlineUvSnapTargets = [
	[0, 0],
	[0.5, 0],
	[1, 0],
	[1, 0.5],
	[1, 1],
	[0.5, 1],
	[0, 1],
	[0, 0.5],
	[0.5, 0.5],
] as const satisfies readonly UvCoordinate[];

export const selectedOutlineUvSnapThresholdPx = 10;

export const snapSelectedOutlineUv = ({
	point,
	points,
	thresholdPx = selectedOutlineUvSnapThresholdPx,
	uv,
}: {
	readonly point: OutlinePoint;
	readonly points: SelectedOutline['points'];
	readonly thresholdPx?: number;
	readonly uv: UvCoordinate;
}): UvCoordinate => {
	let best: {
		readonly distance: number;
		readonly uv: UvCoordinate;
	} | null = null;

	for (const snapUv of selectedOutlineUvSnapTargets) {
		const snapPoint = getUvHandlePosition(points, snapUv);
		const distance = Math.hypot(point.x - snapPoint.x, point.y - snapPoint.y);
		if (distance > thresholdPx) {
			continue;
		}

		if (best === null || distance < best.distance) {
			best = {distance, uv: snapUv};
		}
	}

	return best?.uv ?? uv;
};

export const selectedOutlineTransformOriginSnapThresholdPx =
	selectedOutlineUvSnapThresholdPx;

const getCroppedOutlineUvSnapTargets = (
	crop: SelectedOutlineTarget['crop'],
): readonly UvCoordinate[] => {
	const {left, top} = crop;
	const right = 1 - crop.right;
	const bottom = 1 - crop.bottom;
	const centerX = (left + right) / 2;
	const centerY = (top + bottom) / 2;

	return [
		[left, top],
		[centerX, top],
		[right, top],
		[right, centerY],
		[right, bottom],
		[centerX, bottom],
		[left, bottom],
		[left, centerY],
		[centerX, centerY],
	];
};

export const snapSelectedOutlineTransformOriginUv = ({
	crop,
	point,
	points,
	thresholdPx,
	uv,
}: {
	readonly crop: SelectedOutlineTarget['crop'] | null;
	readonly point: OutlinePoint;
	readonly points: SelectedOutline['points'];
	readonly thresholdPx: number | null;
	readonly uv: UvCoordinate;
}): UvCoordinate => {
	const threshold =
		thresholdPx ?? selectedOutlineTransformOriginSnapThresholdPx;

	if (crop === null) {
		return snapSelectedOutlineUv({point, points, thresholdPx: threshold, uv});
	}

	let best: {
		readonly distance: number;
		readonly uv: UvCoordinate;
	} | null = null;
	const snapTargets = [
		...selectedOutlineUvSnapTargets,
		...getCroppedOutlineUvSnapTargets(crop),
	];

	for (const snapUv of snapTargets) {
		const snapPoint = getUvHandlePosition(points, snapUv);
		const distance = Math.hypot(point.x - snapPoint.x, point.y - snapPoint.y);
		if (distance > threshold) {
			continue;
		}

		if (best === null || distance < best.distance) {
			best = {distance, uv: snapUv};
		}
	}

	return best?.uv ?? uv;
};
