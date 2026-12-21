import {expect, test} from 'bun:test';
import type {SequenceNodePath, SequencePropsSubscriptionKey} from 'remotion';
import {
	EditorInternals,
	getTimelineDeletion,
	getTimelineDuplicatedSelection,
	getTimelineEffectDuplication,
	getTimelineLayerDuplication,
	getTimelineSelectionAfterDeletion,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
	type TimelineDeletion,
	type TimelineEffectDuplication,
	type TimelineLayerDuplication,
} from '../index';
import {makeLayer} from './layer-fixtures';

type TimelineSelection = EditorSelectionItem;

const {getTimelineSelectionFromNodePathInfo} = EditorInternals;

const makeKey = (
	nodePath: SequenceNodePath,
	effectKeys: string[][] = [],
): SequencePropsSubscriptionKey => ({
	absolutePath: '/project/src/Comp.tsx',
	nodePath,
	sequenceKeys: ['from', 'durationInFrames'],
	effectKeys,
	videoConfigValues: null,
});

const makeNodePathInfo = (
	nodePath: SequenceNodePath,
	auxiliaryKeys: string[],
	supportsEffects = true,
	effectKeys: string[][] = [],
): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: makeKey(nodePath, effectKeys),
	auxiliaryKeys,
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects,
});

const repeated = (
	nodePath: SequenceNodePath,
	count: number,
): SequenceNodePathInfo => ({
	...makeNodePathInfo(nodePath, []),
	numberOfSequencesWithThisNodePath: count,
});

const layer = (nodePathInfo: SequenceNodePathInfo): TimelineSelection => ({
	type: 'sequence',
	nodePathInfo,
});

const effect = (
	nodePathInfo: SequenceNodePathInfo,
	i: number,
): Extract<TimelineSelection, {type: 'sequence-effect'}> => ({
	type: 'sequence-effect',
	nodePathInfo: {...nodePathInfo, auxiliaryKeys: ['effects', String(i)]},
	i,
});

test('Cmd+D duplicates selected timeline sequence and effect rows', () => {
	const sequenceNodePathInfo = makeNodePathInfo(['body', 0], []);
	const effectNodePathInfo = makeNodePathInfo(['body', 1], ['effects', '0']);
	const selectedItems: TimelineSelection[] = [
		{type: 'sequence' as const, nodePathInfo: sequenceNodePathInfo},
		{
			type: 'sequence-effect' as const,
			nodePathInfo: effectNodePathInfo,
			i: 0,
		},
		{
			type: 'keyframe' as const,
			nodePathInfo: sequenceNodePathInfo,
			frame: 12,
		},
	];

	expect(getTimelineLayerDuplication({selectedItems})).toEqual({
		canDuplicate: true,
		duplicate: [sequenceNodePathInfo],
		needsConfirmation: [],
	});

	expect(
		getTimelineEffectDuplication({
			selectedItems,
			getEffects: () => [{canDuplicate: true}],
		}),
	).toEqual({
		canDuplicate: true,
		effects: [{nodePathInfo: effectNodePathInfo, effectIndex: 0}],
	});
});

test('getTimelineLayerDuplication() asks before copying a layer that the code renders more than once', () => {
	const a = makeNodePathInfo(['body', 0], []);
	const twin = repeated(['body', 1], 2);
	const b = makeNodePathInfo(['body', 2], []);
	const triple = repeated(['body', 3], 3);

	const rows: [string, TimelineSelection[], TimelineLayerDuplication][] = [
		['nothing', [], {canDuplicate: false, reason: 'nothing-selected'}],
		[
			'only effects and keyframes',
			[effect(a, 0), {type: 'keyframe', nodePathInfo: a, frame: 3}],
			{canDuplicate: false, reason: 'nothing-selected'},
		],
		[
			'a marker',
			[{type: 'marker', nodePathInfo: a}],
			{canDuplicate: false, reason: 'nothing-selected'},
		],
		[
			'one layer',
			[layer(a)],
			{canDuplicate: true, duplicate: [a], needsConfirmation: []},
		],
		[
			'a repeated layer',
			[layer(twin)],
			{canDuplicate: true, duplicate: [], needsConfirmation: [twin]},
		],
		[
			'layers in selection order, next to an effect',
			[layer(b), effect(a, 1), layer(twin), layer(a), layer(triple)],
			{
				canDuplicate: true,
				duplicate: [b, a],
				needsConfirmation: [twin, triple],
			},
		],
	];
	for (const [name, selectedItems, expected] of rows) {
		expect({
			name,
			result: getTimelineLayerDuplication({selectedItems}),
		}).toEqual({name, result: expected});
	}
});

