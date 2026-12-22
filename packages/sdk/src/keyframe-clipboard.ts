import type {
	AddKeyframesRequest,
	KeyframeClipboardData,
	KeyframeClipboardFieldType,
} from '@remotion/studio-shared';
import {
	isKeyframeClipboardFieldType,
	LINEAR_KEYFRAME_EASING,
} from '@remotion/studio-shared';
import {
	Internals,
	type CanUpdateSequencePropStatus,
	type InteractivitySchema,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {
	getClipboardPasteProblem,
	isStatusUnknown,
	type EffectProjection,
} from './clipboard-paste-check';
import {findEditorLayers} from './find-layers';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {getEasingSegmentIndex} from './keyframe-easing';
import {getKeyframeAtDisplayFrameInRanges} from './keyframe-frames';
import {
	getKeyframeRanges,
	getLayerKeyframeTiming,
	withKeyframeTiming,
} from './keyframe-ranges';
import {getEditorKeyframes} from './keyframes';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import type {EditorSelectionItem} from './selection';
import {getStudioSequencePropStatus} from './sequence-keyframe-timing';

type KeyframeFieldIdentity =
	| {readonly type: 'sequence'; readonly fieldKey: string}
	| {
			readonly type: 'effect';
			readonly effectIndex: number;
			readonly fieldKey: string;
	  };

type ResolvedKeyframeField = {
	readonly sequenceId: string;
	readonly identity: KeyframeFieldIdentity;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fileName: string;
	readonly schema: InteractivitySchema;
	readonly fieldType: KeyframeClipboardFieldType | null;
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly isCallback: boolean;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
};

const getKeyframeClipboardFieldType = ({
	schema,
	fieldKey,
}: {
	readonly schema: InteractivitySchema;
	readonly fieldKey: string;
}): KeyframeClipboardFieldType | null => {
	const field = Internals.getFlatSchemaWithAllKeys(schema)[fieldKey];
	if (!field) {
		return null;
	}

	return isKeyframeClipboardFieldType(field.type) ? field.type : null;
};

const getKeyframeFieldIdentity = (
	selection: EditorSelectionItem,
): KeyframeFieldIdentity | null => {
	if (selection.type === 'keyframe' || selection.type === 'easing') {
		return parseKeyframeFieldFromNodePath(selection.nodePathInfo.auxiliaryKeys);
	}

	if (selection.type === 'sequence-prop') {
		return {type: 'sequence', fieldKey: selection.key};
	}

	if (selection.type === 'sequence-effect-prop') {
		return {
			type: 'effect',
			effectIndex: selection.i,
			fieldKey: selection.key,
		};
	}

	return null;
};

const resolveKeyframeField = ({
	selection,
	tracks,
	propStatuses,
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
	readonly selection: EditorSelectionItem;
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): ResolvedKeyframeField | null => {
	if (
		selection.type !== 'keyframe' &&
		selection.type !== 'easing' &&
		selection.type !== 'sequence-prop' &&
		selection.type !== 'sequence-effect-prop'
	) {
		return null;
	}

	const identity = getKeyframeFieldIdentity(selection);
	if (identity === null) {
		return null;
	}

	const [track] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [selection.nodePathInfo],
	});
	if (!track || track.nodePathInfo === null) {
		return null;
	}

	const nodePath = track.nodePathInfo.sequenceSubscriptionKey;
	const timing = getLayerKeyframeTiming(track.sequence);
	if (identity.type === 'sequence') {
		if (!track.sequence.controls) {
			return null;
		}

		const sequencePropStatus = getStudioSequencePropStatus(
			propStatuses,
			nodePath,
			identity.fieldKey,
			timing,
		);
		if (
			!sequencePropStatus ||
			sequencePropStatus.status === 'computed' ||
			(sequencePropStatus.status === 'static' &&
				sequencePropStatus.canKeyframe === false)
		) {
			return null;
		}

		const {schema} = track.sequence.controls;
		return {
			sequenceId: track.sequence.id,
			identity,
			nodePath,
			fileName: nodePath.absolutePath,
			schema,
			fieldType: getKeyframeClipboardFieldType({
				schema,
				fieldKey: identity.fieldKey,
			}),
			propStatus: sequencePropStatus,
			isCallback: getKeyframeRanges(sequencePropStatus) === timing?.callback,
			keyframePlaybackRate: track.keyframePlaybackRate,
			keyframeDisplayOffset: track.keyframeDisplayOffset,
		};
	}

	const effect = getEffectItems(nodePath, track.sequence.effects)[
		identity.effectIndex
	]?.definition;
	const effectStatus = Internals.getEffectPropStatusesCtx({
		propStatuses: projectEffectPropStatuses(propStatuses, nodePath),
		nodePath,
		effectIndex: identity.effectIndex,
	});
	const effectPropStatus = withKeyframeTiming(
		effectStatus.type === 'can-update-effect'
			? (effectStatus.props?.[identity.fieldKey] ?? null)
			: null,
		timing,
	);
	if (!effect || !effectPropStatus || effectPropStatus.status === 'computed') {
		return null;
	}

	return {
		sequenceId: track.sequence.id,
		identity,
		nodePath,
		fileName: nodePath.absolutePath,
		schema: effect.schema,
		fieldType: getKeyframeClipboardFieldType({
			schema: effect.schema,
			fieldKey: identity.fieldKey,
		}),
		propStatus: effectPropStatus,
		isCallback: getKeyframeRanges(effectPropStatus) === timing?.callback,
		keyframePlaybackRate: track.keyframePlaybackRate,
		keyframeDisplayOffset: track.keyframeDisplayOffset,
	};
};

