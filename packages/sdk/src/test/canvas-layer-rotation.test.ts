import {expect, test} from 'bun:test';
import {
	Internals,
	type InteractivitySchema,
	type SequenceNodePath,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {
	getSelectedOutline3DRotationDragValues,
	getSelectedOutlineRotationDeltaDegrees,
	getSelectedOutlineRotationDragChanges,
	getSelectedOutlineRotationDragStates,
	getSelectedOutlineRotationDragValues,
	getSelectedOutlineRotationPivot,
	snapSelectedOutlineRotationDeltaDegrees,
	type SelectedOutlineRotationDragState,
} from '../canvas-layer-rotation';
import {parseCssRotationToEuler} from '../rotation-value';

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

test('Selected outline corner dragging rotates selected sequences', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const firstNodePath = makeKey(['body', 0]);
	const secondNodePath = makeKey(['body', 1]);
	const dragStates = [
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(firstNodePath),
			sourceFrame: 12,
			startDegrees: 45,
			startRotation: [0, 0, 45],
			startValue: '45deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '45deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath: firstNodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		},
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(secondNodePath),
			sourceFrame: 12,
			startDegrees: -10,
			startRotation: [0, 0, -10],
			startValue: '-10deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '-10deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath: secondNodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		},
	] satisfies SelectedOutlineRotationDragState[];

	const lastValues = getSelectedOutlineRotationDragValues({
		dragStates,
		rotationDeltaDegrees: 90,
	});

	expect(lastValues.get(dragStates[0].key)).toBe('135deg');
	expect(lastValues.get(dragStates[1].key)).toBe('80deg');
	expect(
		getSelectedOutlineRotationDragChanges({
			dragStates,
			lastValues,
		}),
	).toEqual([
		{
			type: 'static',
			fileName: '/project/src/Comp.tsx',
			nodePath: firstNodePath,
			fieldKey: 'style.rotate',
			value: '135deg',
			defaultValue: JSON.stringify('0deg'),
			schema,
		},
		{
			type: 'static',
			fileName: '/project/src/Comp.tsx',
			nodePath: secondNodePath,
			fieldKey: 'style.rotate',
			value: '80deg',
			defaultValue: JSON.stringify('0deg'),
			schema,
		},
	]);
});

test('Selected outline corner dragging rounds rotation values', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 12,
			startDegrees: 32,
			startRotation: [0, 0, 32],
			startValue: '32deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '32deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		},
	] satisfies SelectedOutlineRotationDragState[];

	const lastValues = getSelectedOutlineRotationDragValues({
		dragStates,
		rotationDeltaDegrees: 0.480832,
	});

	expect(lastValues.get(dragStates[0].key)).toBe('32.5deg');
});

test('Selected outline canvas dragging changes X and Y rotation while preserving Z', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 12,
			startDegrees: 30,
			startRotation: [10, 20, 30],
			startValue: '0.386017 0.438014 0.811871 38.630009deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '0.386017 0.438014 0.811871 38.630009deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath,
				schema,
				transform3DMode: true,
				transformOriginValue: '50% 50%',
			},
		},
	] satisfies SelectedOutlineRotationDragState[];

	const lastValues = getSelectedOutline3DRotationDragValues({
		dragStates,
		rotationXDeltaDegrees: -15,
		rotationYDeltaDegrees: 25,
	});
	const rotation = parseCssRotationToEuler(lastValues.get(dragStates[0].key)!);

	expect(rotation[0]).toBeCloseTo(-5, 4);
	expect(rotation[1]).toBeCloseTo(45, 4);
	expect(rotation[2]).toBeCloseTo(30, 4);
});

test('Selected outline corner dragging changes Z rotation while preserving X and Y', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 12,
			startDegrees: 38.630009,
			startRotation: [10, 20, 30],
			startValue: '0.386017 0.438014 0.811871 38.630009deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '0.386017 0.438014 0.811871 38.630009deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath,
				schema,
				transform3DMode: true,
				transformOriginValue: '50% 50%',
			},
		},
	] satisfies SelectedOutlineRotationDragState[];

	const lastValues = getSelectedOutlineRotationDragValues({
		dragStates,
		rotationDeltaDegrees: 15,
	});
	const rotation = parseCssRotationToEuler(lastValues.get(dragStates[0].key)!);

	expect(rotation[0]).toBeCloseTo(10, 4);
	expect(rotation[1]).toBeCloseTo(20, 4);
	expect(rotation[2]).toBeCloseTo(45, 4);
	expect(
		snapSelectedOutlineRotationDeltaDegrees({
			dragStates,
			rotationDeltaDegrees: 8,
		}),
	).toBe(15);
});

test('Selected outline corner dragging snaps rotation to 15 degree increments', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 12,
			startDegrees: 32,
			startRotation: [0, 0, 32],
			startValue: '32deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '32deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		},
	] satisfies SelectedOutlineRotationDragState[];

	const rotationDeltaDegrees = snapSelectedOutlineRotationDeltaDegrees({
		dragStates,
		rotationDeltaDegrees: 8,
	});
	const lastValues = getSelectedOutlineRotationDragValues({
		dragStates,
		rotationDeltaDegrees,
	});

	expect(rotationDeltaDegrees).toBe(13);
	expect(lastValues.get(dragStates[0].key)).toBe('45deg');
});

