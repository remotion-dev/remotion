import {expect, test} from 'bun:test';
import type {CanUpdateSequencePropStatus, InteractivitySchema} from 'remotion';
import {
	getEditorKeyframeChangeOptimisticValue,
	getEditorKeyframeValueChange,
	type EditorKeyframeOperation,
	type SequenceNodePathInfo,
} from '../index';

const nodePathInfo: SequenceNodePathInfo = {
	sequenceSubscriptionKey: {
		absolutePath: '/video.tsx',
		nodePath: ['body', 0],
		sequenceKeys: [],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys: [],
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
};

const schema = {
	amount: {type: 'number', default: 1, hiddenFromList: false},
	'style.fontWeight': {type: 'font-weight', default: '400'},
} satisfies InteractivitySchema;

const keyframed: CanUpdateSequencePropStatus = {
	status: 'keyframed',
	keyframeSyntax: 'expression',
	interpolationFunction: 'interpolate',
	keyframeDisplayOffsetAdjustment: null,
	keyframes: [
		{frame: 0, value: 0},
		{frame: 60, value: 10},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
};

test.each<{
	name: string;
	key: string;
	propStatus: CanUpdateSequencePropStatus | null;
	sourceFrame: number;
	value: unknown;
	operation: EditorKeyframeOperation | null;
}>([
	{
		name: 'replaces the keyframe at the frame',
		key: 'amount',
		propStatus: keyframed,
		sourceFrame: 60,
		value: 4,
		operation: {type: 'add', frame: 60, value: 4},
	},
	{
		name: 'adds a keyframe where there is none',
		key: 'amount',
		propStatus: keyframed,
		sourceFrame: 40,
		value: 4,
		operation: {type: 'add', frame: 40, value: 4},
	},
	{
		name: 'writes a font weight as it was typed',
		key: 'style.fontWeight',
		propStatus: keyframed,
		sourceFrame: 60,
		value: 'bold',
		operation: {type: 'add', frame: 60, value: 'bold'},
	},
	{
		name: 'refuses a static prop',
		key: 'amount',
		propStatus: {
			status: 'static',
			codeValue: 1,
			keyframeDisplayOffsetAdjustment: null,
		},
		sourceFrame: 40,
		value: 4,
		operation: null,
	},
	{
		name: 'refuses a prop without a status',
		key: 'amount',
		propStatus: null,
		sourceFrame: 40,
		value: 4,
		operation: null,
	},
])(
	'the value at a keyframe: $name',
	({key, propStatus, sourceFrame, value, operation}) => {
		const change = getEditorKeyframeValueChange({
			nodePathInfo,
			effectIndex: 1,
			schema,
			key,
			propStatus,
			sourceFrame,
			value,
		});
		expect<EditorKeyframeOperation | null>(change?.operation ?? null).toEqual(
			operation,
		);
		if (change !== null) {
			expect(change).toMatchObject({nodePathInfo, effectIndex: 1, key, schema});
		}
	},
);

test('an added keyframe is previewed between its neighbors', () => {
	const change = getEditorKeyframeValueChange({
		nodePathInfo,
		effectIndex: null,
		schema,
		key: 'amount',
		propStatus: keyframed,
		sourceFrame: 30,
		value: 20,
	});
	if (change === null) {
		throw new Error('Expected a change');
	}

	expect(
		getEditorKeyframeChangeOptimisticValue({propStatus: keyframed, change}),
	).toMatchObject({
		type: 'keyframed',
		status: {
			keyframes: [
				{frame: 0, value: 0},
				{frame: 30, value: 20},
				{frame: 60, value: 10},
			],
			easing: [{type: 'linear'}, {type: 'linear'}],
		},
	});
});