test('getTimelineEffectDuplication() leaves out effects that cannot be duplicated', () => {
	const a = makeNodePathInfo(['body', 0], []);
	const b = makeNodePathInfo(['body', 1], []);
	const missing = makeNodePathInfo(['body', 2], []);
	const effectsOfLayers = new Map([
		[0, [{canDuplicate: false}, {canDuplicate: true}]],
		[1, [{canDuplicate: true}, {canDuplicate: false}, {canDuplicate: true}]],
	]);
	const asked: number[] = [];
	const getEffects = (
		sequenceSubscriptionKey: SequencePropsSubscriptionKey,
	) => {
		const index = sequenceSubscriptionKey.nodePath[1] as number;
		asked.push(index);
		return effectsOfLayers.get(index) ?? null;
	};

	const rows: [
		string,
		TimelineSelection[],
		TimelineEffectDuplication,
		number[],
	][] = [
		['nothing', [], {canDuplicate: false, reason: 'nothing-selected'}, []],
		[
			'a layer and all effects of a layer',
			[layer(a), {type: 'sequence-all-effects', nodePathInfo: a}],
			{canDuplicate: false, reason: 'nothing-selected'},
			[],
		],
		[
			'an effect that cannot be edited',
			[effect(a, 0)],
			{canDuplicate: false, reason: 'not-editable'},
			[0],
		],
		[
			'an effect after the last effect of its layer',
			[effect(a, 2)],
			{canDuplicate: false, reason: 'not-editable'},
			[0],
		],
		[
			'an effect of a layer that is not found',
			[effect(missing, 0)],
			{canDuplicate: false, reason: 'nothing-selected'},
			[2],
		],
		[
			'one editable effect',
			[effect(a, 1)],
			{
				canDuplicate: true,
				effects: [{nodePathInfo: effect(a, 1).nodePathInfo, effectIndex: 1}],
			},
			[0],
		],
		[
			'effects of two layers in selection order, one not editable',
			[effect(b, 2), effect(a, 0), effect(b, 0), effect(b, 2)],
			{
				canDuplicate: true,
				effects: [
					{nodePathInfo: effect(b, 2).nodePathInfo, effectIndex: 2},
					{nodePathInfo: effect(b, 0).nodePathInfo, effectIndex: 0},
					{nodePathInfo: effect(b, 2).nodePathInfo, effectIndex: 2},
				],
			},
			[1, 0, 1, 1],
		],
	];
	for (const [name, selectedItems, expected, expectedAsked] of rows) {
		asked.length = 0;
		expect({
			name,
			result: getTimelineEffectDuplication({selectedItems, getEffects}),
			asked: [...asked],
		}).toEqual({name, result: expected, asked: expectedAsked});
	}
});

test('getTimelineDuplicatedSelection() selects the copies once all of them are in the timeline', () => {
	const original = makeNodePathInfo(['body', 0], []);
	const copy = makeNodePathInfo(['body', 1], []);
	const otherCopy = makeNodePathInfo(['body', 2], []);
	const layers = [
		makeLayer({id: 'unlinked', nodePathInfo: null}),
		makeLayer({id: 'original', nodePathInfo: original, effects: 2}),
		makeLayer({id: 'copy', nodePathInfo: copy, effects: 3}),
		makeLayer({id: 'copy-again', nodePathInfo: copy, effects: 3}),
		makeLayer({id: 'other-copy', nodePathInfo: otherCopy}),
	];
	const node = (info: SequenceNodePathInfo) => ({
		absolutePath: info.sequenceSubscriptionKey.absolutePath,
		nodePath: info.sequenceSubscriptionKey.nodePath,
	});

	expect(
		getTimelineDuplicatedSelection({
			layers,
			nodes: [node(otherCopy), node(copy)],
			effectIndices: null,
		}),
	).toEqual([
		{type: 'sequence', nodePathInfo: copy},
		{type: 'sequence', nodePathInfo: copy},
		{type: 'sequence', nodePathInfo: otherCopy},
	]);
	expect(
		getTimelineDuplicatedSelection({
			layers,
			nodes: [node(copy), node(makeNodePathInfo(['body', 9], []))],
			effectIndices: null,
		}),
	).toBe(null);
	expect(
		getTimelineDuplicatedSelection({layers, nodes: [], effectIndices: null}),
	).toEqual([]);

	expect(
		getTimelineDuplicatedSelection({
			layers,
			nodes: [node(original), node(copy)],
			effectIndices: [1, 2],
		}),
	).toEqual([
		{
			type: 'sequence-effect',
			i: 1,
			nodePathInfo: {...original, auxiliaryKeys: ['effects', '1']},
		},
		{
			type: 'sequence-effect',
			i: 2,
			nodePathInfo: {...copy, auxiliaryKeys: ['effects', '2']},
		},
		{
			type: 'sequence-effect',
			i: 2,
			nodePathInfo: {...copy, auxiliaryKeys: ['effects', '2']},
		},
	]);
	// The copy of the third effect is not rendered yet.
	expect(
		getTimelineDuplicatedSelection({
			layers,
			nodes: [node(original)],
			effectIndices: [2],
		}),
	).toBe(null);
});