test('Selected outline corner dragging snaps selected rotations from the first drag state', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const firstNodePath = makeKey(['body', 0]);
	const secondNodePath = makeKey(['body', 1]);
	const dragStates = [
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(firstNodePath),
			sourceFrame: 12,
			startDegrees: 32,
			startRotation: [0, 0, 32],
			startValue: '32deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '32deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath: firstNodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		},
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(secondNodePath),
			sourceFrame: 12,
			startDegrees: -10,
			startRotation: [0, 0, -10],
			startValue: '-10deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '-10deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath: secondNodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		},
	] satisfies SelectedOutlineRotationDragState[];

	const rotationDeltaDegrees = snapSelectedOutlineRotationDeltaDegrees({
		dragStates,
		rotationDeltaDegrees: 8,
	});
	const lastValues = getSelectedOutlineRotationDragValues({
		dragStates,
		rotationDeltaDegrees,
	});

	expect(rotationDeltaDegrees).toBe(13);
	expect(lastValues.get(dragStates[0].key)).toBe('45deg');
	expect(lastValues.get(dragStates[1].key)).toBe('3deg');
});

test('Selected outline corner dragging keyframed rotation adds a keyframe at the source frame', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const dragStates = [
		{
			defaultValue: JSON.stringify('0deg'),
			key: Internals.makeSequencePropsSubscriptionKey(nodePath),
			sourceFrame: 20,
			startDegrees: 45,
			startRotation: [0, 0, 45],
			startValue: '45deg',
			target: {
				clientId: 'client',
				propStatus: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 0, value: '0deg'},
						{frame: 40, value: '90deg'},
					],
					easing: [{type: 'linear'}],
					clamping: {left: 'extend', right: 'extend'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 30,
				keyframePlaybackRate: 1,
				nodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		},
	] satisfies SelectedOutlineRotationDragState[];

	const lastValues = getSelectedOutlineRotationDragValues({
		dragStates,
		rotationDeltaDegrees: 15,
	});

	expect(lastValues.get(dragStates[0].key)).toBe('60deg');
	expect(
		getSelectedOutlineRotationDragChanges({
			dragStates,
			lastValues,
		}),
	).toEqual([
		{
			type: 'keyframed',
			fileName: '/project/src/Comp.tsx',
			nodePath,
			fieldKey: 'style.rotate',
			sourceFrame: 20,
			value: '60deg',
			schema,
		},
	]);
	expect(
		getSelectedOutlineRotationDragChanges({
			dragStates,
			lastValues: new Map([[dragStates[0].key, '45deg']]),
		}),
	).toEqual([]);
});

test('Selected outline rotation delta does not jump at the angle wrap-around', () => {
	const firstStep = getSelectedOutlineRotationDeltaDegrees({
		from: 170,
		to: 175,
	});
	const secondStep = getSelectedOutlineRotationDeltaDegrees({
		from: 175,
		to: -170,
	});

	expect(firstStep + secondStep).toBe(20);
});

test('Selected outline rotation pivot follows transform origin', () => {
	const points = [
		{x: 0, y: 0},
		{x: 100, y: 0},
		{x: 100, y: 50},
		{x: 0, y: 50},
	] as const;
	const dimensions = {width: 100, height: 50};

	expect(
		getSelectedOutlineRotationPivot({
			dimensions,
			points,
			transformOriginValue: 'center',
		}),
	).toEqual({x: 50, y: 25});
	expect(
		getSelectedOutlineRotationPivot({
			dimensions,
			points,
			transformOriginValue: 'left bottom',
		}),
	).toEqual({x: 0, y: 50});
	expect(
		getSelectedOutlineRotationPivot({
			dimensions,
			points,
			transformOriginValue: '25px top',
		}),
	).toEqual({x: 25, y: 0});
	expect(
		getSelectedOutlineRotationPivot({
			dimensions,
			points,
			transformOriginValue: 'calc(50% + 1px) center',
		}),
	).toEqual({x: 50, y: 25});
	expect(
		getSelectedOutlineRotationPivot({
			dimensions: null,
			points,
			transformOriginValue: 'left top',
		}),
	).toEqual({x: 50, y: 25});
});

test('Selected outline rotation dragging starts from the optimistic value when the status still has the old one', () => {
	const schema = {
		'style.rotate': {type: 'rotation-css', default: '0deg'},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const [dragState] = getSelectedOutlineRotationDragStates({
		dragTargets: [
			{
				clientId: 'client',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '20deg',
				},
				fieldDefault: '0deg',
				fieldSchema: schema['style.rotate'],
				keyframeDisplayOffset: 0,
				keyframePlaybackRate: 1,
				nodePath,
				schema,
				transform3DMode: false,
				transformOriginValue: '50% 50%',
			},
		],
		getDragOverrides: () => ({
			'style.rotate': Internals.makeStaticDragOverride('35deg'),
		}),
		timelinePosition: 0,
	});

	expect(dragState.startValue).toBe('35deg');
	expect(dragState.startDegrees).toBe(35);
	expect(dragState.startRotation).toEqual([0, 0, 35]);
});
