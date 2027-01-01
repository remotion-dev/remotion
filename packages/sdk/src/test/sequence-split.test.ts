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

test('getEditorSequenceSplit() refuses exact edges of nested layers with playbackRate rounding (#14181)', () => {
	const cases = [
		{
			name: 'playbackRate 1.5, duration 5 at exact end (frame 12)',
			parent: {from: 2, sequencePlaybackRate: 1.5},
			child: {from: 10, duration: 5},
			refusedFrame: 12,
			reason: 'at-or-after-end' as const,
			allowedFrame: 11,
			expectedSourceFrame: 13.5,
		},
		{
			name: 'playbackRate 1.5, duration 2 at exact end (frame 10)',
			parent: {from: 2, sequencePlaybackRate: 1.5},
			child: {from: 10, duration: 2},
			refusedFrame: 10,
			reason: 'at-or-after-end' as const,
			allowedFrame: 9,
			expectedSourceFrame: 10.5,
		},
		{
			name: 'playbackRate 0.7, duration 21 at exact end (frame 30)',
			parent: {from: 0, sequencePlaybackRate: 0.7},
			child: {from: 0, duration: 21},
			refusedFrame: 30,
			reason: 'at-or-after-end' as const,
			allowedFrame: 29,
			expectedSourceFrame: 20.3,
		},
		{
			name: 'trimmed playbackRate 0.3 at exact end (frame 120)',
			parent: {
				from: 0,
				trimBefore: 5,
				sequencePlaybackRate: 0.3,
				duration: 200,
			},
			child: {from: 11, duration: 30},
			refusedFrame: 120,
			reason: 'at-or-after-end' as const,
			allowedFrame: 119,
			expectedSourceFrame: 40.7,
		},
		{
			name: 'trimmed playbackRate 0.9 at exact start (frame 30)',
			parent: {
				from: 0,
				trimBefore: 10,
				sequencePlaybackRate: 0.9,
				duration: 200,
			},
			child: {from: 37, duration: 10},
			refusedFrame: 30,
			reason: 'at-or-before-start' as const,
			allowedFrame: 31,
			expectedSourceFrame: 37.9,
		},
	];

	for (const c of cases) {
		const nestedTrack = getTrack(c.child, c.parent);
		expect(
			getEditorSequenceSplit({
				track: nestedTrack,
				propStatuses: {},
				frame: c.refusedFrame,
			}),
		).toEqual({canSplit: false, reason: c.reason});

		expect(
			getEditorSequenceSplit({
				track: nestedTrack,
				propStatuses: {},
				frame: c.allowedFrame,
			}),
		).toEqual({
			canSplit: true,
			sourceFrame: expect.closeTo(c.expectedSourceFrame, 8),
		});
	}

	// Two-level nested playback rates whose exact end lands on frame 22:
	// 2 + (3 + (5 + 4) / 1.5) / 0.45 = 2 + 9 / 0.45 = 22
	const deepTracks = getTracks([
		makeSequence('outer', {
			from: 2,
			duration: 200,
			sequencePlaybackRate: 0.45,
		}),
		makeSequence('middle', {
			parent: 'outer',
			from: 3,
			duration: 100,
			sequencePlaybackRate: 1.5,
		}),
		makeSequence('inner', {
			parent: 'middle',
			from: 5,
			duration: 4,
		}),
	]);
	const deepTrack = deepTracks.find(({sequence}) => sequence.id === 'inner')!;
	expect(
		getEditorSequenceSplit({
			track: deepTrack,
			propStatuses: {},
			frame: 22,
		}),
	).toEqual({canSplit: false, reason: 'at-or-after-end'});
	expect(
		getEditorSequenceSplit({
			track: deepTrack,
			propStatuses: {},
			frame: 21,
		}),
	).toEqual({
		canSplit: true,
		sourceFrame: expect.closeTo(5 + 4 - 0.675, 8),
	});

	// Large parent trim causing intermediate magnitude cancellation at exact start frame 40:
	// -100 + ((60 - 5000) + (5100 - 6)) / 1.1 = -100 + 154 / 1.1 = 40
	const largeTrimTracks = getTracks([
		makeSequence('outer', {
			from: -100,
			duration: 6000,
			trimBefore: 5000,
			sequencePlaybackRate: 1.1,
		}),
		makeSequence('middle', {
			parent: 'outer',
			from: 60,
			duration: 6000,
			trimBefore: 6,
		}),
		makeSequence('inner', {
			parent: 'middle',
			from: 5100,
			duration: 50,
		}),
	]);
	const largeTrimTrack = largeTrimTracks.find(
		({sequence}) => sequence.id === 'inner',
	)!;
	expect(
		getEditorSequenceSplit({
			track: largeTrimTrack,
			propStatuses: {},
			frame: 40,
		}),
	).toEqual({canSplit: false, reason: 'at-or-before-start'});
	expect(
		getEditorSequenceSplit({
			track: largeTrimTrack,
			propStatuses: {},
			frame: 41,
		}),
	).toEqual({
		canSplit: true,
		sourceFrame: expect.closeTo(5101.1, 8),
	});
});
