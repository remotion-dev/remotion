import {expect, test} from 'bun:test';
import {EFFECT_CATALOG} from '@remotion/studio-shared';
import type {
	EffectsSource,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {
	getEffectAddition,
	getEffectCatalog,
	getTimelineEffectDeletion,
	getTimelineEffectReorderSelection,
	type EditorSelectionItem,
	type EffectAddition,
	type SequenceNodePathInfo,
	type TimelineEffectDeletion,
} from '../index';

const makeKey = (
	nodePath: (string | number)[],
	absolutePath = '/project/src/Comp.tsx',
): SequencePropsSubscriptionKey => ({
	absolutePath,
	nodePath,
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
});

const makeNodePathInfo = (
	key: SequencePropsSubscriptionKey,
	auxiliaryKeys: string[] = [],
): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: key,
	auxiliaryKeys,
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

const effectItem = (
	key: SequencePropsSubscriptionKey,
	i: number,
): Extract<EditorSelectionItem, {type: 'sequence-effect'}> => ({
	type: 'sequence-effect',
	nodePathInfo: makeNodePathInfo(key, ['effects', String(i)]),
	i,
});

const allEffectsItem = (
	key: SequencePropsSubscriptionKey,
): EditorSelectionItem => ({
	type: 'sequence-all-effects',
	nodePathInfo: makeNodePathInfo(key, ['effects']),
});

const pickerConfigs: Record<string, Record<string, number>> = {
	brightness: {amount: 0.25},
	contrast: {amount: 1.6},
	colorCorrection: {temperature: 0.4, contrast: 1.3, saturation: 1.4},
	exposure: {stops: 0.8},
	hue: {degrees: 90},
	levels: {blackPoint: 0.08, whitePoint: 0.85, gamma: 1.3},
	saturation: {amount: 2},
	shadowsHighlights: {shadows: 0.6, highlights: -0.6},
	whiteBalance: {temperature: 0.5, tint: 0.2},
	vibrance: {amount: 0.8},
	scale: {scale: 0.8},
	uvTranslate: {u: 0.2, v: 0.1},
	xyTranslate: {x: 100, y: 40},
	evolve: {progress: 0.5},
	tear: {progress: 0.5},
	venetianBlinds: {progress: 0.5},
	pixelDissolve: {progress: 0.5},
	shine: {progress: 0.5},
	lightLeak: {progress: 0.5},
};

test('getEffectCatalog() lists the catalog with the props that the picker inserts', () => {
	const catalog = getEffectCatalog();
	expect(catalog.map((item) => item.id)).toEqual(
		EFFECT_CATALOG.map((item) => item.id),
	);
	const names = catalog.map((item) => item.effect.name);
	for (const name of Object.keys(pickerConfigs)) {
		expect(names).toContain(name);
	}

	catalog.forEach((item, index) => {
		const original = EFFECT_CATALOG[index];
		expect(item).toEqual({
			...original,
			effect: {
				...original.effect,
				config: {
					...original.effect.config,
					...(pickerConfigs[original.effect.name] ?? {}),
				},
			},
		});
	});
	expect(
		catalog.find((item) => item.effect.name === 'lut')?.effect.config,
	).toEqual(
		EFFECT_CATALOG.find((item) => item.effect.name === 'lut')?.effect.config,
	);
	expect(
		EFFECT_CATALOG.find((item) => item.effect.name === 'brightness')?.effect
			.config,
	).toEqual({});
});

const makeSequence = (overrides: Partial<TSequence>): TSequence =>
	({
		type: 'sequence',
		marker: null,
		timelineTrack: undefined,
		...overrides,
	}) as TSequence;

test.each<[string, TSequence, SequenceNodePathInfo | null, EffectAddition]>([
	['a layer', makeSequence({}), makeNodePathInfo(makeKey([])), {canAdd: true}],
	[
		'a video',
		makeSequence({type: 'video'}),
		makeNodePathInfo(makeKey([])),
		{canAdd: true},
	],
	[
		'a layer that cannot show effects',
		makeSequence({}),
		{...makeNodePathInfo(makeKey([])), supportsEffects: false},
		{canAdd: true},
	],
	[
		'a layer without source',
		makeSequence({}),
		null,
		{canAdd: false, reason: 'not-linked-to-source'},
	],
	[
		'audio without source',
		makeSequence({type: 'audio'}),
		null,
		{canAdd: false, reason: 'not-linked-to-source'},
	],
	[
		'audio',
		makeSequence({type: 'audio'}),
		makeNodePathInfo(makeKey([])),
		{canAdd: false, reason: 'audio'},
	],
	[
		'a marker',
		makeSequence({
			marker: {color: 'red', durationInFrames: 1, children: 'Intro'},
			timelineTrack: {role: 'transition'} as TSequence['timelineTrack'],
		}),
		makeNodePathInfo(makeKey([])),
		{canAdd: false, reason: 'marker'},
	],
	[
		'a transition',
		makeSequence({
			timelineTrack: {role: 'transition'} as TSequence['timelineTrack'],
		}),
		makeNodePathInfo(makeKey([])),
		{canAdd: false, reason: 'transition'},
	],
	[
		'a track',
		makeSequence({
			timelineTrack: {role: 'track'} as TSequence['timelineTrack'],
		}),
		makeNodePathInfo(makeKey([])),
		{canAdd: true},
	],
])('getEffectAddition() for %s', (_name, sequence, nodePathInfo, expected) => {
	expect(
		getEffectAddition({sequence, nodePathInfo, effectsSource: 'editable'}),
	).toEqual(expected);
});

test.each<[string, EffectsSource | null, boolean, EffectAddition]>([
	['editable effects', 'editable', true, {canAdd: true}],
	['effects that are not known yet', null, true, {canAdd: true}],
	[
		'effects that are not an inline array',
		'effects-not-inline',
		true,
		{canAdd: false, reason: 'effects-not-inline'},
	],
	[
		'effects followed by a JSX spread',
		'overridden-by-spread',
		true,
		{canAdd: false, reason: 'overridden-by-spread'},
	],
	[
		'a layer that gets the effect on a wrapper',
		'overridden-by-spread',
		false,
		{canAdd: true},
	],
])(
	'getEffectAddition() for a layer with %s',
	(_name, effectsSource, supportsEffects, expected) => {
		expect(
			getEffectAddition({
				sequence: makeSequence({}),
				nodePathInfo: {...makeNodePathInfo(makeKey([])), supportsEffects},
				effectsSource,
			}),
		).toEqual(expected);
	},
);

const parent = makeKey(['body', 0]);
const child = makeKey(['body', 0, 'children', 0]);
const other = makeKey(['body', 0], '/project/src/Other.tsx');

const effectsByNode = new Map<string, readonly {canDelete: boolean}[]>([
	[JSON.stringify(parent), [{canDelete: true}, {canDelete: true}]],
	[
		JSON.stringify(child),
		[{canDelete: false}, {canDelete: true}, {canDelete: true}],
	],
	[JSON.stringify(other), [{canDelete: true}]],
	[JSON.stringify(makeKey(['body', 1])), []],
	[JSON.stringify(makeKey(['body', 2])), [{canDelete: false}]],
]);
const getEffects = (key: SequencePropsSubscriptionKey) =>
	effectsByNode.get(JSON.stringify(key)) ?? null;

test.each<[string, EditorSelectionItem[], TimelineEffectDeletion]>([
	['nothing', [], {canDelete: false, reason: 'nothing-selected'}],
	[
		'a layer',
		[{type: 'sequence', nodePathInfo: makeNodePathInfo(parent)}],
		{canDelete: false, reason: 'nothing-selected'},
	],
	[
		'the effects of a layer without effects (#14331)',
		[allEffectsItem(makeKey(['body', 1]))],
		{canDelete: false, reason: 'nothing-selected'},
	],
	[
		'the effects of a layer without effects, and one effect',
		[allEffectsItem(makeKey(['body', 1])), effectItem(parent, 1)],
		{
			canDelete: true,
			effects: [{sequenceSubscriptionKey: parent, effectIndex: 1}],
		},
	],
	[
		'one effect',
		[effectItem(parent, 0)],
		{
			canDelete: true,
			effects: [{sequenceSubscriptionKey: parent, effectIndex: 0}],
		},
	],
	[
		'an effect that cannot be deleted (#14332)',
		[effectItem(child, 0)],
		{canDelete: false, reason: 'not-editable'},
	],
	[
		'an effect that cannot be deleted, and one that can',
		[effectItem(child, 0), effectItem(child, 2)],
		{
			canDelete: true,
			effects: [{sequenceSubscriptionKey: child, effectIndex: 2}],
		},
	],
	[
		'the effects of a layer with one that cannot be deleted',
		[allEffectsItem(child)],
		{
			canDelete: true,
			effects: [
				{sequenceSubscriptionKey: child, effectIndex: 1},
				{sequenceSubscriptionKey: child, effectIndex: 2},
			],
		},
	],
	[
		'the effects of a layer whose only effect cannot be deleted',
		[allEffectsItem(makeKey(['body', 2]))],
		{canDelete: false, reason: 'not-editable'},
	],
	[
		'an effect after the last one',
		[effectItem(parent, 2)],
		{canDelete: false, reason: 'not-editable'},
	],
	[
		'a negative position',
		[effectItem(parent, -1)],
		{canDelete: false, reason: 'not-editable'},
	],
	[
		'an effect of a layer that is not found',
		[effectItem(makeKey(['body', 9]), 0)],
		{canDelete: false, reason: 'nothing-selected'},
	],
	[
		'an effect of a layer that is not found, and one effect',
		[effectItem(makeKey(['body', 9]), 0), effectItem(other, 0)],
		{
			canDelete: true,
			effects: [{sequenceSubscriptionKey: other, effectIndex: 0}],
		},
	],
	[
		'an effect that is not found, and one that cannot be deleted',
		[effectItem(makeKey(['body', 9]), 0), effectItem(child, 0)],
		{canDelete: false, reason: 'not-editable'},
	],
	[
		'one effect twice, and the effects of its layer',
		[effectItem(parent, 1), effectItem(parent, 1), allEffectsItem(parent)],
		{
			canDelete: true,
			effects: [
				{sequenceSubscriptionKey: parent, effectIndex: 1},
				{sequenceSubscriptionKey: parent, effectIndex: 0},
			],
		},
	],
	[
		'effects of a parent, its child and a layer of another file',
		[
			effectItem(child, 2),
			effectItem(parent, 1),
			effectItem(other, 0),
			effectItem(child, 1),
			effectItem(parent, 0),
		],
		{
			canDelete: true,
			effects: [
				{sequenceSubscriptionKey: child, effectIndex: 2},
				{sequenceSubscriptionKey: child, effectIndex: 1},
				{sequenceSubscriptionKey: parent, effectIndex: 1},
				{sequenceSubscriptionKey: parent, effectIndex: 0},
				{sequenceSubscriptionKey: other, effectIndex: 0},
			],
		},
	],
])('getTimelineEffectDeletion() of %s', (_name, selectedItems, expected) => {
	expect(getTimelineEffectDeletion({selectedItems, getEffects})).toEqual(
		expected,
	);
});

test('getTimelineEffectDeletion() asks for the effects of each selected layer with its key', () => {
	const first = {...parent, videoConfigValues: null};
	const second = {
		...parent,
		videoConfigValues: {fps: 30, width: 100, height: 100, durationInFrames: 9},
	};
	const asked: SequencePropsSubscriptionKey[] = [];
	const deletion = getTimelineEffectDeletion({
		selectedItems: [
			effectItem(first, 0),
			{type: 'sequence', nodePathInfo: makeNodePathInfo(child)},
			effectItem(second, 1),
		],
		getEffects: (key) => {
			asked.push(key);
			return [{canDelete: true}, {canDelete: true}];
		},
	});
	expect(asked).toEqual([first, second]);
	expect(asked[0]).toBe(first);
	expect(deletion).toEqual({
		canDelete: true,
		effects: [
			{sequenceSubscriptionKey: second, effectIndex: 0},
			{sequenceSubscriptionKey: second, effectIndex: 1},
		],
	});
	if (deletion.canDelete) {
		expect(deletion.effects[0].sequenceSubscriptionKey).toBe(second);
	}
});

test.each<[string, number, EditorSelectionItem[], number[]]>([
	['nothing selected', 1, [], [1]],
	['only the dragged effect selected', 1, [effectItem(parent, 1)], [1]],
	[
		'the dragged effect and others selected',
		2,
		[effectItem(parent, 3), effectItem(parent, 0), effectItem(parent, 2)],
		[0, 2, 3],
	],
	[
		'others selected, but not the dragged effect',
		1,
		[effectItem(parent, 0), effectItem(parent, 2)],
		[1],
	],
	[
		'effects of another layer selected too',
		0,
		[effectItem(parent, 0), effectItem(child, 1), effectItem(other, 2)],
		[0],
	],
	[
		'one effect selected twice',
		1,
		[effectItem(parent, 1), effectItem(parent, 1), effectItem(parent, 0)],
		[0, 1],
	],
	[
		'the effects row and a layer selected',
		1,
		[
			allEffectsItem(parent),
			{type: 'sequence', nodePathInfo: makeNodePathInfo(parent)},
			effectItem(parent, 1),
			effectItem(parent, 4),
		],
		[1, 4],
	],
])(
	'getTimelineEffectReorderSelection() with %s',
	(_name, i, selectedItems, expected) => {
		expect(
			getTimelineEffectReorderSelection({
				draggedItem: effectItem(parent, i),
				selectedItems,
				effects: Array.from({length: 5}, () => ({canReorder: true})),
			}),
		).toEqual(expected);
	},
);

test.each<[string, number, EditorSelectionItem[], number[] | null]>([
	[
		'a selected effect that cannot be moved',
		2,
		[effectItem(parent, 1), effectItem(parent, 2)],
		null,
	],
	['a dragged effect that cannot be moved', 1, [], null],
	[
		'an effect that cannot be moved, but is not selected',
		2,
		[effectItem(parent, 0), effectItem(parent, 2)],
		[0, 2],
	],
	[
		'a dragged effect that does not exist',
		3,
		[effectItem(parent, 0), effectItem(parent, 3)],
		null,
	],
])(
	'getTimelineEffectReorderSelection() with %s',
	(_name, i, selectedItems, expected) => {
		expect(
			getTimelineEffectReorderSelection({
				draggedItem: effectItem(parent, i),
				selectedItems,
				effects: [{canReorder: true}, {canReorder: false}, {canReorder: true}],
			}),
		).toEqual(expected);
	},
);
