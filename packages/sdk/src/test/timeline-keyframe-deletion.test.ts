import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import {
	getTimelineKeyframeDeletions,
	type SequenceNodePathInfo,
	type TimelineKeyframeProp,
} from '../index';
import {withKeyframeTiming} from '../keyframe-ranges';

const makeNodePathInfo = (auxiliaryKeys: string[]): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath: '/video.tsx',
		nodePath: ['body', 0],
		sequenceKeys: [],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys,
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

const schema = {
	amount: {type: 'number', default: 1, hiddenFromList: false},
} satisfies InteractivitySchema;

const keyframed: CanUpdateSequencePropStatusKeyframed = {
	status: 'keyframed',
	keyframeSyntax: 'expression',
	interpolationFunction: 'interpolate',
	keyframeDisplayOffsetAdjustment: null,
	keyframes: [
		{frame: 10, value: 10},
		{frame: 20, value: 20},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
};

const getDeletions = ({
	frames,
	effectIndexes = [null],
	playheadFrame = 15,
	...prop
}: Partial<TimelineKeyframeProp> & {
	readonly frames: readonly number[];
	readonly effectIndexes?: readonly (number | null)[];
	readonly playheadFrame?: number;
}) =>
	getTimelineKeyframeDeletions({
		keyframes: effectIndexes.flatMap((effectIndex) =>
			frames.map((frame) => ({
				nodePathInfo: makeNodePathInfo(
					effectIndex === null
						? ['controls', 'amount']
						: ['effects', String(effectIndex), 'amount'],
				),
				frame,
			})),
		),
		getKeyframeProp: ({nodePathInfo: {auxiliaryKeys}}) => ({
			nodePathInfo: makeNodePathInfo([]),
			effectIndex:
				auxiliaryKeys[0] === 'effects' ? Number(auxiliaryKeys[1]) : null,
			track: {keyframeDisplayOffset: 0, keyframePlaybackRate: 1},
			schema,
			key: 'amount',
			propStatus: keyframed,
			...prop,
		}),
		playheadFrame,
	}).map(({effectIndex, operation}) => [
		effectIndex,
		operation.frame,
		operation.valueWhenLastKeyframeDeleted,
	]);

// Every change is written as the effect, the frame and the remaining value.
test.each<{
	name: string;
	options: Parameters<typeof getDeletions>[0];
	expected: unknown[][];
}>([
	{
		name: 'all keyframes leave the value at the playhead',
		options: {frames: [10, 20]},
		expected: [
			[null, 10, 15],
			[null, 20, 15],
		],
	},
	{
		name: 'an equal keyframe of a prop and of two effects',
		options: {frames: [10], effectIndexes: [null, 0, 1]},
		expected: [
			[null, 10, 15],
			[0, 10, 15],
			[1, 10, 15],
		],
	},
	{
		name: 'a keyframe that is selected twice',
		options: {frames: [10, 10], effectIndexes: [null, 0]},
		expected: [
			[null, 10, 15],
			[0, 10, 15],
		],
	},
	{
		name: 'a keyframe of a layer that starts late at double speed',
		options: {
			frames: [35],
			effectIndexes: [null, 0],
			playheadFrame: 37,
			track: {keyframeDisplayOffset: 30, keyframePlaybackRate: 2},
		},
		expected: [
			[null, 10, 14],
			[0, 10, 14],
		],
	},
	{
		// 45 * 1.4 is 62.99999999999999. Only a prop of the element is read at the
		// keyframe itself.
		name: 'a keyframe while only rounding separates the playhead from the next one',
		options: {
			frames: [0],
			effectIndexes: [null, 0],
			playheadFrame: 45,
			track: {keyframeDisplayOffset: 0, keyframePlaybackRate: 1.4},
			propStatus: {
				...keyframed,
				keyframes: [
					{frame: 0, value: 1},
					{frame: 63, value: 2},
				],
				easing: [{type: 'step1'}],
			},
		},
		expected: [
			[null, 0, 2],
			[0, 0, 1],
		],
	},
	{
		name: 'only the selected keyframes that the source still has',
		options: {frames: [12, 20]},
		expected: [[null, 20, 15]],
	},
	{
		name: 'a keyframe of a prop that is not keyframed any more',
		options: {
			frames: [10],
			propStatus: {
				status: 'static',
				codeValue: 1,
				keyframeDisplayOffsetAdjustment: null,
			},
		},
		expected: [],
	},
])('deletes $name', ({options, expected}) => {
	expect(getDeletions(options)).toEqual(expected);
});

// The last keyframes of a color leave the color at the playhead.
test.each<{
	name: string;
	values: readonly string[];
	playheadFrame: number;
	expected: string;
}>([
	{
		name: 'on a keyframe as it is written',
		values: ['#f00', '#00f'],
		playheadFrame: 10,
		expected: '#f00',
	},
	{
		name: 'before the first keyframe as it is written',
		values: ['#f00', '#00f'],
		playheadFrame: 0,
		expected: '#f00',
	},
	{
		name: 'after the last keyframe as it is written',
		values: ['#f00', 'blue'],
		playheadFrame: 30,
		expected: 'blue',
	},
	{
		name: 'between opaque hex keyframes as hex',
		values: ['#f00', '#0000ff'],
		playheadFrame: 15,
		expected: '#800080',
	},
	{
		name: 'between hex keyframes with an opaque alpha as hex',
		values: ['#f00f', '#0000ffff'],
		playheadFrame: 15,
		expected: '#800080',
	},
	{
		name: 'between other keyframes as rgba()',
		values: ['#f00', 'blue'],
		playheadFrame: 15,
		expected: 'rgba(128, 0, 128, 1)',
	},
])('deletes color keyframes $name', ({values, playheadFrame, expected}) => {
	expect(
		getDeletions({
			frames: [10, 20],
			playheadFrame,
			schema: {amount: {type: 'color', default: '#000000'}},
			propStatus: {
				...keyframed,
				interpolationFunction: 'interpolateColors',
				keyframes: [
					{frame: 10, value: values[0]},
					{frame: 20, value: values[1]},
				],
			},
		}),
	).toEqual([
		[null, 10, expected],
		[null, 20, expected],
	]);
});

test('a callback keyframe that a loop shows twice is deleted once', () => {
	const propStatus = withKeyframeTiming(
		{...keyframed, keyframeSyntax: 'frame-callback'},
		{
			callback: () => [
				{from: 0, end: 30, source: 0, rate: 1, clockSegment: 0},
				{from: 30, end: 60, source: 0, rate: 1, clockSegment: 1},
			],
			expression: null,
		},
	);
	expect(
		getDeletions({frames: [10, 40], playheadFrame: 45, propStatus}),
	).toEqual([[null, 10, 15]]);
	// Nothing is mounted there.
	expect(getDeletions({frames: [70], propStatus})).toEqual([]);
	expect(getDeletions({frames: [10], playheadFrame: 70, propStatus})).toEqual([
		[null, 10, null],
	]);
});

test('a keyframe without a known prop is left out', () => {
	expect(
		getTimelineKeyframeDeletions({
			keyframes: [{nodePathInfo: makeNodePathInfo([]), frame: 10}],
			getKeyframeProp: () => null,
			playheadFrame: 0,
		}),
	).toEqual([]);
});
