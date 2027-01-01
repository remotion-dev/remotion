import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import {
	getEditorKeyframeEasingChange,
	getKeyframeSegments,
	getTimelineKeyframeEasing,
	type TimelineKeyframeEasingResult,
} from '../keyframe-easing';
import {getTimelineKeyframes} from '../keyframe-frames';
import type {EditorKeyframeEasing} from '../keyframes';

test('easing segments connect adjacent display keyframes', () => {
	const status: CanUpdateSequencePropStatusKeyframed = {
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframeDisplayOffsetAdjustment: null,
		interpolationFunction: 'interpolate',
		keyframes: [
			{frame: 0, value: 2},
			{frame: 30, value: 3},
			{frame: 60, value: 4},
		],
		easing: [{type: 'linear'}, {type: 'linear'}],
		clamping: {left: 'extend', right: 'extend'},
		posterize: undefined,
		output: undefined,
		outputType: null,
	};

	expect(getKeyframeSegments(getTimelineKeyframes(status, 30))).toEqual([
		{segmentIndex: 0, fromFrame: 30, toFrame: 60},
		{segmentIndex: 1, fromFrame: 60, toFrame: 90},
	]);
});

const keyframedStatus = (
	overrides: Partial<CanUpdateSequencePropStatusKeyframed> = {},
): CanUpdateSequencePropStatusKeyframed => ({
	status: 'keyframed',
	keyframeSyntax: 'expression',
	keyframeDisplayOffsetAdjustment: null,
	interpolationFunction: 'interpolate',
	keyframes: [
		{frame: 0, value: 0},
		{frame: 30, value: 1},
		{frame: 60, value: 0},
	],
	easing: [{type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
	...overrides,
});

const easingSchema: InteractivitySchema = {
	opacity: {type: 'number', default: 1, hiddenFromList: false},
	count: {type: 'number', integer: true, default: 0, hiddenFromList: false},
	visible: {type: 'boolean', default: true},
};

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

test.each([
	{
		name: 'the easing of a segment',
		key: 'opacity',
		propStatus: keyframedStatus(),
		segmentIndex: 0,
		expected: {
			canEdit: true,
			easing: {type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
		},
	},
	{
		name: 'a segment without an easing in the source is linear',
		key: 'opacity',
		propStatus: keyframedStatus(),
		segmentIndex: 1,
		expected: {canEdit: true, easing: {type: 'linear'}},
	},
	{
		name: 'a segment after the last keyframe',
		key: 'opacity',
		propStatus: keyframedStatus(),
		segmentIndex: 2,
		expected: {canEdit: false, reason: 'segment-not-found'},
	},
	{
		name: 'a negative segment index',
		key: 'opacity',
		propStatus: keyframedStatus(),
		segmentIndex: -1,
		expected: {canEdit: false, reason: 'segment-not-found'},
	},
	{
		name: 'a fractional segment index',
		key: 'opacity',
		propStatus: keyframedStatus(),
		segmentIndex: 0.5,
		expected: {canEdit: false, reason: 'segment-not-found'},
	},
	{
		name: 'a static prop',
		key: 'opacity',
		propStatus: {
			status: 'static',
			codeValue: 1,
			keyframeDisplayOffsetAdjustment: null,
		},
		segmentIndex: 0,
		expected: {canEdit: false, reason: 'not-keyframed'},
	},
	{
		name: 'a prop without a status',
		key: 'opacity',
		propStatus: null,
		segmentIndex: 0,
		expected: {canEdit: false, reason: 'not-keyframed'},
	},
	{
		name: 'a boolean holds its value',
		key: 'visible',
		propStatus: keyframedStatus({
			keyframes: [
				{frame: 0, value: true},
				{frame: 30, value: false},
			],
			easing: [],
		}),
		segmentIndex: 0,
		expected: {canEdit: false, reason: 'easing-not-editable'},
	},
	{
		name: 'an integer holds its value',
		key: 'count',
		propStatus: keyframedStatus(),
		segmentIndex: 0,
		expected: {canEdit: false, reason: 'easing-not-editable'},
	},
] satisfies {
	name: string;
	key: string;
	propStatus: CanUpdateSequencePropStatus | null;
	segmentIndex: number;
	expected: TimelineKeyframeEasingResult;
}[])('$name', ({key, propStatus, segmentIndex, expected}) => {
	expect(
		getTimelineKeyframeEasing({
			schema: easingSchema,
			key,
			propStatus,
			segmentIndex,
		}),
	).toEqual(expected);

	if (propStatus === null) {
		return;
	}

	const easing: EditorKeyframeEasing = {type: 'step1'};
	expect(
		getEditorKeyframeEasingChange({
			nodePathInfo,
			effectIndex: 2,
			schema: easingSchema,
			key,
			propStatus,
			segmentIndex,
			easing,
		}),
	).toEqual(
		expected.canEdit
			? {
					canEdit: true,
					change: {
						nodePathInfo,
						effectIndex: 2,
						key,
						schema: easingSchema,
						operation: {type: 'easing', segmentIndex, easing},
					},
				}
			: expected,
	);
});
