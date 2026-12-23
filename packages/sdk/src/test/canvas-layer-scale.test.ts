import {expect, test} from 'bun:test';
import {
	Internals,
	type InteractivitySchema,
	type SequenceNodePath,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {
	getSelectedOutlineScaleDragChanges,
	getSelectedOutlineScaleDragStates,
	getSelectedOutlineScaleDragValues,
	getSelectedOutlineScaleEdgeInfo,
	type SelectedOutlineScaleDragState,
} from '../canvas-layer-scale';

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

test('Selected outline edge dragging scales one axis when scale is unlinked', () => {
	const schema = {
		'style.scale': {type: 'scale', default: 1, max: 100},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify(1),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 0,
			startX: 2,
			startY: 3,
			startZ: 1,
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '2 3',
				},
				fieldDefault: 1,
				fieldSchema: schema['style.scale'],
				keyframeDisplayOffset: 0,
				keyframePlaybackRate: 1,
				linked: false,
				nodePath,
				schema,
			},
		},
	] satisfies SelectedOutlineScaleDragState[];

	const lastValues = getSelectedOutlineScaleDragValues({
		dragStates,
		axis: 'x',
		scaleFactor: 1.25,
	});

	expect(lastValues.get(dragStates[0].key)).toBe('2.5 3');
	expect(
		getSelectedOutlineScaleDragChanges({
			dragStates,
			lastValues,
		}),
	).toEqual([
		{
			type: 'static',
			fileName: '/project/src/Comp.tsx',
			nodePath,
			fieldKey: 'style.scale',
			value: '2.5 3',
			defaultValue: JSON.stringify(1),
			schema,
		},
	]);

	const negativeValues = getSelectedOutlineScaleDragValues({
		dragStates,
		axis: 'x',
		scaleFactor: -0.5,
	});

	expect(negativeValues.get(dragStates[0].key)).toBe('-1 3');
});

test('Selected outline edge dragging rounds scale values', () => {
	const schema = {
		'style.scale': {type: 'scale', default: 1, max: 100},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify(1),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 0,
			startX: 2,
			startY: 3,
			startZ: 1,
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '2 3',
				},
				fieldDefault: 1,
				fieldSchema: schema['style.scale'],
				keyframeDisplayOffset: 0,
				keyframePlaybackRate: 1,
				linked: false,
				nodePath,
				schema,
			},
		},
	] satisfies SelectedOutlineScaleDragState[];

	const lastValues = getSelectedOutlineScaleDragValues({
		dragStates,
		axis: 'x',
		scaleFactor: 1 / 3,
	});

	expect(lastValues.get(dragStates[0].key)).toBe('0.667 3');
});

test('Selected outline edge dragging preserves aspect ratio when scale is linked', () => {
	const schema = {
		'style.scale': {type: 'scale', default: 1, max: 100},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify(1),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 0,
			startX: 2,
			startY: 3,
			startZ: 1,
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '2 3',
				},
				fieldDefault: 1,
				fieldSchema: schema['style.scale'],
				keyframeDisplayOffset: 0,
				keyframePlaybackRate: 1,
				linked: true,
				nodePath,
				schema,
			},
		},
	] satisfies SelectedOutlineScaleDragState[];

	const lastValues = getSelectedOutlineScaleDragValues({
		dragStates,
		axis: 'x',
		scaleFactor: 1.25,
	});

	expect(lastValues.get(dragStates[0].key)).toBe('2.5 3.75');
});

test('Selected outline scale edges project pointer movement onto the edge normal', () => {
	const points = [
		{x: 0, y: 0},
		{x: 100, y: 0},
		{x: 100, y: 50},
		{x: 0, y: 50},
	] as const;
	const right = getSelectedOutlineScaleEdgeInfo(points, 'right');
	const top = getSelectedOutlineScaleEdgeInfo(points, 'top');

	expect(right?.axis).toBe('x');
	expect(right?.cursor).toBe('ew-resize');
	expect(right?.extent).toBe(100);
	expect(right?.normal).toEqual({x: 1, y: 0});
	expect(top?.axis).toBe('y');
	expect(top?.cursor).toBe('ns-resize');
	expect(top?.extent).toBe(50);
	expect(top?.normal).toEqual({x: 0, y: -1});
});

test('Selected outline scale edge cursors follow rotated outlines', () => {
	const rotated90Degrees = [
		{x: 0, y: 0},
		{x: 0, y: 100},
		{x: -50, y: 100},
		{x: -50, y: 0},
	] as const;
	const rotated45Degrees = [
		{x: 0, y: 0},
		{x: 100, y: 100},
		{x: 50, y: 150},
		{x: -50, y: 50},
	] as const;

	expect(
		getSelectedOutlineScaleEdgeInfo(rotated90Degrees, 'right')?.cursor,
	).toBe('ns-resize');
	expect(getSelectedOutlineScaleEdgeInfo(rotated90Degrees, 'top')?.cursor).toBe(
		'ew-resize',
	);
	expect(
		getSelectedOutlineScaleEdgeInfo(rotated45Degrees, 'right')?.cursor,
	).toBe('nwse-resize');
	expect(getSelectedOutlineScaleEdgeInfo(rotated45Degrees, 'top')?.cursor).toBe(
		'nesw-resize',
	);
});

test('Selected outline edge dragging starts from the optimistic value when the status still has the old one', () => {
	const schema = {
		'style.scale': {type: 'scale', default: 1, max: 100},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const [dragState] = getSelectedOutlineScaleDragStates({
		dragTargets: [
			{
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '2 3',
				},
				fieldDefault: 1,
				fieldSchema: schema['style.scale'],
				keyframeDisplayOffset: 0,
				keyframePlaybackRate: 1,
				linked: false,
				nodePath,
				schema,
			},
		],
		getDragOverrides: () => ({
			'style.scale': Internals.makeStaticDragOverride('4 5'),
		}),
		timelinePosition: 0,
	});

	expect(dragState.startX).toBe(4);
	expect(dragState.startY).toBe(5);
});
