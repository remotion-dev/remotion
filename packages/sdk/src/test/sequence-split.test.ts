import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatus,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	getEditorSequenceActions,
	getEditorSequenceSplit,
	type EditorSequenceSplitReason,
} from '../index';

type SplitInput = Parameters<typeof getEditorSequenceSplit>[0];

const makeControls = (
	id: string,
	componentIdentity: string | null = null,
): TSequence['controls'] => ({
	schema: {},
	runtimeValues: {
		getSnapshot: () => ({}),
		subscribe: () => () => undefined,
	},
	videoConfigValues: null,
	overrideId: id,
	supportsEffects: true,
	componentIdentity,
	componentName: '<Sequence>',
});

const makeSequence = (
	id: string,
	overrides: Partial<TSequence> = {},
): TSequence =>
	({
		controls: makeControls(id),
		displayName: id,
		documentationLink: null,
		duration: 50,
		effects: [],
		effectRuntimeValues: null,
		from: 10,
		sequencePlaybackRate: 1,
		playbackRateCurve: null,
		frozenFrame: null,
		getStack: () => null,
		id,
		isInsideSeries: false,
		loopDisplay: undefined,
		parent: null,
		postmountDisplay: null,
		premountDisplay: null,
		marker: null,
		refForOutline: null,
		showInTimeline: true,
		timelineOrder: null,
		trimBefore: null,
		type: 'sequence',
		...overrides,
	}) as TSequence;

const makeNodePath = (id: string): SequencePropsSubscriptionKey => ({
	absolutePath: '/tmp/Comp.tsx',
	nodePath: ['body', id],
	sequenceKeys: ['from', 'durationInFrames', 'trimBefore', 'playbackRate'],
	effectKeys: [],
	videoConfigValues: null,
});

const getTracks = (
	sequences: TSequence[],
	nodePaths: Record<string, SequencePropsSubscriptionKey> = Object.fromEntries(
		sequences.map(({id}) => [id, makeNodePath(id)]),
	),
) =>
	createTimelineCalculator()({sequences, overrideIdsToNodePaths: nodePaths})
		.tracks;

const getTrack = (
	overrides: Partial<TSequence> = {},
	parent: Partial<TSequence> | null = null,
) =>
	getTracks([
		...(parent ? [makeSequence('parent', {duration: 100, ...parent})] : []),
		makeSequence('layer', {
			...(parent ? {parent: 'parent'} : {}),
			...overrides,
		}),
	]).find(({sequence}) => sequence.id === 'layer')!;

const staticValue = (codeValue: unknown): CanUpdateSequencePropStatus => ({
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue,
});

const track = getTrack();

test.each([
	{name: 'plain', track: getTrack(), frame: 30, sourceFrame: 30},
	{name: 'first frame', track: getTrack(), frame: 11, sourceFrame: 11},
	{name: 'last frame', track: getTrack(), frame: 59, sourceFrame: 59},
	{
		name: 'another component with timing props',
		track: getTrack({
			controls: makeControls('layer', 'dev.remotion.remotion.Solid'),
		}),
		frame: 30,
		sourceFrame: 30,
	},
	{
		name: 'endless',
		track: getTrack({duration: Infinity}),
		frame: 5000,
		sourceFrame: 5000,
	},
	{
		name: 'starts before the composition',
		track: getTrack({from: -20}),
		frame: 1,
		sourceFrame: 1,
	},
	{
		name: 'own trim and playback rate do not change the frame',
		track: getTrack({trimBefore: 15, sequencePlaybackRate: 2}),
		frame: 30,
		sourceFrame: 30,
	},
	{
		name: 'nested in a faster parent',
		track: getTrack({from: 0}, {from: 10, sequencePlaybackRate: 2}),
		frame: 25,
		sourceFrame: 30,
	},
	{
		name: 'nested in a trimmed parent, between two source frames',
		track: getTrack(
			{from: 4},
			{from: 20, trimBefore: 5, sequencePlaybackRate: 1.5},
		),
		frame: 31,
		sourceFrame: 21.5,
	},
	{
		name: 'a third of a frame is not rounded',
		track: getTrack({from: 1}, {from: 10, sequencePlaybackRate: 1 / 3}),
		frame: 17,
		sourceFrame: 7 / 3,
	},
	{
		name: 'nested in a trimmed parent with a speed ramp',
		track: getTrack(
			{from: 4},
			{
				from: 10,
				trimBefore: 5,
				playbackRateCurve: {
					rate: (frame) => (frame < 10 ? 0.5 : 1.5),
					behavior: 'repeat',
				},
			},
		),
		frame: 27,
		sourceFrame: 20.5,
	},
])(
	'getEditorSequenceSplit() returns the source frame: $name',
	({track: splitTrack, frame, sourceFrame}) => {
		expect(
			getEditorSequenceSplit({track: splitTrack, propStatuses: {}, frame}),
		).toEqual({
			canSplit: true,
			sourceFrame: expect.closeTo(sourceFrame, 8),
		});
	},
);

