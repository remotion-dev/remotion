import {expect, test} from 'bun:test';
import {getTimelineCopy, type EditorLayer} from '@remotion/sdk';
import {
	Internals,
	type CanUpdateSequencePropSource,
	type EffectDefinition,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import type {TimelineSelection} from '../components/Timeline/TimelineSelection';
import {
	getClipboardSourceStatus,
	setPendingEffectStatus,
} from '../helpers/optimistic-effect-projection';

const schema = {
	amount: {type: 'number', default: 1, hiddenFromList: false},
} as const;
const definition: EffectDefinition<unknown> = {
	type: 'test/brightness',
	label: 'Brightness',
	documentationLink: null,
	backend: '2d',
	calculateKey: () => 'brightness',
	setup: () => null,
	apply: () => undefined,
	cleanup: () => undefined,
	schema,
	validateParams: () => undefined,
};

const getStatus = (
	name: string,
	propStatuses: PropStatuses,
	effects: readonly EffectDefinition<unknown>[] | null,
) =>
	getClipboardSourceStatus({
		nodePathInfo: {
			sequenceSubscriptionKey: makeNodePath(name),
			auxiliaryKeys: [],
			index: 0,
			numberOfSequencesWithThisNodePath: 1,
			supportsEffects: true,
		},
		sequence: effects ? ({effects} as unknown as TSequence) : null,
		propStatuses,
	});

const makeNodePath = (name: string): SequencePropsSubscriptionKey => ({
	absolutePath: `/project/${name}.tsx`,
	nodePath: ['program', 'body', 0],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
});

test('a layer that is still being saved has no props, and its effects are unknown', () => {
	// The effects are registered before their statuses are read.
	expect(getStatus('unregistered', {}, [definition])).toEqual({
		canUpdate: true,
		props: null,
		effects: [null],
		effectSchemas: [schema],
	});
	expect(getStatus('removed', {}, null)).toBe(null);
});

test('an added effect is known while its layer is still being saved', () => {
	const nodePath = makeNodePath('added');
	const operation = Internals.OptimisticEffects.begin({
		nodePath,
		definitions: [definition],
		action: {type: 'add', definition, descriptor: null, index: null},
	});
	setPendingEffectStatus(operation.addedIds[0], {
		name: 'brightness',
		importPath: '@remotion/effects/brightness',
		params: {amount: 2},
	});
	expect(getStatus('added', {}, [definition])).toMatchObject({
		props: null,
		effects: [
			null,
			{
				canUpdate: true,
				effectIndex: 1,
				importPath: '@remotion/effects/brightness',
				props: {amount: {codeValue: 2}},
			},
		],
		effectSchemas: [schema, schema],
	});
});

test('a layer that cannot be updated is not unknown', () => {
	expect(
		getStatus(
			'uneditable',
			{
				[Internals.makeSequencePropsSubscriptionKey(
					makeNodePath('uneditable'),
				)]: {canUpdate: false, reason: 'not-found'},
			},
			[definition],
		),
	).toEqual({canUpdate: false});
});

test('keyframes and easings of a known effect can be copied while its layer is unknown', () => {
	const nodePath = makeNodePath('known-before');
	const auxiliaryKeys = ['effects', '0', 'amount'];
	const keyframed: CanUpdateSequencePropSource = {
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframeDisplayOffsetAdjustment: null,
		interpolationFunction: 'interpolate',
		keyframes: [
			{frame: 0, value: 0},
			{frame: 50, value: 1},
		],
		easing: [{type: 'step1'}],
		clamping: {left: 'clamp', right: 'clamp'},
		posterize: undefined,
		output: undefined,
		outputType: null,
	};
	// An effect that is declared in the same file has no import path.
	getStatus(
		'known-before',
		{
			[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
				canUpdate: true,
				durationDependentKeyframes: null,
				effectsSource: 'editable',
				props: {},
				effects: [
					{
						canUpdate: true,
						callee: 'glow',
						importPath: null,
						hasUnlistedParams: false,
						effectIndex: 0,
						props: {amount: keyframed},
					},
				],
			},
		},
		[definition],
	);

	const nodePathInfo = {
		sequenceSubscriptionKey: nodePath,
		auxiliaryKeys,
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: true,
	};
	const copy = (item: TimelineSelection) =>
		getTimelineCopy({
			layers: [
				{
					nodePathInfo,
					sequence: {effects: [definition]},
					keyframeDisplayOffset: 0,
					keyframePlaybackRate: 1,
				} as unknown as EditorLayer,
			],
			getSourceStatus: (options) =>
				getClipboardSourceStatus({...options, propStatuses: {}}),
			selectedItems: [item],
		});
	expect(copy({type: 'keyframe', nodePathInfo, frame: 50})).toMatchObject({
		canCopy: true,
		type: 'keyframes',
	});
	expect(
		copy({
			type: 'easing',
			nodePathInfo,
			fromFrame: 0,
			toFrame: 50,
			segmentIndex: 0,
		}),
	).toMatchObject({canCopy: true, type: 'easing'});
	expect(copy({type: 'sequence-effect', nodePathInfo, i: 0})).toEqual({
		canCopy: false,
		type: 'effects',
		reason: 'source-unknown',
	});
});
