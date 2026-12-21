import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusEasing,
	ExtrapolateType,
	InteractivitySchema,
	InteractivitySchemaField,
	InterpolateOutputOption,
} from 'remotion';
import {Internals} from 'remotion';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from './get-timeline-sequence-sort-key';
import {
	getKeyframeDisplayOffset,
	getKeyframeSourceFrame,
	getTimelineKeyframes,
} from './keyframe-frames';
import type {EditorKeyframeMove} from './keyframe-move';
import {
	getNextKeyframeDisplayFrame,
	getPreviousKeyframeDisplayFrame,
	hasKeyframeAtSourceFrame,
} from './keyframe-navigation';
import {
	getLayerKeyframeTiming,
	withKeyframeTiming,
	getStaticCallbackStatus,
} from './keyframe-ranges';
import {
	getEditorKeyframeValueAtSourceFrame,
	getEditorKeyframeValueToAdd,
	isEditorKeyframablePropStatus,
} from './keyframe-value';
import type {EditorOptimisticValue} from './optimistic-value';

/** The timing of a track that places its keyframes on the composition timeline. */
export type EditorKeyframeTrack =
	| EditorLayer
	| Pick<EditorLayer, 'keyframeDisplayOffset' | 'keyframePlaybackRate'>;

export const withTrackTiming = <T extends CanUpdateSequencePropStatus | null>(
	track: EditorKeyframeTrack,
	status: T,
): T =>
	'sequence' in track
		? withKeyframeTiming(status, getLayerKeyframeTiming(track.sequence))
		: status;

/** A keyframe of a prop, positioned in composition frames. */
export type EditorKeyframe = {
	readonly frame: number;
	readonly value: unknown;
};

/** The easing between two adjacent keyframes, as `interpolate()` accepts it. */
export type EditorKeyframeEasing = CanUpdateSequencePropStatusEasing;

/** The `extrapolateLeft` and `extrapolateRight` options of an interpolation. */
export type EditorKeyframeClamping = {
	readonly left: ExtrapolateType;
	readonly right: ExtrapolateType;
};

/**
 * An edit of the keyframes of one prop. The frames are in the clock of the
 * interpolation, as `updateNodeKeyframes()` from @remotion/codemods expects.
 */
export type EditorKeyframeOperation =
	| {
			/** Adds a keyframe, or replaces the value of the keyframe at `frame`. */
			readonly type: 'add';
			readonly frame: number;
			readonly value: unknown;
	  }
	| {
			readonly type: 'remove';
			readonly frame: number;
			/** The static value to write when the last keyframe is removed; `null` keeps the removed value. */
			readonly valueWhenLastKeyframeDeleted: unknown | null;
	  }
	| {
			readonly type: 'move';
			readonly moves: EditorKeyframeMove[];
	  }
	| {
			/** Sets the easing of the segment between two adjacent keyframes. */
			readonly type: 'easing';
			readonly segmentIndex: number;
			readonly easing: EditorKeyframeEasing;
	  }
	| {
			/** Writes the interpolation options. `undefined` leaves `clamping` and `output` unchanged and removes `posterize`. */
			readonly type: 'settings';
			readonly clamping: EditorKeyframeClamping | undefined;
			readonly posterize: number | undefined;
			readonly output: InterpolateOutputOption | undefined;
	  };

export type EditorKeyframeChange<
	Operation extends EditorKeyframeOperation = EditorKeyframeOperation,
> = {
	/** The registered source node of the sequence. */
	readonly nodePathInfo: SequenceNodePathInfo;
	/** The position in the `effects` array if `key` is a parameter of an effect, `null` for a prop of the element. */
	readonly effectIndex: number | null;
	/** The interactivity schema key in dot notation, e.g. `style.opacity`. */
	readonly key: string;
	/** The interactivity schema of the element or of the effect, for the codemods. */
	readonly schema: InteractivitySchema;
	readonly operation: Operation;
};