const nodePathInfo = track.nodePathInfo!;
const computed = 'timing-props-not-static';

const refusals: {
	name: string;
	track: SplitInput['track'];
	frame: number;
	reason: EditorSequenceSplitReason;
}[] = [
	{
		name: 'start',
		track,
		frame: 10,
		reason: 'at-or-before-start',
	},
	{
		name: 'before',
		track,
		frame: 9,
		reason: 'at-or-before-start',
	},
	{name: 'end', track, frame: 60, reason: 'at-or-after-end'},
	{name: 'after', track, frame: 61, reason: 'at-or-after-end'},
	{
		name: 'fraction',
		track,
		frame: 30.5,
		reason: 'frame-not-an-integer',
	},
	{name: 'NaN', track, frame: NaN, reason: 'frame-not-an-integer'},
	{
		name: 'start of a layer that begins before the composition',
		track: getTrack({from: -20}),
		frame: 0,
		reason: 'at-or-before-start',
	},
	{
		name: 'end of a layer that its parent cuts off',
		track: getTrack({from: 0}, {from: 10, duration: 20}),
		frame: 30,
		reason: 'at-or-after-end',
	},
	{
		name: '<Track>',
		track: getTrack({
			controls: makeControls('layer', 'dev.remotion.remotion.Track'),
		}),
		frame: 30,
		reason: 'track-container',
	},
	{
		name: '<Series.Sequence>',
		track: getTrack({isInsideSeries: true}),
		frame: 30,
		reason: 'inside-series',
	},
	{
		name: 'loop',
		track: getTrack({
			loopDisplay: {
				numberOfTimes: 5,
				startOffset: 0,
				durationInFrames: 10,
				sourceDurationInFrames: 10,
			},
		}),
		frame: 30,
		reason: 'looped',
	},
	{
		name: 'no source',
		track: {...track, nodePathInfo: null},
		frame: 30,
		reason: 'not-linked-to-source',
	},
	{
		name: 'no controls',
		track: {...track, sequence: {...track.sequence, controls: null}},
		frame: 30,
		reason: 'not-linked-to-source',
	},
	{
		name: 'no `from` prop in the schema',
		track: {
			...track,
			nodePathInfo: {
				...nodePathInfo,
				sequenceSubscriptionKey: {
					...nodePathInfo.sequenceSubscriptionKey,
					sequenceKeys: ['durationInFrames', 'trimBefore'],
				},
			},
		},
		frame: 30,
		reason: 'no-timing-props',
	},
	{
		name: 'repeated element',
		track: {
			...track,
			nodePathInfo: {...nodePathInfo, numberOfSequencesWithThisNodePath: 2},
		},
		frame: 30,
		reason: 'repeated-element',
	},
];

test.each(refusals)(
	'getEditorSequenceSplit() refuses: $name',
	({track: refusedTrack, frame, reason}) => {
		expect(
			getEditorSequenceSplit({track: refusedTrack, propStatuses: {}, frame}),
		).toEqual({canSplit: false, reason});
	},
);

const timingProps: {
	name: string;
	propStatuses: SplitInput['propStatuses'];
	canSplit: boolean;
}[] = [
	{name: 'unknown', propStatuses: null, canSplit: false},
	{
		name: 'not set',
		propStatuses: {from: staticValue(undefined)},
		canSplit: true,
	},
	{
		name: 'all static',
		propStatuses: {
			from: staticValue(10),
			durationInFrames: staticValue(50),
			trimBefore: staticValue(0),
			playbackRate: staticValue(1),
		},
		canSplit: true,
	},
	...(['from', 'durationInFrames', 'trimBefore', 'playbackRate'] as const).map(
		(key) => ({
			name: `computed ${key}`,
			propStatuses: {[key]: {status: 'computed' as const}},
			canSplit: false,
		}),
	),
	{name: 'string', propStatuses: {from: staticValue('10')}, canSplit: false},
	{
		name: 'other prop is computed',
		propStatuses: {opacity: {status: 'computed' as const}},
		canSplit: true,
	},
];

test.each(timingProps)(
	'getEditorSequenceSplit() checks the timing props: $name',
	({propStatuses, canSplit}) => {
		expect(getEditorSequenceSplit({track, propStatuses, frame: 30})).toEqual(
			canSplit
				? {canSplit: true, sourceFrame: 30}
				: {canSplit: false, reason: computed},
		);
		expect(getEditorSequenceActions({track, propStatuses}).canSplit).toBe(
			canSplit,
		);
	},
);

