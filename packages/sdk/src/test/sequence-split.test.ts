import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatus,
	PropStatuses,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {getEditorSequenceActions, getEditorSequenceSplit} from '../index';
import {prepareSelectedSplits} from '../sequence-split';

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
const computed = 'Sequence timing props must be static numbers';

const refusals: {
	name: string;
	track: SplitInput['track'];
	frame: number;
	reason: string;
}[] = [
	{
		name: 'start',
		track,
		frame: 10,
		reason: 'Cannot split at the sequence start',
	},
	{
		name: 'before',
		track,
		frame: 9,
		reason: 'Cannot split at the sequence start',
	},
	{name: 'end', track, frame: 60, reason: 'Cannot split at the sequence end'},
	{name: 'after', track, frame: 61, reason: 'Cannot split at the sequence end'},
	{
		name: 'fraction',
		track,
		frame: 30.5,
		reason: 'Split frame must be an integer',
	},
	{name: 'NaN', track, frame: NaN, reason: 'Split frame must be an integer'},
	{
		name: 'start of a layer that begins before the composition',
		track: getTrack({from: -20}),
		frame: 0,
		reason: 'Cannot split at the sequence start',
	},
	{
		name: 'end of a layer that its parent cuts off',
		track: getTrack({from: 0}, {from: 10, duration: 20}),
		frame: 30,
		reason: 'Cannot split at the sequence end',
	},
	{
		name: '<Track>',
		track: getTrack({
			controls: makeControls('layer', 'dev.remotion.remotion.Track'),
		}),
		frame: 30,
		reason: 'Track containers cannot be split from the Studio',
	},
	{
		name: '<Series.Sequence>',
		track: getTrack({isInsideSeries: true}),
		frame: 30,
		reason: 'Series.Sequence clips cannot be split from source',
	},
	{
		name: 'loop',
		track: getTrack({
			loopDisplay: {numberOfTimes: 5, startOffset: 0, durationInFrames: 10},
		}),
		frame: 30,
		reason: 'Looping sequences cannot be split',
	},
	{
		name: 'no source',
		track: {...track, nodePathInfo: null},
		frame: 30,
		reason: 'Sequence has no editable source node',
	},
	{
		name: 'no controls',
		track: {...track, sequence: {...track.sequence, controls: null}},
		frame: 30,
		reason: 'Sequence has no editable source node',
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
		reason: 'Sequence does not expose timing traits that can be split',
	},
	{
		name: 'repeated element',
		track: {
			...track,
			nodePathInfo: {...nodePathInfo, numberOfSequencesWithThisNodePath: 2},
		},
		frame: 30,
		reason: 'Programmatically duplicated sequences cannot be split',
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
});

test('prepareSelectedSplits() sorts a selection into layers that can be split and skipped ones', () => {
	const tracks = getTracks([
		makeSequence('ready'),
		makeSequence('late', {from: 40}),
		makeSequence('loading'),
	]);
	const [ready, late, loading] = tracks.map((item) => item.nodePathInfo!);
	const missing = {
		...ready,
		sequenceSubscriptionKey: makeNodePath('missing'),
	};
	const otherInstance = {...ready, index: ready.index + 1};
	const propStatuses: PropStatuses = Object.fromEntries(
		[ready, late, missing].map((item) => [
			Internals.makeSequencePropsSubscriptionKey(item.sequenceSubscriptionKey),
			{
				canUpdate: true,
				props: {},
				effects: [],
				durationDependentKeyframes: null,
			},
		]),
	);
	const selections = [
		{type: 'guide' as const, guideId: 'guide'},
		...[ready, late, loading, missing, otherInstance].map((item) => ({
			type: 'sequence' as const,
			nodePathInfo: item,
		})),
	];
	const eligible = {nodePathInfo: ready, splitFrame: 30, expectedDuration: 20};
	const notFound = 'Could not find selected sequence';
	const skipped = [
		{nodePathInfo: late, reason: 'Cannot split at the sequence start'},
		{nodePathInfo: loading, reason: 'Waiting for sequence prop status'},
		{nodePathInfo: missing, reason: notFound},
		{nodePathInfo: otherInstance, reason: notFound},
	];

	expect(
		prepareSelectedSplits(
			{selections, tracks, propStatuses, splitFrame: 30},
			true,
		),
	).toEqual({eligible: [eligible], skipped});
	expect(
		prepareSelectedSplits(
			{selections, tracks, propStatuses: undefined, splitFrame: 30},
			false,
		),
	).toEqual({
		eligible: [eligible, {...eligible, nodePathInfo: loading}],
		skipped: skipped.filter(({nodePathInfo: item}) => item !== loading),
	});
});
