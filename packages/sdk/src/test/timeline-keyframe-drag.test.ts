import {expect, test} from 'bun:test';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import {
	getKeyframesForTimelineEasingDrag,
	getTimelineKeyframeDragKey,
	getTimelineSelectionsAfterEasingKeyframeDrag,
} from '../timeline-keyframe-drag';

const nodePathInfo: SequenceNodePathInfo = {
	sequenceSubscriptionKey: {
		absolutePath: '/project/src/Comp.tsx',
		nodePath: ['body', 0],
		sequenceKeys: ['from', 'durationInFrames'],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys: ['controls', 'opacity'],
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
};

test('timeline keyframe drag keys follow the current display frame', () => {
	expect(
		getTimelineKeyframeDragKey({
			nodePathInfo,
			frame: 30,
		}),
	).not.toBe(
		getTimelineKeyframeDragKey({
			nodePathInfo,
			frame: 60,
		}),
	);
});

test('Dragging an easing segment drags selected keyframes', () => {
	const selectedKeyframeA = {
		type: 'keyframe' as const,
		nodePathInfo,
		frame: 10,
	};
	const selectedKeyframeB = {
		type: 'keyframe' as const,
		nodePathInfo,
		frame: 30,
	};
	const easing = {
		type: 'easing' as const,
		nodePathInfo,
		fromFrame: 10,
		toFrame: 20,
		segmentIndex: 0,
	};

	expect(
		getKeyframesForTimelineEasingDrag({
			currentSelections: [selectedKeyframeA, selectedKeyframeB],
			interaction: {mode: 'replace'},
			selectionItem: easing,
			selected: false,
		}),
	).toEqual([selectedKeyframeA, selectedKeyframeB]);
});

test('Dragging only selected easing segments drags connected keyframes', () => {
	const easingA = {
		type: 'easing' as const,
		nodePathInfo,
		fromFrame: 10,
		toFrame: 20,
		segmentIndex: 0,
	};
	const easingB = {
		type: 'easing' as const,
		nodePathInfo: {...nodePathInfo},
		fromFrame: 20,
		toFrame: 30,
		segmentIndex: 1,
	};

	expect(
		getKeyframesForTimelineEasingDrag({
			currentSelections: [easingA, easingB],
			interaction: {mode: 'replace'},
			selectionItem: easingA,
			selected: true,
		}),
	).toEqual([
		{
			type: 'keyframe',
			nodePathInfo: easingA.nodePathInfo,
			frame: 10,
		},
		{
			type: 'keyframe',
			nodePathInfo: easingA.nodePathInfo,
			frame: 20,
		},
		{
			type: 'keyframe',
			nodePathInfo: easingB.nodePathInfo,
			frame: 30,
		},
	]);
});

test('Easing keyframe drag preserves selected item types at moved frames', () => {
	const selectedKeyframe = {
		type: 'keyframe' as const,
		nodePathInfo,
		frame: 10,
	};
	const selectedEasing = {
		type: 'easing' as const,
		nodePathInfo,
		fromFrame: 10,
		toFrame: 20,
		segmentIndex: 0,
	};

	expect(
		getTimelineSelectionsAfterEasingKeyframeDrag({
			delta: 5,
			selections: [selectedKeyframe, selectedEasing],
			targets: [
				{nodePathInfo, frame: 10},
				{nodePathInfo, frame: 20},
			],
		}),
	).toEqual([
		{
			...selectedKeyframe,
			frame: 15,
		},
		{
			...selectedEasing,
			fromFrame: 15,
			toFrame: 25,
		},
	]);
});
