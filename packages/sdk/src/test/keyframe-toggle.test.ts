import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import {
	getEditorKeyframeToggle,
	type EditorKeyframeOperation,
	type EditorOptimisticValue,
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

const keyframed = (
	frames: readonly number[],
): CanUpdateSequencePropStatusKeyframed => ({
	status: 'keyframed',
	keyframeSyntax: 'expression',
	interpolationFunction: 'interpolate',
	keyframeDisplayOffsetAdjustment: null,
	keyframes: frames.map((frame) => ({frame, value: frame})),
	easing: frames.slice(1).map(() => ({type: 'linear'})),
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
});

const toggle = (
	options: Partial<Parameters<typeof getEditorKeyframeToggle>[0]>,
) =>
	getEditorKeyframeToggle({
		nodePathInfo,
		effectIndex: null,
		track: {keyframeDisplayOffset: 0, keyframePlaybackRate: 1},
		schema,
		key: 'amount',
		propStatus: keyframed([10, 30, 90]),
		optimisticValue: null,
		defaultValue: null,
		frame: 0,
		durationInFrames: 100,
		...options,
	});

test.each<{
	name: string;
	frames: number[];
	frame: number;
	expected: (number | null)[];
}>([
	{name: 'before all', frames: [10, 30, 90], frame: 0, expected: [null, 10]},
	{name: 'on the first', frames: [10, 30, 90], frame: 10, expected: [null, 30]},
	{
		name: 'after the first',
		frames: [10, 30, 90],
		frame: 11,
		expected: [10, 30],
	},
	{
		name: 'before the second',
		frames: [10, 30, 90],
		frame: 29,
		expected: [10, 30],
	},
	{name: 'on the second', frames: [10, 30, 90], frame: 30, expected: [10, 90]},
	{name: 'on the last', frames: [10, 30, 90], frame: 90, expected: [30, null]},
	{name: 'after all', frames: [10, 30, 90], frame: 100, expected: [90, null]},
	{
		name: 'between keyframes of which some are outside of the composition',
		frames: [-10, 20, 40, 100, 120],
		frame: 30,
		expected: [20, 40],
	},
	{
		name: 'after a keyframe before the composition',
		frames: [-10, 20, 40, 100, 120],
		frame: 10,
		expected: [null, 20],
	},
	{
		name: 'before a keyframe after the composition',
		frames: [-10, 20, 40, 100, 120],
		frame: 50,
		expected: [40, null],
	},
	{
		name: 'after a keyframe after the composition',
		frames: [-10, 20, 40, 100, 120],
		frame: 120,
		expected: [40, null],
	},
	{
		name: 'before a keyframe that is rounded up',
		frames: [0, 7.5, 15],
		frame: 7,
		expected: [0, 8],
	},
	{
		name: 'on a keyframe that is rounded up',
		frames: [0, 7.5, 15],
		frame: 8,
		expected: [0, 15],
	},
	{
		name: 'after a keyframe that is rounded up',
		frames: [0, 7.5, 15],
		frame: 15,
		expected: [8, null],
	},
	{
		name: 'before a keyframe that is rounded down',
		frames: [7.4],
		frame: 0,
		expected: [null, 7],
	},
	{
		name: 'before a keyframe inside of the last frame',
		frames: [99.5],
		frame: 98,
		expected: [null, 99],
	},
	{
		name: 'on a keyframe inside of the last frame',
		frames: [99.5],
		frame: 99,
		expected: [null, null],
	},
])('the surrounding keyframes $name', ({frames, frame, expected}) => {
	const {previousFrame, nextFrame} = toggle({
		propStatus: keyframed(frames),
		frame,
	});
	expect([previousFrame, nextFrame]).toEqual(expected);
});

const fontWeight = {
	key: 'style.fontWeight',
	frame: 5,
} as const;

test.each([
	{codeValue: 650, expected: 650},
	{codeValue: '650', expected: 650},
	{codeValue: 'normal', expected: 400},
	{codeValue: 'bold', expected: 700},
	{codeValue: 'bolder', expected: null},
	{codeValue: 'lighter', expected: null},
	{codeValue: 'invalid', expected: null},
	{codeValue: Number.NaN, expected: null},
])(
	'a keyframe for the font weight $codeValue gets the value $expected',
	({codeValue, expected}) => {
		const {change} = toggle({
			...fontWeight,
			propStatus: {
				status: 'static',
				codeValue,
				keyframeDisplayOffsetAdjustment: null,
			},
		});
		expect(change?.operation ?? null).toEqual(
			expected === null ? null : {type: 'add', frame: 5, value: expected},
		);
	},
);

test.each<{
	name: string;
	options: Parameters<typeof toggle>[0];
	optimisticValue: EditorOptimisticValue | null;
	operation: EditorKeyframeOperation;
}>([
	{
		name: 'a static value',
		options: {frame: 20},
		optimisticValue: {type: 'static', value: 7},
		operation: {type: 'add', frame: 20, value: 7},
	},
	{
		name: 'keyframes',
		options: {frame: 20},
		optimisticValue: {type: 'keyframed', status: keyframed([0, 50])},
		operation: {type: 'add', frame: 20, value: 20},
	},
	{
		name: 'a font weight',
		options: fontWeight,
		optimisticValue: {type: 'static', value: 'bold'},
		operation: {type: 'add', frame: 5, value: 700},
	},
	{
		name: 'nothing',
		options: {frame: 20},
		optimisticValue: null,
		operation: {type: 'add', frame: 20, value: 20},
	},
	{
		name: 'a static value where the source has a keyframe',
		options: {frame: 30},
		optimisticValue: {type: 'static', value: 7},
		operation: {type: 'remove', frame: 30, valueWhenLastKeyframeDeleted: null},
	},
])(
	'the keyframe button while the preview shows $name',
	({options, optimisticValue, operation}) => {
		expect(toggle({...options, optimisticValue}).change?.operation).toEqual(
			operation,
		);
	},
);

const meterSchema = {
	mode: {
		type: 'enum',
		default: 'manual',
		variants: {
			manual: {
				amount: {type: 'number', default: 5, hiddenFromList: false},
			},
			automatic: {
				amount: {type: 'number', default: 10, hiddenFromList: false},
			},
		},
	},
} satisfies InteractivitySchema;

test.each<{
	name: string;
	codeValue: unknown;
	defaultValue: unknown | null;
	operation: EditorKeyframeOperation | null;
}>([
	{
		name: 'a prop that is not set gets the default of the active variant',
		codeValue: undefined,
		defaultValue: 10,
		operation: {type: 'add', frame: 20, value: 10},
	},
	{
		name: 'a prop that is not set and has no default gets no keyframe',
		codeValue: undefined,
		defaultValue: null,
		operation: null,
	},
	{
		name: 'a prop that is set keeps its value',
		codeValue: 3,
		defaultValue: 10,
		operation: {type: 'add', frame: 20, value: 3},
	},
])('$name', ({codeValue, defaultValue, operation}) => {
	expect(
		toggle({
			schema: meterSchema,
			key: 'amount',
			propStatus: {
				status: 'static',
				codeValue,
				keyframeDisplayOffsetAdjustment: null,
			},
			defaultValue,
			frame: 20,
		}).change?.operation ?? null,
	).toEqual(operation);
});

test('the default is not used for a keyframed prop', () => {
	expect(toggle({defaultValue: 99, frame: 20}).change?.operation).toEqual({
		type: 'add',
		frame: 20,
		value: 20,
	});
});
