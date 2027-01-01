import {
	canEditEasingForInterpolationFunction,
	isInteractivitySchemaFieldHoldOnly,
	KEYFRAME_EASING_PRESETS,
	LINEAR_KEYFRAME_EASING,
} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	InteractivitySchemaField,
} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import type {
	EditorKeyframe,
	EditorKeyframeChange,
	EditorKeyframeEasing,
	EditorKeyframeOperation,
	EditorKeyframeTrack,
} from './keyframes';
import {getEditorKeyframes, getSchemaField} from './keyframes';

export type EditorKeyframeEasingPreset = {
	readonly id: string;
	readonly label: string;
	readonly easing: EditorKeyframeEasing;
};

/** The easing presets of the Remotion Studio, starting with linear. */
export const editorKeyframeEasingPresets: readonly EditorKeyframeEasingPreset[] =
	[
		{id: 'linear', label: 'Linear', easing: LINEAR_KEYFRAME_EASING},
		...KEYFRAME_EASING_PRESETS,
	];

/** The span between two adjacent keyframes of a prop, in composition frames. */
export type KeyframeSegment = {
	/** Indexes the `easing` of the prop; the segment after the first keyframe has index 0. */
	readonly segmentIndex: number;
	/** The composition frame of the keyframe that starts the segment. */
	readonly fromFrame: number;
	/** The composition frame of the keyframe that ends the segment. */
	readonly toFrame: number;
};

/** The segment between two adjacent keyframes of a prop, on the composition timeline. */
export type EditorKeyframeEasingSegment = KeyframeSegment & {
	/** The easing of the segment; linear when the source does not set one. */
	readonly easing: EditorKeyframeEasing;
};

/**
 * The index into the `easing` of the prop for two adjacent keyframes.
 * Callback keyframes are placed once per clock segment of the media, so
 * a pair across two clock segments has no easing and yields `null`.
 */
export const getEasingSegmentIndex = (
	left: {frame: number},
	right: {frame: number},
	index: number,
): number | null => {
	if (!('sourceIndex' in left) || typeof left.sourceIndex !== 'number')
		return index;
	return 'clockSegment' in left &&
		'clockSegment' in right &&
		left.clockSegment === right.clockSegment &&
		'sourceIndex' in right &&
		right.sourceIndex === left.sourceIndex + 1
		? left.sourceIndex
		: null;
};

/** Pairs adjacent keyframes into the segments between them. */
export const getKeyframeSegments = (
	keyframes: readonly EditorKeyframe[],
): KeyframeSegment[] => {
	return keyframes.flatMap((keyframe, index): KeyframeSegment[] => {
		const nextKeyframe = keyframes[index + 1];
		if (!nextKeyframe) {
			return [];
		}

		const segmentIndex = getEasingSegmentIndex(keyframe, nextKeyframe, index);
		if (segmentIndex === null) {
			return [];
		}

		return [
			{
				segmentIndex,
				fromFrame: keyframe.frame,
				toFrame: nextKeyframe.frame,
			},
		];
	});
};

/** The easing of a segment; linear when the source does not set one. */
export const getKeyframeSegmentEasing = (
	propStatus: CanUpdateSequencePropStatusKeyframed,
	segmentIndex: number,
): EditorKeyframeEasing =>
	propStatus.easing[segmentIndex] ?? LINEAR_KEYFRAME_EASING;

/**
 * Whether the easing between the keyframes of a prop can be edited. Boolean,
 * enum and integer fields hold their value until the next keyframe, and the
 * interpolation function must accept an easing.
 */
export const canEditKeyframeEasing = ({
	field,
	propStatus,
}: {
	readonly field: InteractivitySchemaField | undefined;
	readonly propStatus: CanUpdateSequencePropStatus | null | undefined;
}): boolean =>
	propStatus?.status === 'keyframed' &&
	!isInteractivitySchemaFieldHoldOnly(field) &&
	canEditEasingForInterpolationFunction(propStatus.interpolationFunction);