/** The keyframes of a prop, placed on the composition timeline. */
export const getEditorKeyframes = ({
	track,
	propStatus,
}: {
	readonly track: EditorKeyframeTrack;
	readonly propStatus: CanUpdateSequencePropStatus | null;
}): EditorKeyframe[] => {
	return getTimelineKeyframes(
		withTrackTiming(track, propStatus),
		track.keyframeDisplayOffset,
		track.keyframePlaybackRate,
	);
};

/** The schema field of a key in dot notation, including fields of enum variants. */
export const getSchemaField = (
	schema: InteractivitySchema,
	key: string,
): InteractivitySchemaField | undefined =>
	Internals.getFlatSchemaWithAllKeys(schema)[key];

// A static number written into a frame callback, such as `playbackRate={1}`,
// gets its keyframes in the clock of the callback once it is keyframed.
const withStaticCallbackTiming = <
	T extends CanUpdateSequencePropStatus | null,
>({
	track,
	schema,
	key,
	propStatus,
}: {
	readonly track: EditorKeyframeTrack;
	readonly schema: InteractivitySchema | null;
	readonly key: string | null;
	readonly propStatus: T;
}): T | ReturnType<typeof getStaticCallbackStatus> => {
	if (
		propStatus?.status !== 'static' ||
		schema === null ||
		key === null ||
		!('sequence' in track)
	) {
		return propStatus;
	}

	const field = getSchemaField(schema, key);
	const timing =
		field?.type === 'number' && field.keyframeSyntax === 'frame-callback'
			? getLayerKeyframeTiming(track.sequence)?.callback
			: null;
	return timing ? getStaticCallbackStatus(propStatus, timing) : propStatus;
};

/**
 * Converts a composition frame to the frame clock of the prop's
 * interpolation, in which keyframe operations are expressed.
 */
export const getEditorKeyframeSourceFrame = ({
	track,
	propStatus: givenStatus,
	frame,
	schema,
	key,
}: {
	readonly track: EditorKeyframeTrack;
	readonly propStatus: CanUpdateSequencePropStatus | null;
	readonly frame: number;
	/** The interactivity schema of the element or of the effect. With `key`, a static prop that is written into a frame callback gets the frame of the callback. */
	readonly schema?: InteractivitySchema | null;
	/** The interactivity schema key in dot notation, e.g. `playbackRate`. */
	readonly key?: string | null;
}): number => {
	const propStatus = withStaticCallbackTiming({
		track,
		schema: schema ?? null,
		key: key ?? null,
		propStatus: givenStatus,
	});

	if (
		!propStatus &&
		'sequence' in track &&
		track.sequence.timelineClock?.parent
	) {
		return track.sequence.timelineClock.parent.toLocal(frame);
	}

	return getKeyframeSourceFrame({
		displayFrame: frame,
		keyframeDisplayOffset: getKeyframeDisplayOffset({
			propStatus,
			keyframeDisplayOffset: track.keyframeDisplayOffset,
			keyframePlaybackRate: track.keyframePlaybackRate,
		}),
		keyframePlaybackRate: track.keyframePlaybackRate,
		propStatus: withTrackTiming(track, propStatus),
	});
};

/**
 * Sets the value of a keyframed prop at a frame of its source clock: replaces
 * the keyframe there, or adds one. The value is written as it is. `null` when
 * the prop is not keyframed.
 */
export const getEditorKeyframeValueChange = ({
	nodePathInfo,
	effectIndex,
	schema,
	key,
	propStatus,
	sourceFrame,
	value,
}: {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly effectIndex: number | null;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatus | null;
	readonly sourceFrame: number;
	readonly value: unknown;
}): EditorKeyframeChange<
	Extract<EditorKeyframeOperation, {readonly type: 'add'}>
> | null => {
	if (propStatus?.status !== 'keyframed') {
		return null;
	}

	return {
		nodePathInfo,
		effectIndex,
		key,
		schema,
		operation: {type: 'add', frame: sourceFrame, value},
	};
};

const getSchemaFieldDefault = (
	schema: InteractivitySchema,
	key: string,
): unknown => {
	const field = getSchemaField(schema, key);
	return field !== undefined && 'default' in field ? field.default : undefined;
};

