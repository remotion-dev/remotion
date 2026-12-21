import {expect, test} from 'bun:test';
import type {SequenceNodePath, SequencePropsSubscriptionKey} from 'remotion';
import {
	EditorInternals,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
} from '../index';

type TimelineSelection = EditorSelectionItem;

const {
	getTimelineSelectionAfterDeletingItems,
	getTimelineSelectionFromNodePathInfo,
	isDuplicatableEffectSelection,
	isDuplicatableSequenceRowSelection,
} = EditorInternals;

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

test('Cmd+D duplicates selected timeline sequence and effect rows', () => {
	const sequenceNodePathInfo = makeNodePathInfo(['body', 0], []);
	const effectNodePathInfo = makeNodePathInfo(['body', 1], ['effects', '0']);

	expect(
		[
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
		].filter(isDuplicatableSequenceRowSelection),
	).toEqual([
		{
			type: 'sequence',
			nodePathInfo: sequenceNodePathInfo,
		},
	]);

	expect(
		[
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
		].filter(isDuplicatableEffectSelection),
	).toEqual([
		{
			type: 'sequence-effect',
			nodePathInfo: effectNodePathInfo,
			i: 0,
		},
	]);
});

test('Deleting selected effects keeps their parent sequence selected', () => {
	const effectNodePathInfo = makeNodePathInfo(['body', 0], ['effects', '1']);
	const result = getTimelineSelectionAfterDeletingItems({
		selections: [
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
	const result = getTimelineSelectionAfterDeletingItems({
		selections: [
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
		getTimelineSelectionAfterDeletingItems({
			selections: [{type: 'sequence', nodePathInfo: sequenceNodePathInfo}],
		}),
	).toEqual([]);
});

test('Deleting a selected keyframe selects its property', () => {
	const opacityNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'opacity'],
	);

	expect(
		getTimelineSelectionAfterDeletingItems({
			selections: [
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
		getTimelineSelectionAfterDeletingItems({
			selections: [opacityNodePathInfo, effectNodePathInfo].flatMap(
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
