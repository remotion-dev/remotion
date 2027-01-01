import {expect, test} from 'bun:test';
import {EditorInternals} from '@remotion/sdk';
import type {
	CanUpdateSequencePropStatus,
	PropStatuses,
	SequenceNodePath,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {
	prepareSelectedSplits,
	splitSelectedTimelineItems,
} from '../components/Timeline/split-selected-timeline-item';
import type {SequenceNodePathInfo} from '../helpers/get-timeline-sequence-sort-key';
import {makeRuntimeValueStore} from './make-runtime-value-store';

const makeKey = (nodePath: SequenceNodePath): SequencePropsSubscriptionKey => ({
	absolutePath: '/tmp/Comp.tsx',
	nodePath,
	sequenceKeys: ['from', 'durationInFrames', 'trimBefore'],
	effectKeys: [],
	videoConfigValues: null,
});

const makeNodePathInfo = (
	nodePath: SequenceNodePath,
	numberOfSequencesWithThisNodePath = 1,
): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: makeKey(nodePath),
	auxiliaryKeys: [],
	index: 0,
	numberOfSequencesWithThisNodePath,
	supportsEffects: true,
});

const makeSequence = (
	overrides: Partial<TSequence> = {},
	overrideId = 'override',
): TSequence =>
	({
		from: 10,
		trimBefore: null,
		duration: 50,
		id: 'sequence',
		displayName: 'Sequence',
		documentationLink: null,
		parent: null,
		showInTimeline: true,
		loopDisplay: undefined,
		getStack: () => null,
		premountDisplay: null,
		postmountDisplay: null,
		controls: {
			schema: {},
			runtimeValues: makeRuntimeValueStore({}),
			overrideId,
			supportsEffects: true,
			componentIdentity: null,
			componentName: 'Sequence',
		},
		marker: null,
		refForOutline: null,
		effects: [],
		effectRuntimeValues: null,
		isInsideSeries: false,
		sequencePlaybackRate: 1,
		playbackRateCurve: null,
		frozenFrame: null,
		type: 'sequence',
		...overrides,
	}) as unknown as TSequence;

const staticNumber = (value: number): CanUpdateSequencePropStatus => ({
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue: value,
});

test('splitSelectedTimelineItems splits the selected sequence at the playhead', async () => {
	const nodePathInfo = makeNodePathInfo(['body', 0]);
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(
			nodePathInfo.sequenceSubscriptionKey,
		)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				from: staticNumber(10),
				durationInFrames: staticNumber(50),
				trimBefore: staticNumber(0),
			},
			effects: [],
		},
	} satisfies PropStatuses;
	const splitCalls: {nodePathInfo: SequenceNodePathInfo; splitFrame: number}[] =
		[];

	const calculate = EditorInternals.createTimelineCalculator();
	const result = await splitSelectedTimelineItems({
		selections: [{type: 'sequence', nodePathInfo}],
		tracks: calculate({
			sequences: [makeSequence()],
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses,
		splitFrame: 30,
		splitSequences: ({sequences: splitSequences}) => {
			splitCalls.push(...splitSequences);
			return Promise.resolve(true);
		},
	});

	expect(result).toBe(true);
	expect(splitCalls).toEqual([{nodePathInfo, splitFrame: 30}]);
});

