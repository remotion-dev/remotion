import {expect, test} from 'bun:test';
import {
	Internals,
	type InteractivitySchema,
	type CanUpdateSequencePropStatus,
	type CanUpdateSequencePropStatusKeyframed,
	type TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import {
	getEditorKeyframeSourceFrame,
	getEditorKeyframeToggle,
	getEditorPropValueAtFrame,
} from '../keyframes';

const makeSequence = ({
	id,
	parent,
	from,
}: {
	id: string;
	parent: string | null;
	from: number;
}): TSequence => ({
	controls: null,
	displayName: id,
	documentationLink: null,
	duration: 100,
	effects: [],
	effectRuntimeValues: null,
	from,
	sequencePlaybackRate: 1,
	playbackRateCurve: null,
	frozenFrame: null,
	getStack: () => null,
	id,
	isInsideSeries: false,
	loopDisplay: undefined,
	parent,
	postmountDisplay: null,
	premountDisplay: null,
	marker: null,
	refForOutline: null,
	showInTimeline: true,
	timelineOrder: null,
	trimBefore: null,
	type: 'sequence',
});

const nodePathInfo: SequenceNodePathInfo = {
	sequenceSubscriptionKey: {
		absolutePath: '/video.tsx',
		nodePath: [0],
		sequenceKeys: [],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys: [],
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: false,
};

// <Loop durationInFrames={6} times={1.5}><Video playbackRate={1} /></Loop>
const loopedVideoTrack = () => {
	const loop: TSequence = {
		...makeSequence({id: 'loop', parent: null, from: 0}),
		duration: 9,
		loopDisplay: {
			sourceDurationInFrames: 6,
			durationInFrames: 6,
			startOffset: 0,
			numberOfTimes: 1.5,
		},
	};
	const video = {
		...makeSequence({id: 'video', parent: loop.id, from: 0}),
		type: 'video',
		duration: 6,
		src: 'video.mp4',
		playbackRate: 1,
		mediaFrameAtSequenceZero: 0,
		startMediaFrom: 0,
		loopVolumeCurveBehavior: 'repeat',
		frozenMediaFrame: null,
		muted: false,
	} as TSequence;
	return createTimelineCalculator()({
		sequences: [loop, video],
		overrideIdsToNodePaths: {},
	}).tracks.find((track) => track.sequence.id === video.id)!;
};

const schema: InteractivitySchema = {
	...Internals.sequenceSchema,
	...Internals.sequenceVisualStyleSchema,
};

const staticStatus = (codeValue: number): CanUpdateSequencePropStatus => ({
	status: 'static',
	codeValue,
	keyframeDisplayOffsetAdjustment: null,
});

const frames = [0, 3, 5, 6, 7, 8, 9, 10];

test('a static frame-callback prop in a loop uses the clock of the callback', () => {
	const track = loopedVideoTrack();
	const propStatus = staticStatus(1);
	const field = {track, schema, key: 'playbackRate', propStatus};

	const sourceFrames = frames.map((frame) =>
		getEditorKeyframeSourceFrame({...field, frame}),
	);
	const toggleFrames = frames.map((frame) => {
		const {change} = getEditorKeyframeToggle({
			...field,
			frame,
			durationInFrames: 100,
			nodePathInfo,
			effectIndex: null,
		});
		return change?.operation.type === 'add' ? change.operation.frame : NaN;
	});

	// The first pass, the second pass, and the frames after the layer.
	expect(sourceFrames.slice(0, 6)).toEqual([0, 3, 5, 0, 1, 2]);
	expect(sourceFrames.slice(6).every(Number.isNaN)).toBe(true);
	expect(toggleFrames.slice(0, 6)).toEqual(sourceFrames.slice(0, 6));
	expect(toggleFrames.slice(6).every(Number.isNaN)).toBe(true);

	// Outside the layer, the value of the prop is not available either.
	expect(getEditorPropValueAtFrame({...field, frame: 7})).toBe(1);
	expect(getEditorPropValueAtFrame({...field, frame: 9})).toBeNull();
});

test('a static expression prop in a loop keeps the clock of the component', () => {
	const track = loopedVideoTrack();
	const propStatus = staticStatus(0.5);
	const field = {track, schema, key: 'style.opacity', propStatus};

	expect(
		frames.map((frame) => getEditorKeyframeSourceFrame({...field, frame})),
	).toEqual(frames);
	for (const frame of frames) {
		const {change} = getEditorKeyframeToggle({
			...field,
			frame,
			durationInFrames: 100,
			nodePathInfo,
			effectIndex: null,
		});
		expect(change?.operation).toMatchObject({type: 'add', frame});
	}
});

test('a keyframed frame-callback prop in a loop is unchanged by the schema', () => {
	const track = loopedVideoTrack();
	const propStatus: CanUpdateSequencePropStatusKeyframed = {
		status: 'keyframed',
		keyframeSyntax: 'frame-callback',
		interpolationFunction: 'interpolate',
		keyframeDisplayOffsetAdjustment: null,
		keyframes: [
			{frame: 0, value: 1},
			{frame: 3, value: 2},
		],
		easing: [{type: 'linear'}],
		clamping: {left: 'clamp', right: 'clamp'},
		posterize: undefined,
		output: undefined,
	};
	const withSchema = frames.map((frame) =>
		getEditorKeyframeSourceFrame({
			track,
			propStatus,
			frame,
			schema,
			key: 'playbackRate',
		}),
	);
	const withoutSchema = frames.map((frame) =>
		getEditorKeyframeSourceFrame({track, propStatus, frame}),
	);
	expect(withSchema.slice(0, 6)).toEqual([0, 3, 5, 0, 1, 2]);
	expect(withSchema.slice(6).every(Number.isNaN)).toBe(true);
	expect(withoutSchema.slice(0, 6)).toEqual(withSchema.slice(0, 6));
	expect(withoutSchema.slice(6).every(Number.isNaN)).toBe(true);
});

test('without the schema, a static prop keeps the previous conversion', () => {
	const track = loopedVideoTrack();
	const propStatus = staticStatus(1);
	expect(
		frames.map((frame) =>
			getEditorKeyframeSourceFrame({track, propStatus, frame}),
		),
	).toEqual(frames);
	// A track without its sequence has no callback clock.
	const {keyframeDisplayOffset, keyframePlaybackRate} = track;
	expect(
		getEditorKeyframeSourceFrame({
			track: {keyframeDisplayOffset, keyframePlaybackRate},
			propStatus,
			frame: 7,
			schema,
			key: 'playbackRate',
		}),
	).toBe(7);
});