test('getEditorSequenceSplit() only needs data that a MessagePort can send', () => {
	const {getStack: _getStack, controls, ...sequence} = track.sequence;
	const {runtimeValues: _runtimeValues, ...sentControls} = controls!;
	const sent = structuredClone({
		...track,
		sequence: {...sequence, controls: sentControls},
	}) as unknown as typeof track;

	expect(
		structuredClone(
			getEditorSequenceSplit({track: sent, propStatuses: {}, frame: 30}),
		),
	).toEqual({canSplit: true, sourceFrame: 30});
	expect(
		structuredClone(
			getEditorSequenceSplit({track: sent, propStatuses: {}, frame: 10}),
		),
	).toEqual({canSplit: false, reason: 'at-or-before-start'});
});

test('getEditorSequenceSplit() refuses exact start and end frames under nested playback rates despite floating-point drift', () => {
	// Outer(from=2, rate=1.5) > Inner(from=10, dur=5): ends at 2 + 15 / 1.5 = 12
	const innerDur5 = getTrack(
		{from: 10, duration: 5},
		{from: 2, sequencePlaybackRate: 1.5},
	);
	expect(
		getEditorSequenceSplit({
			track: innerDur5,
			propStatuses: {from: staticValue(10), durationInFrames: staticValue(5)},
			frame: 12,
		}),
	).toEqual({canSplit: false, reason: 'at-or-after-end'});
	expect(
		getEditorSequenceSplit({
			track: innerDur5,
			propStatuses: {from: staticValue(10), durationInFrames: staticValue(5)},
			frame: 11,
		}),
	).toEqual({canSplit: true, sourceFrame: 13.5});

	// Outer(from=2, rate=1.5) > Inner(from=10, dur=2): ends at 2 + 12 / 1.5 = 10
	const innerDur2 = getTrack(
		{from: 10, duration: 2},
		{from: 2, sequencePlaybackRate: 1.5},
	);
	expect(
		getEditorSequenceSplit({
			track: innerDur2,
			propStatuses: {from: staticValue(10), durationInFrames: staticValue(2)},
			frame: 10,
		}),
	).toEqual({canSplit: false, reason: 'at-or-after-end'});

	// Outer(from=0, rate=1/3) > Inner(from=0, dur=5, rate=1.5):
	// (5 / 1.5) / (1 / 3) = 10.000000000000002 in IEEE-754, true end is 10
	const innerSlowParentFastChild = getTrack(
		{from: 0, duration: 5 / 1.5, sequencePlaybackRate: 1.5},
		{from: 0, sequencePlaybackRate: 1 / 3},
	);
	expect(
		getEditorSequenceSplit({
			track: innerSlowParentFastChild,
			propStatuses: {},
			frame: 10,
		}),
	).toEqual({canSplit: false, reason: 'at-or-after-end'});
	expect(
		getEditorSequenceSplit({
			track: innerSlowParentFastChild,
			propStatuses: {
				from: staticValue(0),
				durationInFrames: staticValue(5),
				playbackRate: staticValue(1.5),
			},
			frame: 10,
		}),
	).toEqual({canSplit: false, reason: 'at-or-after-end'});

	// Outer(from=0, trimBefore=1, rate=1.5) > Inner(from=13, dur=5):
	// true start is (13 - 1) / 1.5 = 8
	const innerTrimmedParentStart = getTrack(
		{from: 13, duration: 5},
		{from: 0, trimBefore: 1, sequencePlaybackRate: 1.5},
	);
	expect(
		getEditorSequenceSplit({
			track: innerTrimmedParentStart,
			propStatuses: {},
			frame: 8,
		}),
	).toEqual({canSplit: false, reason: 'at-or-before-start'});

	// Outer(from=0, rate=0.3) > Mid(from=0, rate=0.75) > Inner(from=0, dur=3, rate=1/3):
	// true end is (3 / (1/3)) / 0.75 / 0.3 = 40
	const twoParentTrack = getTracks([
		makeSequence('outer', {from: 0, duration: 300, sequencePlaybackRate: 0.3}),
		makeSequence('mid', {
			parent: 'outer',
			from: 0,
			duration: 300,
			sequencePlaybackRate: 0.75,
		}),
		makeSequence('layer', {
			parent: 'mid',
			from: 0,
			duration: 3 / (1 / 3),
			sequencePlaybackRate: 1 / 3,
		}),
	]).find(({sequence}) => sequence.id === 'layer')!;
	expect(
		getEditorSequenceSplit({
			track: twoParentTrack,
			propStatuses: {},
			frame: 40,
		}),
	).toEqual({canSplit: false, reason: 'at-or-after-end'});
});