test('splitSelectedTimelineItems batches multiple selected clips', async () => {
	const first = makeNodePathInfo(['body', 0]);
	const second = makeNodePathInfo(['body', 1]);
	const firstSequence = makeSequence();
	const secondSequence = makeSequence(
		{id: 'second-sequence'},
		'second-override',
	);
	const splitCalls: {nodePathInfo: SequenceNodePathInfo; splitFrame: number}[] =
		[];

	const calculate = EditorInternals.createTimelineCalculator();
	const result = await splitSelectedTimelineItems({
		selections: [
			{type: 'sequence', nodePathInfo: first},
			{type: 'sequence', nodePathInfo: second},
		],
		tracks: calculate({
			sequences: [firstSequence, secondSequence],
			overrideIdsToNodePaths: {
				override: first.sequenceSubscriptionKey,
				'second-override': second.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: undefined,
		splitFrame: 30,
		splitSequences: ({sequences}) => {
			splitCalls.push(...sequences);
			return Promise.resolve(true);
		},
	});

	expect(result).toBe(true);
	expect(splitCalls).toEqual([
		{nodePathInfo: first, splitFrame: 30},
		{nodePathInfo: second, splitFrame: 30},
	]);
});

test('splitSelectedTimelineItems skips ineligible clips and reports the partial split', async () => {
	const eligible = makeNodePathInfo(['body', 0]);
	const ineligible = makeNodePathInfo(['body', 1]);
	const ineligibleSequence = makeSequence(
		{from: 40, id: 'ineligible-sequence'},
		'ineligible-override',
	);
	const splitCalls: {nodePathInfo: SequenceNodePathInfo; splitFrame: number}[] =
		[];
	const notifications: string[] = [];

	const calculate = EditorInternals.createTimelineCalculator();
	const result = await splitSelectedTimelineItems({
		selections: [
			{type: 'sequence', nodePathInfo: eligible},
			{type: 'sequence', nodePathInfo: ineligible},
		],
		tracks: calculate({
			sequences: [makeSequence(), ineligibleSequence],
			overrideIdsToNodePaths: {
				override: eligible.sequenceSubscriptionKey,
				'ineligible-override': ineligible.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: undefined,
		splitFrame: 30,
		splitSequences: ({sequences}) => {
			splitCalls.push(...sequences);
			return Promise.resolve(true);
		},
		notify: (message) => notifications.push(message),
	});

	expect(result).toBe(true);
	expect(splitCalls).toEqual([{nodePathInfo: eligible, splitFrame: 30}]);
	expect(notifications).toEqual([
		'Split 1 clip. Skipped 1 clip that could not be split.',
	]);
});

test('prepareSelectedSplits() sorts a selection into layers that can be split and skipped ones', () => {
	const {tracks} = EditorInternals.createTimelineCalculator()({
		sequences: [
			makeSequence({id: 'ready'}, 'ready'),
			makeSequence({id: 'late', from: 40}, 'late'),
			makeSequence({id: 'loading'}, 'loading'),
		],
		overrideIdsToNodePaths: {
			ready: makeKey(['body', 'ready']),
			late: makeKey(['body', 'late']),
			loading: makeKey(['body', 'loading']),
		},
	});
	const [ready, late, loading] = tracks.map((item) => item.nodePathInfo!);
	const missing = {
		...ready,
		sequenceSubscriptionKey: makeKey(['body', 'missing']),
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
				effectsSource: 'editable',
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

test.each<{
	reason: string;
	hasControls: boolean;
	sequenceKeys: string[];
	splitFrame: number;
}>([
	{
		reason: 'Split frame must be an integer',
		hasControls: true,
		sequenceKeys: ['from', 'durationInFrames', 'trimBefore'],
		splitFrame: 30.5,
	},
	{
		reason: 'Sequence has no editable source node',
		hasControls: false,
		sequenceKeys: ['from', 'durationInFrames', 'trimBefore'],
		splitFrame: 30,
	},
	{
		reason: 'Sequence does not expose timing traits that can be split',
		hasControls: true,
		sequenceKeys: ['durationInFrames', 'trimBefore'],
		splitFrame: 30,
	},
])(
	'splitSelectedTimelineItems reports: $reason',
	async ({reason, hasControls, sequenceKeys, splitFrame}) => {
		const [track] = EditorInternals.createTimelineCalculator()({
			sequences: [makeSequence()],
			overrideIdsToNodePaths: {
				override: {...makeKey(['body', 0]), sequenceKeys},
			},
		}).tracks;
		const notifications: string[] = [];

		const result = await splitSelectedTimelineItems({
			selections: [{type: 'sequence', nodePathInfo: track.nodePathInfo!}],
			tracks: [
				{
					...track,
					sequence: {
						...track.sequence,
						controls: hasControls ? track.sequence.controls : null,
					},
				},
			],
			propStatuses: undefined,
			splitFrame,
			splitSequences: () => Promise.resolve(true),
			notify: (message) => notifications.push(message),
		});

		expect(result).toBe(false);
		expect(notifications).toEqual([reason]);
	},
);

test('a split at the playhead follows the trimmed parent ramp and keeps fractional frames', async () => {
	const nodePathInfo = makeNodePathInfo(['body', 0]);
	const parent = makeSequence(
		{
			id: 'parent',
			from: 10,
			trimBefore: 5,
			playbackRateCurve: {
				rate: (frame) => (frame < 10 ? 0.5 : 1.5),
				behavior: 'repeat',
			},
		},
		'parent-override',
	);
	const {tracks} = EditorInternals.createTimelineCalculator()({
		sequences: [parent, makeSequence({parent: parent.id})],
		overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
	});
	const cuts: number[] = [];
	await splitSelectedTimelineItems({
		selections: [{type: 'sequence', nodePathInfo}],
		tracks,
		propStatuses: undefined,
		splitFrame: 27,
		splitSequences: ({sequences}) => {
			cuts.push(...sequences.map(({splitFrame}) => splitFrame));
			return Promise.resolve(true);
		},
	});

	// The parent starts at frame 10. Its first 17 frames cover 5 + 10.5
	// source frames, in addition to the five trimmed from the start.
	expect(cuts).toEqual([20.5]);
});