/**
 * The value a prop has at a composition frame according to the source: the
 * code value of a static prop, the interpolated value of a keyframed prop,
 * or the schema default when the prop is not set. `null` for computed props.
 */
export const getEditorPropValueAtFrame = ({
	track,
	schema,
	key,
	propStatus,
	frame,
}: {
	readonly track: EditorKeyframeTrack;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly frame: number;
}): unknown | null => {
	const sourceFrame = getEditorKeyframeSourceFrame({track, propStatus, frame});
	if (!Number.isFinite(sourceFrame)) return null;
	return getEditorKeyframeValueAtSourceFrame({
		propStatus,
		sourceFrame,
		defaultValue: getSchemaFieldDefault(schema, key),
		dragOverrideValue: undefined,
	});
};

export type EditorKeyframeToggle = {
	/** Whether keyframes can be added to the prop. */
	readonly keyframable: boolean;
	/** Whether the prop has a keyframe at the frame. */
	readonly hasKeyframe: boolean;
	/** The composition frame of the closest keyframe before the frame, if any. */
	readonly previousFrame: number | null;
	/** The composition frame of the closest keyframe after the frame, if any. */
	readonly nextFrame: number | null;
	/**
	 * Removes the keyframe at the frame, or adds one with the value the prop
	 * has there. `null` when the prop cannot be keyframed.
	 */
	readonly change: EditorKeyframeChange | null;
};

/** Describes the keyframe button of a prop at a composition frame. */
export const getEditorKeyframeToggle = ({
	nodePathInfo,
	effectIndex,
	track,
	schema,
	key,
	propStatus: givenStatus,
	optimisticValue,
	defaultValue,
	frame,
	durationInFrames,
}: {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly effectIndex: number | null;
	readonly track: EditorKeyframeTrack;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatus;
	/** The value that the preview currently shows instead of the source. A new keyframe gets this value. */
	readonly optimisticValue: EditorOptimisticValue | null;
	/** The value of the prop when the source does not set it, for example the default of the active variant of an enum. With `null`, no keyframe is added. */
	readonly defaultValue: unknown | null;
	readonly frame: number;
	readonly durationInFrames: number;
}): EditorKeyframeToggle => {
	const sourceStatus =
		givenStatus.status === 'static' && givenStatus.codeValue === undefined
			? {...givenStatus, codeValue: defaultValue}
			: givenStatus;
	const propStatus = withStaticCallbackTiming({
		track,
		schema,
		key,
		propStatus: sourceStatus,
	});
	const keyframes = getEditorKeyframes({track, propStatus});
	const sourceFrame = getEditorKeyframeSourceFrame({track, propStatus, frame});
	const hasKeyframe =
		propStatus.status === 'keyframed' &&
		hasKeyframeAtSourceFrame(propStatus.keyframes, sourceFrame);
	const keyframable = isEditorKeyframablePropStatus({propStatus, schema, key});
	const base = {nodePathInfo, effectIndex, key, schema};

	let change: EditorKeyframeChange | null = null;
	if (hasKeyframe) {
		change = {
			...base,
			operation: {
				type: 'remove',
				frame: sourceFrame,
				valueWhenLastKeyframeDeleted: null,
			},
		};
	} else if (keyframable && Number.isFinite(sourceFrame)) {
		const value = getEditorKeyframeValueToAdd({
			propStatus,
			schema,
			key,
			sourceFrame,
			defaultValue: getSchemaFieldDefault(schema, key),
			dragOverrideValue: optimisticValue ?? undefined,
		});
		change =
			value === null
				? null
				: {...base, operation: {type: 'add', frame: sourceFrame, value}};
	}

	return {
		keyframable,
		hasKeyframe,
		previousFrame: getPreviousKeyframeDisplayFrame(
			keyframes,
			frame,
			durationInFrames,
		),
		nextFrame: getNextKeyframeDisplayFrame(keyframes, frame, durationInFrames),
		change,
	};
};