test('Deleting selected effects keeps their parent sequence selected', () => {
	const effectNodePathInfo = makeNodePathInfo(['body', 0], ['effects', '1']);
	const result = getTimelineSelectionAfterDeletion({
		selectedItems: [
			{
				type: 'sequence-effect',
				nodePathInfo: effectNodePathInfo,
				i: 1,
			},
		],
	});

	expect(result).toEqual([
		{
			type: 'sequence',
			nodePathInfo: {
				...effectNodePathInfo,
				auxiliaryKeys: [],
			},
		},
	]);
});

test('Deleting selected all-effects rows keeps their parent sequence selected', () => {
	const effectsNodePathInfo = makeNodePathInfo(['body', 0], ['effects']);
	const result = getTimelineSelectionAfterDeletion({
		selectedItems: [
			{
				type: 'sequence-all-effects',
				nodePathInfo: effectsNodePathInfo,
			},
		],
	});

	expect(result).toEqual([
		{
			type: 'sequence',
			nodePathInfo: {
				...effectsNodePathInfo,
				auxiliaryKeys: [],
			},
		},
	]);
});

test('Deleting selected sequences still clears selection', () => {
	const sequenceNodePathInfo = makeNodePathInfo(['body', 0], []);

	expect(
		getTimelineSelectionAfterDeletion({
			selectedItems: [{type: 'sequence', nodePathInfo: sequenceNodePathInfo}],
		}),
	).toEqual([]);
});

test('Deleting a selected keyframe selects its property', () => {
	const opacityNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'opacity'],
	);

	expect(
		getTimelineSelectionAfterDeletion({
			selectedItems: [
				{
					type: 'keyframe',
					nodePathInfo: opacityNodePathInfo,
					frame: 10,
				},
			],
		}),
	).toEqual([
		{
			type: 'sequence-prop',
			nodePathInfo: opacityNodePathInfo,
			key: 'opacity',
		},
	]);
});

test('Deleting keyframes across properties selects each affected property once', () => {
	const opacityNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'style.opacity'],
	);
	const effectNodePathInfo = makeNodePathInfo(
		['body', 1],
		['effects', '1', 'radius'],
	);

	expect(
		getTimelineSelectionAfterDeletion({
			selectedItems: [opacityNodePathInfo, effectNodePathInfo].flatMap(
				(nodePathInfo): TimelineSelection[] => [
					{type: 'keyframe', nodePathInfo, frame: 10},
					{type: 'keyframe', nodePathInfo, frame: 20},
					{
						type: 'easing',
						nodePathInfo,
						fromFrame: 10,
						toFrame: 20,
						segmentIndex: 1,
					},
				],
			),
		}),
	).toEqual([
		{
			type: 'sequence-prop',
			nodePathInfo: opacityNodePathInfo,
			key: 'style.opacity',
		},
		{
			type: 'sequence-effect-prop',
			nodePathInfo: effectNodePathInfo,
			i: 1,
			key: 'radius',
		},
	]);
});

test('getTimelineSelectionAfterDeletion() clears the selection for a marker and a mix with layers', () => {
	const sequenceNodePathInfo = makeNodePathInfo(['body', 0], []);
	const opacityNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'opacity'],
	);

	expect(
		getTimelineSelectionAfterDeletion({
			selectedItems: [{type: 'marker', nodePathInfo: sequenceNodePathInfo}],
		}),
	).toEqual([]);
	expect(
		getTimelineSelectionAfterDeletion({
			selectedItems: [
				{type: 'keyframe', nodePathInfo: opacityNodePathInfo, frame: 10},
				{type: 'sequence', nodePathInfo: sequenceNodePathInfo},
			],
		}),
	).toEqual([]);
	expect(getTimelineSelectionAfterDeletion({selectedItems: []})).toEqual([]);
});

