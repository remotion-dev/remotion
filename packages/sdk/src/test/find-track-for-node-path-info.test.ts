import {expect, test} from 'bun:test';
import type {SequencePropsSubscriptionKey, TSequence} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	createTrackLookupForNodePathInfo,
	findTrackForNodePathInfo,
} from '../find-track-for-node-path-info';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from '../get-timeline-sequence-sort-key';

const makeNodePathWithEffectKeys = (
	id: string,
	effectKeys: string[][],
): SequencePropsSubscriptionKey => ({
	absolutePath: '/src/Composition.tsx',
	nodePath: [id],
	sequenceKeys: ['style.scale'],
	effectKeys,
	videoConfigValues: null,
});

const makeSequence = (id: string): TSequence => ({
	type: 'sequence',
	sequencePlaybackRate: 1,
	playbackRateCurve: null,
	from: 0,
	trimBefore: null,
	duration: 120,
	id,
	displayName: id,
	documentationLink: null,
	parent: null,
	showInTimeline: true,
	timelineOrder: 0,
	loopDisplay: undefined,
	getStack: () => null,
	marker: null,
	refForOutline: null,
	isInsideSeries: false,
	premountDisplay: null,
	postmountDisplay: null,
	controls: {
		schema: {},
		runtimeValues: {
			getSnapshot: () => ({}),
			subscribe: () => () => undefined,
		},
		videoConfigValues: null,
		overrideId: id,
		supportsEffects: false,
		componentIdentity: null,
		componentName: '<Sequence>',
	},
	effects: [],
	effectRuntimeValues: null,
	frozenFrame: null,
});

test('track lookup survives effect key changes', () => {
	const calculate = createTimelineCalculator();
	const sequences = [makeSequence('sequence')];
	const currentNodePath = makeNodePathWithEffectKeys('sequence', [
		['blur'],
		['noise'],
	]);
	const staleNodePath = makeNodePathWithEffectKeys('sequence', [['blur']]);

	const track = findTrackForNodePathInfo({
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				sequence: currentNodePath,
			},
		}).tracks,
		nodePathInfo: {
			sequenceSubscriptionKey: staleNodePath,
			auxiliaryKeys: [],
			index: 0,
			numberOfSequencesWithThisNodePath: 1,
			supportsEffects: true,
		},
	});

	expect(track?.nodePathInfo?.sequenceSubscriptionKey).toEqual(currentNodePath);
});

const makeInfo = ({
	index = 0,
	...key
}: Partial<SequencePropsSubscriptionKey> & {
	readonly index?: number;
} = {}): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		...makeNodePathWithEffectKeys('layer', []),
		...key,
	},
	auxiliaryKeys: [],
	index,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

const [layer] = createTimelineCalculator()({
	sequences: [makeSequence('layer')],
	overrideIdsToNodePaths: {},
}).tracks;

const makeTrack = (nodePathInfo: SequenceNodePathInfo | null): EditorLayer => ({
	...layer,
	nodePathInfo,
});

const tracks = [
	makeTrack(null),
	makeTrack(makeInfo({index: Number.NaN})),
	makeTrack(makeInfo({index: 1})),
	makeTrack(makeInfo({absolutePath: '/src/Other.tsx'})),
	makeTrack(makeInfo({nodePath: ['other']})),
	makeTrack(makeInfo({sequenceKeys: ['volume']})),
	makeTrack(makeInfo({effectKeys: [['blur']]})),
	makeTrack(makeInfo()),
	makeTrack(makeInfo({index: 1})),
];

const lookups: [string, SequenceNodePathInfo, number | undefined][] = [
	['first of several matches', makeInfo(), 6],
	['first of several matches, again', makeInfo(), 6],
	['other instance, earlier in the list', makeInfo({index: 1}), 2],
	['other file', makeInfo({absolutePath: '/src/Other.tsx'}), 3],
	['other node path', makeInfo({nodePath: ['other']}), 4],
	['other sequence keys', makeInfo({sequenceKeys: ['volume']}), 5],
	['other effect keys', makeInfo({effectKeys: [['noise']]}), 6],
	['missing instance', makeInfo({index: 2}), undefined],
	['missing sequence keys', makeInfo({sequenceKeys: []}), undefined],
	['NaN', makeInfo({index: Number.NaN}), undefined],
	['first of several matches after a full search', makeInfo({index: 1}), 2],
];

test('finds the first layer with the same source and instance', () => {
	for (const [name, nodePathInfo, expected] of lookups) {
		const track = findTrackForNodePathInfo({tracks, nodePathInfo});
		expect([name, track && tracks.indexOf(track)]).toEqual([name, expected]);
	}
});

test('a lookup that is reused finds the same layers', () => {
	const findTrack = createTrackLookupForNodePathInfo(tracks);
	for (const [name, nodePathInfo, expected] of lookups) {
		const track = findTrack(nodePathInfo);
		expect([name, track && tracks.indexOf(track)]).toEqual([name, expected]);
	}
});
