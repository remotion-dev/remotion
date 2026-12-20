import {expect, test} from 'bun:test';
import type {SequencePropsSubscriptionKey, TSequence} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	findEditorLayers,
	getEditorSelectionItemKey,
	type SequenceNodePathInfo,
} from '../index';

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

test('finds a mounted layer after its effects changed', () => {
	const currentNodePath = makeNodePathWithEffectKeys('sequence', [
		['blur'],
		['noise'],
	]);
	const {tracks} = createTimelineCalculator()({
		sequences: [makeSequence('sequence')],
		overrideIdsToNodePaths: {sequence: currentNodePath},
	});

	const [layer] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [
			{
				sequenceSubscriptionKey: makeNodePathWithEffectKeys('sequence', [
					['blur'],
				]),
				auxiliaryKeys: [],
				index: 0,
				numberOfSequencesWithThisNodePath: 1,
				supportsEffects: true,
			},
		],
	});

	expect(layer).toBe(tracks[0]);
	expect(layer?.nodePathInfo?.sequenceSubscriptionKey).toEqual(currentNodePath);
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

// An application can search its own objects.
const layers = [
	{name: 'not linked to the source', nodePathInfo: null},
	{name: 'second instance', nodePathInfo: makeInfo({index: 1})},
	{
		name: 'other file',
		nodePathInfo: makeInfo({absolutePath: '/src/Other.tsx'}),
	},
	{name: 'other node path', nodePathInfo: makeInfo({nodePath: ['other']})},
	{
		name: 'other sequence keys',
		nodePathInfo: makeInfo({sequenceKeys: ['volume']}),
	},
	{name: 'first match', nodePathInfo: makeInfo({effectKeys: [['blur']]})},
	{name: 'second match', nodePathInfo: makeInfo()},
	{name: 'second instance, again', nodePathInfo: makeInfo({index: 1})},
];

const cases: [string, SequenceNodePathInfo | null, string | null][] = [
	['first of several matches', makeInfo(), 'first match'],
	['same info again', makeInfo(), 'first match'],
	['other instance', makeInfo({index: 1}), 'second instance'],
	['other file', makeInfo({absolutePath: '/src/Other.tsx'}), 'other file'],
	['other node path', makeInfo({nodePath: ['other']}), 'other node path'],
	[
		'other sequence keys',
		makeInfo({sequenceKeys: ['volume']}),
		'other sequence keys',
	],
	['other effect keys', makeInfo({effectKeys: [['noise']]}), 'first match'],
	[
		'selected keyframe',
		{...makeInfo(), auxiliaryKeys: ['controls', 'opacity']},
		'first match',
	],
	['no info', null, null],
	['missing instance', makeInfo({index: 2}), null],
	['missing sequence keys', makeInfo({sequenceKeys: []}), null],
	['after a full search', makeInfo({index: 1}), 'second instance'],
];

test.each(cases)('%s', (_, nodePathInfo, expected) => {
	const [layer] = findEditorLayers({layers, nodePathInfos: [nodePathInfo]});
	expect(layer).toBe(layers.find(({name}) => name === expected) ?? null);

	const [fromClone] = findEditorLayers({
		layers,
		nodePathInfos: [structuredClone(nodePathInfo)],
	});
	expect(fromClone).toBe(layer);
});

test('finds several layers in the order of the infos', () => {
	const found = findEditorLayers({
		layers,
		nodePathInfos: cases.map(([, nodePathInfo]) => nodePathInfo),
	});
	expect(found.map((layer) => layer?.name ?? null)).toEqual(
		cases.map(([, , expected]) => expected),
	);
});

test('finds the layers that have the same selection item key', () => {
	const getKey = (nodePathInfo: SequenceNodePathInfo) =>
		getEditorSelectionItemKey({type: 'sequence', nodePathInfo});

	for (const [, nodePathInfo] of cases) {
		if (nodePathInfo !== null) {
			const [layer] = findEditorLayers({layers, nodePathInfos: [nodePathInfo]});
			expect(layer).toBe(
				layers.find(
					(candidate) =>
						candidate.nodePathInfo !== null &&
						getKey(candidate.nodePathInfo) === getKey(nodePathInfo),
				) ?? null,
			);
		}
	}
});

test('reads every layer once, and only as many as needed', () => {
	const read = new Array(200).fill(0);
	const infos = read.map((_, index) => makeInfo({index}));
	const countedLayers = infos.map((info, index) => ({
		index,
		get nodePathInfo() {
			read[index]++;
			return info;
		},
	}));

	findEditorLayers({layers: countedLayers, nodePathInfos: [infos[0]]});
	expect(read.filter((count) => count > 0)).toHaveLength(1);

	read.fill(0);
	const found = findEditorLayers({
		layers: countedLayers,
		nodePathInfos: [
			makeInfo({index: 200}),
			...[...infos].reverse(),
			makeInfo({index: 201}),
		],
	});
	expect(found.map((layer) => layer?.index ?? null)).toEqual([
		null,
		...infos.map(({index}) => index).reverse(),
		null,
	]);
	expect(new Set(read).size).toBe(1);
	expect(read[0]).toBeLessThanOrEqual(2);
});