test('getTimelineDeletion() deletes one kind of item at a time', () => {
	const a = makeNodePathInfo(['body', 0], []);
	const twin = repeated(['body', 1], 2);
	const opacity = makeNodePathInfo(['body', 0], ['controls', 'opacity']);
	const keyframe = (frame: number): TimelineSelection => ({
		type: 'keyframe',
		nodePathInfo: opacity,
		frame,
	});
	const easing: TimelineSelection = {
		type: 'easing',
		nodePathInfo: opacity,
		fromFrame: 0,
		toFrame: 10,
		segmentIndex: 0,
	};

	const rows: [string, TimelineSelection[], TimelineDeletion][] = [
		['nothing', [], {canDelete: false, reason: 'nothing-selected'}],
		['an easing', [easing], {canDelete: false, reason: 'not-deletable'}],
		[
			'keyframes with an easing',
			[keyframe(0), easing, keyframe(10)],
			{
				canDelete: true,
				type: 'keyframes',
				keyframes: [
					{nodePathInfo: opacity, frame: 0},
					{nodePathInfo: opacity, frame: 10},
				],
			},
		],
		[
			'layers',
			[layer(a), layer(twin)],
			{
				canDelete: true,
				type: 'layers',
				layers: [a, twin],
				needsConfirmation: [twin],
			},
		],
		[
			'a marker',
			[{type: 'marker', nodePathInfo: twin}],
			{
				canDelete: true,
				type: 'layers',
				layers: [twin],
				needsConfirmation: [twin],
			},
		],
		[
			'effects',
			[effect(a, 0), effect(a, 1)],
			{canDelete: true, type: 'effects'},
		],
		[
			'all effects of a layer',
			[{type: 'sequence-all-effects', nodePathInfo: a}],
			{canDelete: true, type: 'effects'},
		],
		[
			'a layer and its effect',
			[layer(a), effect(a, 0)],
			{canDelete: false, reason: 'mixed-selection'},
		],
		[
			'a layer and a keyframe',
			[keyframe(0), layer(a)],
			{canDelete: false, reason: 'mixed-selection'},
		],
		[
			'a layer and a marker',
			[layer(a), {type: 'marker', nodePathInfo: a}],
			{canDelete: false, reason: 'mixed-selection'},
		],
		[
			'a guide',
			[{type: 'guide', guideId: 'g'}],
			{canDelete: false, reason: 'not-deletable'},
		],
		[
			'a prop',
			[{type: 'sequence-prop', nodePathInfo: opacity, key: 'opacity'}],
			{canDelete: false, reason: 'not-deletable'},
		],
		[
			'a prop of an effect',
			[
				{
					type: 'sequence-effect-prop',
					nodePathInfo: a,
					i: 0,
					key: 'amount',
				},
			],
			{canDelete: false, reason: 'not-deletable'},
		],
	];
	for (const [name, selectedItems, expected] of rows) {
		expect({name, result: getTimelineDeletion({selectedItems})}).toEqual({
			name,
			result: expected,
		});
	}
});

test('Timeline row selections use explicit item variants', () => {
	const sequenceNodePathInfo = makeNodePathInfo(['body', 0], []);
	const sequencePropNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'opacity'],
	);
	const allEffectsNodePathInfo = makeNodePathInfo(['body', 0], ['effects']);
	const effectNodePathInfo = makeNodePathInfo(['body', 0], ['effects', '1']);
	const effectPropNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '1', 'blur'],
	);

	expect(getTimelineSelectionFromNodePathInfo(sequenceNodePathInfo)).toEqual({
		type: 'sequence',
		nodePathInfo: sequenceNodePathInfo,
	});
	expect(
		getTimelineSelectionFromNodePathInfo(sequencePropNodePathInfo),
	).toEqual({
		type: 'sequence-prop',
		nodePathInfo: sequencePropNodePathInfo,
		key: 'opacity',
	});
	expect(getTimelineSelectionFromNodePathInfo(allEffectsNodePathInfo)).toEqual({
		type: 'sequence-all-effects',
		nodePathInfo: allEffectsNodePathInfo,
	});
	expect(getTimelineSelectionFromNodePathInfo(effectNodePathInfo)).toEqual({
		type: 'sequence-effect',
		nodePathInfo: effectNodePathInfo,
		i: 1,
	});
	expect(getTimelineSelectionFromNodePathInfo(effectPropNodePathInfo)).toEqual({
		type: 'sequence-effect-prop',
		nodePathInfo: effectPropNodePathInfo,
		i: 1,
		key: 'blur',
	});
	expect(
		getTimelineSelectionFromNodePathInfo(
			makeNodePathInfo(['body', 0], ['effects', 'not-a-number']),
		),
	).toBe(null);
});
