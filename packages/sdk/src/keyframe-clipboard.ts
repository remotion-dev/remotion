import type {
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
} from 'remotion';
import {getClipboardPasteProblem} from './clipboard-paste-check';
import {
	isAnyClipboardSourceUnknown,
	type ClipboardSource,
} from './clipboard-source-status';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {getEasingSegmentIndex} from './keyframe-easing';
import {getKeyframeAtDisplayFrameInRanges} from './keyframe-frames';
import {getKeyframeRanges, getLayerKeyframeTiming} from './keyframe-ranges';
import {getEditorKeyframes} from './keyframes';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {readClipboardField} from './read-clipboard-field';
import type {EditorSelectionItem} from './selection';
import type {TimelinePaste} from './timeline-clipboard';

type KeyframesPaste = Extract<TimelinePaste, {type: 'keyframes'}>;

type KeyframeFieldIdentity = NonNullable<
	ReturnType<typeof parseKeyframeFieldFromNodePath>
>;

type ResolvedKeyframeField = {
	readonly layer: EditorLayer;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly identity: KeyframeFieldIdentity;
	readonly schema: InteractivitySchema;
	readonly fieldType: KeyframeClipboardFieldType | null;
	readonly propStatus: CanUpdateSequencePropStatus;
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

const resolveKeyframeField = (
	source: ClipboardSource,
	selection: EditorSelectionItem,
): ResolvedKeyframeField | null => {
	const identity = getKeyframeFieldIdentity(selection);
	if (selection.type === 'guide' || identity === null) {
		return null;
	}

	const field = readClipboardField(source, selection, identity);
	if (!field) {
		return null;
	}

	const {layer, nodePathInfo, schema, propStatus} = field;
	if (
		!propStatus ||
		propStatus.status === 'computed' ||
		(identity.type === 'sequence' &&
			propStatus.status === 'static' &&
			propStatus.canKeyframe === false)
	) {
		return null;
	}

	return {
		layer,
		nodePathInfo,
		identity,
		schema,
		fieldType: getKeyframeClipboardFieldType({
			schema,
			fieldKey: identity.fieldKey,
		}),
		propStatus,
	};
};

const areResolvedFieldsEqual = (
	first: ResolvedKeyframeField,
	second: ResolvedKeyframeField,
): boolean => {
	if (
		Internals.makeSequencePropsSubscriptionKey(
			first.nodePathInfo.sequenceSubscriptionKey,
		) !==
		Internals.makeSequencePropsSubscriptionKey(
			second.nodePathInfo.sequenceSubscriptionKey,
		)
	) {
		return false;
	}

	if (
		first.layer.sequence.id !== second.layer.sequence.id ||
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

export const getKeyframeClipboardData = (
	source: ClipboardSource,
	selections: readonly EditorSelectionItem[],
): KeyframeClipboardData | null => {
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
	const resolvedFields = keyframeSelections.map((selection) =>
		resolveKeyframeField(source, selection),
	);
	const firstResolved = resolvedFields[0];
	if (
		firstResolved === null ||
		firstResolved === undefined ||
		resolvedFields.some(
			(resolved) =>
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
			keyframeDisplayOffset: firstResolved.layer.keyframeDisplayOffset,
			keyframePlaybackRate: firstResolved.layer.keyframePlaybackRate,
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
		const field = resolveKeyframeField(source, selection);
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

const refuse = (
	reason: Extract<KeyframesPaste, {canPaste: false}>['reason'],
): KeyframesPaste => ({canPaste: false, type: 'keyframes', reason});

export const getKeyframesPaste = (
	source: ClipboardSource,
	payload: KeyframeClipboardData,
	selectedItems: readonly EditorSelectionItem[],
	playheadFrame: number,
): KeyframesPaste => {
	if (selectedItems.length === 0) {
		return refuse('nothing-selected');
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
		return refuse('nothing-selected');
	}

	if (isAnyClipboardSourceUnknown(source, resolvedSelectedItems)) {
		return refuse('source-unknown');
	}

	const resolvedFields = resolvedSelectedItems.map((item) =>
		resolveKeyframeField(source, item),
	);
	const resolved = resolvedFields[0];
	if (resolved === null) {
		return refuse('not-editable');
	}

	if (
		resolvedFields.some(
			(field) => field === null || !areResolvedFieldsEqual(resolved, field),
		)
	) {
		return refuse('multiple-props');
	}

	const keyframes = payload.keyframes.map((keyframe) => ({
		displayFrame: playheadFrame + keyframe.frameOffset,
		value: keyframe.value,
	}));
	if (keyframes.length === 0) {
		return refuse('incompatible');
	}

	if (resolved.fieldType !== payload.fieldType) {
		return refuse('incompatible');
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
		return refuse(problem === 'uncopyable' ? 'not-editable' : problem);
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
			if (!position) return refuse('incompatible');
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
					return refuse('incompatible');
				values.set(frame, keyframes[index].value);
				const end = run.frames[i + 1];
				if (end === undefined) continue;
				const easing = JSON.stringify(payload.easing[index]);
				const previous = edges.get(frame);
				if (previous && (previous.end !== end || previous.easing !== easing))
					return refuse('incompatible');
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
			return refuse('incompatible');
	}

	const {layer, nodePathInfo, identity, schema, propStatus} = resolved;
	const isCallback =
		getKeyframeRanges(propStatus) ===
		getLayerKeyframeTiming(layer.sequence)?.callback;
	return {
		canPaste: true,
		type: 'keyframes',
		changes: (callbackRanges ?? [{startIndex: 0, frames: null}]).map(
			({startIndex, frames}) => {
				const points = keyframes.slice(
					startIndex,
					frames === null ? undefined : startIndex + frames.length,
				);
				return {
					nodePathInfo,
					effectIndex: identity.type === 'effect' ? identity.effectIndex : null,
					key: identity.fieldKey,
					schema,
					operation: {
						type: 'paste',
						isCallback,
						callbackFrames: frames,
						keyframes: points,
						keyframeDisplayOffset: layer.keyframeDisplayOffset,
						keyframePlaybackRate: layer.keyframePlaybackRate,
						easing: payload.easing.slice(
							startIndex,
							startIndex + points.length - 1,
						),
					},
				};
			},
		),
	};
};
