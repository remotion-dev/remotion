import {expect, test} from 'bun:test';
import type {SequenceNodePath, SequencePropsSubscriptionKey} from 'remotion';
import {
	getSelectedCropInfo,
	getSelectedTransformOriginInfo,
} from '../canvas-handle-mode';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import {getEditorSequenceSelectionKey as getTimelineSequenceSelectionKey} from '../selection';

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

test('Transform origin easing selection targets the transform origin handle', () => {
	const transformOriginNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'style', 'transformOrigin'],
	);

	expect(
		getSelectedTransformOriginInfo([
			{
				type: 'easing',
				nodePathInfo: transformOriginNodePathInfo,
				fromFrame: 12,
				toFrame: 24,
				segmentIndex: 0,
			},
		]),
	).toEqual({
		sequenceKey: getTimelineSequenceSelectionKey(transformOriginNodePathInfo),
		displayFrame: 12,
	});
});

test('Crop prop and keyframe selections target crop handles', () => {
	const cropNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'cropLeft'],
	);
	const sequenceKey = getTimelineSequenceSelectionKey(cropNodePathInfo);

	expect(
		getSelectedCropInfo([
			{
				type: 'sequence-prop',
				nodePathInfo: cropNodePathInfo,
				key: 'cropLeft',
			},
		]),
	).toEqual({sequenceKey, displayFrame: null});
	expect(
		getSelectedCropInfo([
			{
				type: 'keyframe',
				nodePathInfo: cropNodePathInfo,
				frame: 18,
			},
		]),
	).toEqual({sequenceKey, displayFrame: 18});
	expect(
		getSelectedCropInfo([
			{
				type: 'sequence-prop',
				nodePathInfo: cropNodePathInfo,
				key: 'style.opacity',
			},
		]),
	).toBe(null);
});