const areResolvedFieldsEqual = (
	first: ResolvedKeyframeField,
	second: ResolvedKeyframeField,
): boolean => {
	if (
		Internals.makeSequencePropsSubscriptionKey(first.nodePath) !==
		Internals.makeSequencePropsSubscriptionKey(second.nodePath)
	) {
		return false;
	}

	if (
		first.sequenceId !== second.sequenceId ||
		first.identity.type !== second.identity.type
	) {
		return false;
	}

	if (first.identity.fieldKey !== second.identity.fieldKey) {
		return false;
	}

	return (
		first.identity.type === 'sequence' ||
		(second.identity.type === 'effect' &&
			first.identity.effectIndex === second.identity.effectIndex)
	);
};

export const getKeyframeClipboardDataFromSelections = ({
	selections,
	tracks,
	propStatuses,
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
	readonly selections: readonly EditorSelectionItem[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): KeyframeClipboardData | null => {
	const keyframeSelections = selections.filter(
		(
			selection,
		): selection is Extract<EditorSelectionItem, {type: 'keyframe'}> =>
			selection.type === 'keyframe',
	);
	const easingSelections = selections.filter(
		(selection): selection is Extract<EditorSelectionItem, {type: 'easing'}> =>
			selection.type === 'easing',
	);
	if (
		keyframeSelections.length + easingSelections.length !==
		selections.length
	) {
		return null;
	}

	const resolvedFields = keyframeSelections.map((selection) => ({
		selection,
		resolved: resolveKeyframeField({
			selection,
			tracks,
			propStatuses,
			getEffectItems,
			projectEffectPropStatuses,
		}),
	}));
	const firstResolved = resolvedFields[0]?.resolved;
	if (
		firstResolved === null ||
		firstResolved === undefined ||
		resolvedFields.some(
			({resolved}) =>
				resolved === null || !areResolvedFieldsEqual(firstResolved, resolved),
		)
	) {
		return null;
	}

	const keyframedPropStatus = firstResolved.propStatus;
	if (keyframedPropStatus.status !== 'keyframed') {
		return null;
	}

	const projected = getEditorKeyframes({
		track: {
			keyframeDisplayOffset: firstResolved.keyframeDisplayOffset,
			keyframePlaybackRate: firstResolved.keyframePlaybackRate,
		},
		propStatus: keyframedPropStatus,
	});
	const selectedFrames = new Set(
		keyframeSelections.map((selection) => selection.frame),
	);
	const first = projected.findIndex((point) => selectedFrames.has(point.frame));
	if (first < 0) return null;
	const points = projected.slice(first, first + selectedFrames.size);
	if (
		points.length !== selectedFrames.size ||
		points.some((point) => !selectedFrames.has(point.frame))
	)
		return null;
	const segmentIndexes = points
		.slice(1)
		.map((point, index) =>
			getEasingSegmentIndex(points[index], point, first + index),
		);
	for (const selection of easingSelections) {
		const field = resolveKeyframeField({
			selection,
			tracks,
			propStatuses,
			getEffectItems,
			projectEffectPropStatuses,
		});
		if (
			!field ||
			!areResolvedFieldsEqual(firstResolved, field) ||
			!segmentIndexes.includes(selection.segmentIndex) ||
			!selectedFrames.has(selection.fromFrame) ||
			!selectedFrames.has(selection.toFrame)
		)
			return null;
	}

	return {
		type: 'keyframe',
		version: 1,
		remotionClipboard: 'keyframe',
		fieldType: firstResolved.fieldType,
		field: {
			type: firstResolved.identity.type,
			fieldKey: firstResolved.identity.fieldKey,
		},
		keyframes: points.map((point) => ({
			frameOffset: point.frame - points[0].frame,
			value: point.value,
		})),
		easing: segmentIndexes.map((index) =>
			index === null
				? LINEAR_KEYFRAME_EASING
				: (keyframedPropStatus.easing[index] ?? LINEAR_KEYFRAME_EASING),
		),
	};
};

export type PasteKeyframeTarget =
	| {
			readonly type: 'valid';
			readonly sequenceId: string;
			readonly fileName: string;
			readonly nodePath: SequencePropsSubscriptionKey;
			readonly fieldKey: string;
			readonly effectIndex: number | null;
			readonly isCallback: boolean;
			readonly callbackRanges: NonNullable<
				AddKeyframesRequest['paste']
			>['callbackRanges'];
			readonly keyframeDisplayOffset: number;
			readonly keyframePlaybackRate: number;
			readonly keyframes: readonly {
				readonly displayFrame: number;
				readonly value: unknown;
			}[];
			readonly easing: KeyframeClipboardData['easing'];
			readonly schema: InteractivitySchema;
	  }
	| {
			readonly type:
				| 'none'
				| 'multiple'
				| 'status-unknown'
				| 'uncopyable'
				| 'incompatible';
	  };

export const getPasteKeyframeTarget = ({
	selectedItems,
	payload,
	timelinePosition,
	tracks,
	propStatuses,
	getEffectItems,
	projectEffectPropStatuses,
}: EffectProjection & {
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly payload: KeyframeClipboardData;
	readonly timelinePosition: number;
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): PasteKeyframeTarget => {
	if (selectedItems.length === 0) {
		return {type: 'none'};
	}

	const resolvedSelectedItems: readonly EditorSelectionItem[] =
		selectedItems.length === 1 &&
		selectedItems[0]?.type === 'sequence' &&
		payload.field !== null &&
		payload.field.type === 'sequence'
			? [
					{
						type: 'sequence-prop',
						nodePathInfo: selectedItems[0].nodePathInfo,
						key: payload.field.fieldKey,
					},
				]
			: selectedItems;

	const selection = resolvedSelectedItems[0];
	if (!selection || getKeyframeFieldIdentity(selection) === null) {
		return {type: 'none'};
	}

	if (
		resolvedSelectedItems.some((item) =>
			isStatusUnknown(item, propStatuses, projectEffectPropStatuses),
		)
	) {
		return {type: 'status-unknown'};
	}

	const resolvedFields = resolvedSelectedItems.map((item) =>
		resolveKeyframeField({
			selection: item,
			tracks,
			propStatuses,
			getEffectItems,
			projectEffectPropStatuses,
		}),
	);
	const resolved = resolvedFields[0];
	if (resolved === null) {
		return {type: 'uncopyable'};
	}

	if (
		resolvedFields.some(
			(field) => field === null || !areResolvedFieldsEqual(resolved, field),
		)
	) {
		return {type: 'multiple'};
	}

	const keyframes = payload.keyframes.map((keyframe) => ({
		displayFrame: timelinePosition + keyframe.frameOffset,
		value: keyframe.value,
	}));
	if (keyframes.length === 0) {
		return {type: 'incompatible'};
	}

	if (resolved.fieldType !== payload.fieldType) {
		return {type: 'incompatible'};
	}

	const problem = getClipboardPasteProblem({
		field:
			Internals.getFlatSchemaWithAllKeys(resolved.schema)[
				resolved.identity.fieldKey
			] ?? null,
		propStatus: resolved.propStatus,
		values: payload.keyframes.map((keyframe) => keyframe.value),
		keyframed: true,
		insertedEasing: payload.easing,
	});
	if (problem !== null) {
		return {type: problem};
	}

	const ranges = getKeyframeRanges(resolved.propStatus)?.();
	const callbackRanges: {startIndex: number; frames: number[]}[] | null = ranges
		? []
		: null;
	if (ranges && callbackRanges && resolved.propStatus.status !== 'computed') {
		let lastSegment: number | null = null;
		for (const [index, point] of keyframes.entries()) {
			const position = getKeyframeAtDisplayFrameInRanges(
				point.displayFrame,
				ranges,
				resolved.propStatus,
			);
			if (!position) return {type: 'incompatible'};
			const {frame, segment} = position;
			if (segment.clockSegment !== lastSegment || segment.rate === 0) {
				callbackRanges.push({startIndex: index, frames: []});
				lastSegment = segment.clockSegment;
			}

			callbackRanges[callbackRanges.length - 1].frames.push(frame);
		}

		// Each loop occurrence writes to the same authored curve. Check that
		// overlapping runs prescribe the same points and outgoing easings.
		const values = new Map<number, unknown>();
		const edges = new Map<number, {end: number; easing: string}>();
		for (const run of callbackRanges) {
			for (const [i, frame] of run.frames.entries()) {
				const index = run.startIndex + i;
				if (values.has(frame) && values.get(frame) !== keyframes[index].value)
					return {type: 'incompatible'};
				values.set(frame, keyframes[index].value);
				const end = run.frames[i + 1];
				if (end === undefined) continue;
				const easing = JSON.stringify(payload.easing[index]);
				const previous = edges.get(frame);
				if (previous && (previous.end !== end || previous.easing !== easing))
					return {type: 'incompatible'};
				edges.set(frame, {end, easing});
			}
		}

		const frames = [...values.keys()].sort((a, b) => a - b);
		if (
			frames.some(
				(frame, i) =>
					edges.has(frame) && edges.get(frame)!.end !== frames[i + 1],
			)
		)
			return {type: 'incompatible'};
	}

	return {
		type: 'valid',
		isCallback: resolved.isCallback,
		callbackRanges,
		sequenceId: resolved.sequenceId,
		fileName: resolved.fileName,
		nodePath: resolved.nodePath,
		fieldKey: resolved.identity.fieldKey,
		keyframeDisplayOffset: resolved.keyframeDisplayOffset,
		keyframePlaybackRate: resolved.keyframePlaybackRate,
		effectIndex:
			resolved.identity.type === 'effect'
				? resolved.identity.effectIndex
				: null,
		keyframes,
		easing: payload.easing,
		schema: resolved.schema,
	};
};
