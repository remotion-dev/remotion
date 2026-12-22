import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import {
	getEditorKeyframeChangeOptimisticValue,
	getEditorKeyframeSettings,
	getEditorKeyframeSettingsChange,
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
	'style.opacity': {type: 'number', default: 1, hiddenFromList: false},
} satisfies InteractivitySchema;

const propStatus: CanUpdateSequencePropStatusKeyframed = {
	status: 'keyframed',
	keyframeSyntax: 'expression',
	interpolationFunction: 'interpolate',
	keyframeDisplayOffsetAdjustment: null,
	keyframes: [
		{frame: 0, value: 0},
		{frame: 10, value: 1},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: 3,
	output: undefined,
	outputType: null,
};

test.each([
	[NaN, undefined],
	[Infinity, undefined],
	[0, undefined],
	[-2, undefined],
	[null, undefined],
	[5, 5],
])('a posterize of %p is written as %p', (posterize, written) => {
	const change = getEditorKeyframeSettingsChange({
		nodePathInfo,
		effectIndex: null,
		schema,
		key: 'style.opacity',
		propStatus,
		settings: {...getEditorKeyframeSettings(propStatus), posterize},
	});

	expect(change.operation).toEqual({
		type: 'settings',
		clamping: {left: 'extend', right: 'extend'},
		posterize: written,
		output: 'linear',
	});
	const optimistic = getEditorKeyframeChangeOptimisticValue({
		propStatus,
		change,
	});
	expect(
		optimistic?.type === 'keyframed'
			? optimistic.status.posterize
			: 'not keyframed',
	).toBe(written);
});