/**
 * The segments between the keyframes of a prop, placed on the composition
 * timeline. Empty when the easing of the prop cannot be edited.
 */
export const getEditorKeyframeEasingSegments = ({
	track,
	schema,
	key,
	propStatus,
}: {
	readonly track: EditorKeyframeTrack;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatus | null;
}): EditorKeyframeEasingSegment[] => {
	if (
		propStatus?.status !== 'keyframed' ||
		!canEditKeyframeEasing({field: getSchemaField(schema, key), propStatus})
	) {
		return [];
	}

	return getKeyframeSegments(getEditorKeyframes({track, propStatus})).map(
		(segment) => ({
			...segment,
			easing: getKeyframeSegmentEasing(propStatus, segment.segmentIndex),
		}),
	);
};

/** Why the easing of a segment cannot be read or changed. The application writes the text. */
export type TimelineKeyframeEasingReason =
	/** The prop has no keyframes in the source. */
	| 'not-keyframed'
	/** The field holds its value until the next keyframe, or the interpolation does not accept an easing. */
	| 'easing-not-editable'
	/** The prop has no segment with this index, for example because a keyframe was removed after the segment was selected. */
	| 'segment-not-found';

/** The easing of a segment, or why it cannot be edited. */
export type TimelineKeyframeEasingResult =
	| {
			readonly canEdit: true;
			/** The easing of the segment; linear when the source does not set one. */
			readonly easing: EditorKeyframeEasing;
	  }
	| {
			readonly canEdit: false;
			readonly reason: TimelineKeyframeEasingReason;
	  };

/**
 * The easing of the segment between two adjacent keyframes of a prop, or why
 * it cannot be edited.
 */
export const getTimelineKeyframeEasing = ({
	schema,
	key,
	propStatus,
	segmentIndex,
}: {
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatus | null;
	readonly segmentIndex: number;
}): TimelineKeyframeEasingResult => {
	if (propStatus?.status !== 'keyframed') {
		return {canEdit: false, reason: 'not-keyframed'};
	}

	if (
		!canEditKeyframeEasing({field: getSchemaField(schema, key), propStatus})
	) {
		return {canEdit: false, reason: 'easing-not-editable'};
	}

	if (
		!Number.isInteger(segmentIndex) ||
		segmentIndex < 0 ||
		segmentIndex >= propStatus.keyframes.length - 1
	) {
		return {canEdit: false, reason: 'segment-not-found'};
	}

	return {
		canEdit: true,
		easing: getKeyframeSegmentEasing(propStatus, segmentIndex),
	};
};

/** The change that sets the easing of a segment, or why it cannot be set. */
export type EditorKeyframeEasingChangeResult =
	| {
			readonly canEdit: true;
			readonly change: EditorKeyframeChange<
				Extract<EditorKeyframeOperation, {readonly type: 'easing'}>
			>;
	  }
	| {
			readonly canEdit: false;
			readonly reason: TimelineKeyframeEasingReason;
	  };

/**
 * The change that sets the easing of the segment between two adjacent
 * keyframes, or why the easing cannot be set.
 */
export const getEditorKeyframeEasingChange = ({
	nodePathInfo,
	effectIndex,
	schema,
	key,
	propStatus,
	segmentIndex,
	easing,
}: {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly effectIndex: number | null;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly segmentIndex: number;
	readonly easing: EditorKeyframeEasing;
}): EditorKeyframeEasingChangeResult => {
	const current = getTimelineKeyframeEasing({
		schema,
		key,
		propStatus,
		segmentIndex,
	});
	if (!current.canEdit) {
		return current;
	}

	return {
		canEdit: true,
		change: {
			nodePathInfo,
			effectIndex,
			key,
			schema,
			operation: {type: 'easing', segmentIndex, easing},
		},
	};
};
