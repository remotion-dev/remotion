import {expect, test} from 'bun:test';
import type {CanUpdateSequencePropsResponse} from 'remotion';
import {
	canMoveKeyframesWithoutCollisions,
	optimisticMoveEffectKeyframes,
	optimisticMoveSequenceKeyframes,
} from '../optimistic-move-keyframe';

const previous: CanUpdateSequencePropsResponse<number> = {
	durationDependentKeyframes: null,
	effectsSource: 'editable',
	canUpdate: true,
	props: {
		scale: {
			status: 'keyframed',
			keyframeSyntax: 'expression',
			keyframeDisplayOffsetAdjustment: null,
			interpolationFunction: 'interpolate',
			keyframes: [
				{frame: 0, value: 1},
				{frame: 20, value: 2},
				{frame: 40, value: 3},
			],
			easing: [{type: 'linear'}, {type: 'linear'}],
			clamping: {left: 'extend', right: 'extend'},
			posterize: undefined,
			output: undefined,
			outputType: null,
		},
	},
	effects: [
		{
			canUpdate: true,
			effectIndex: 0,
			callee: 'blur',
			importPath: null,
			hasUnlistedParams: false,
			props: {
				amount: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 0, value: 0.2},
						{frame: 20, value: 0.5},
					],
					easing: [{type: 'linear'}],
					clamping: {left: 'extend', right: 'extend'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
			},
		},
	],
};

test('optimisticMoveSequenceKeyframes moves multiple keyframes in one field', () => {
	const updated = optimisticMoveSequenceKeyframes({
		videoConfigValues: null,
		previous,
		keyframes: [
			{fieldKey: 'scale', fromFrame: 0, toFrame: 10},
			{fieldKey: 'scale', fromFrame: 20, toFrame: 30},
		],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 10, value: 1},
		{frame: 30, value: 2},
		{frame: 40, value: 3},
	]);
	expect(status.easing).toEqual([{type: 'linear'}, {type: 'linear'}]);
});

test('optimisticMoveSequenceKeyframes resorts when moving past an adjacent keyframe', () => {
	const updated = optimisticMoveSequenceKeyframes({
		videoConfigValues: null,
		previous,
		keyframes: [{fieldKey: 'scale', fromFrame: 0, toFrame: 30}],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 20, value: 2},
		{frame: 30, value: 1},
		{frame: 40, value: 3},
	]);
	expect(status.easing).toEqual([{type: 'linear'}, {type: 'linear'}]);
});

test('optimisticMoveSequenceKeyframes keeps the easing with its line when the line moves past a keyframe', () => {
	const bezier = {type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1} as const;
	const scale = previous.canUpdate ? previous.props.scale : null;
	if (!scale || scale.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	const updated = optimisticMoveSequenceKeyframes({
		videoConfigValues: null,
		previous: {
			...previous,
			props: {
				scale: {
					...scale,
					keyframes: [
						{frame: 0, value: 0},
						{frame: 20, value: 30},
						{frame: 60, value: 60},
						{frame: 100, value: 100},
					],
					easing: [bezier, {type: 'linear'}, {type: 'linear'}],
				},
			},
		},
		keyframes: [
			{fieldKey: 'scale', fromFrame: 0, toFrame: 70},
			{fieldKey: 'scale', fromFrame: 20, toFrame: 90},
		],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 60, value: 60},
		{frame: 70, value: 0},
		{frame: 90, value: 30},
		{frame: 100, value: 100},
	]);
	expect(status.easing).toEqual([{type: 'linear'}, bezier, {type: 'linear'}]);
});

test('optimisticMoveSequenceKeyframes keeps the easing of a line that did not move when the last keyframe moves to the front', () => {
	const first = {type: 'bezier', x1: 0.1, y1: 0, x2: 1, y2: 1} as const;
	const second = {type: 'bezier', x1: 0.2, y1: 0, x2: 1, y2: 1} as const;
	const third = {type: 'bezier', x1: 0.3, y1: 0, x2: 1, y2: 1} as const;
	const scale = previous.canUpdate ? previous.props.scale : null;
	if (!scale || scale.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	const updated = optimisticMoveSequenceKeyframes({
		videoConfigValues: null,
		previous: {
			...previous,
			props: {
				scale: {
					...scale,
					keyframes: [
						{frame: 0, value: 0},
						{frame: 20, value: 30},
						{frame: 60, value: 60},
						{frame: 100, value: 100},
					],
					easing: [first, second, third],
				},
			},
		},
		keyframes: [{fieldKey: 'scale', fromFrame: 100, toFrame: 10}],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 0, value: 0},
		{frame: 10, value: 100},
		{frame: 20, value: 30},
		{frame: 60, value: 60},
	]);
	expect(status.easing).toEqual([first, third, second]);
});

test('optimisticMoveSequenceKeyframes replaces an existing keyframe', () => {
	const updated = optimisticMoveSequenceKeyframes({
		videoConfigValues: null,
		previous,
		keyframes: [{fieldKey: 'scale', fromFrame: 0, toFrame: 20}],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 20, value: 1},
		{frame: 40, value: 3},
	]);
	expect(status.easing).toEqual([{type: 'linear'}]);
});

test('canMoveKeyframesWithoutCollisions allows moving onto a frame vacated by another selected keyframe', () => {
	const status = previous.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(
		canMoveKeyframesWithoutCollisions({
			status,
			moves: [
				{fromFrame: 0, toFrame: 20},
				{fromFrame: 20, toFrame: 30},
			],
		}),
	).toBe(true);
});

test('optimisticMoveSequenceKeyframes allows moving keyframes before frame 0', () => {
	const updated = optimisticMoveSequenceKeyframes({
		videoConfigValues: null,
		previous,
		keyframes: [{fieldKey: 'scale', fromFrame: 0, toFrame: -12}],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: -12, value: 1},
		{frame: 20, value: 2},
		{frame: 40, value: 3},
	]);
});

test('optimisticMoveEffectKeyframes moves effect keyframes', () => {
	const updated = optimisticMoveEffectKeyframes({
		videoConfigValues: null,
		previous,
		keyframes: [
			{effectIndex: 0, fieldKey: 'amount', fromFrame: 0, toFrame: 12},
		],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const effect = updated.effects[0];
	if (!effect.canUpdate) {
		throw new Error('expected updateable effect');
	}

	const status = effect.props.amount;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 12, value: 0.2},
		{frame: 20, value: 0.5},
	]);
});

test('optimisticMoveEffectKeyframes replaces an existing keyframe', () => {
	const updated = optimisticMoveEffectKeyframes({
		videoConfigValues: null,
		previous,
		keyframes: [
			{effectIndex: 0, fieldKey: 'amount', fromFrame: 0, toFrame: 20},
		],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const effect = updated.effects[0];
	if (!effect.canUpdate) {
		throw new Error('expected updateable effect');
	}

	const status = effect.props.amount;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([{frame: 20, value: 0.2}]);
	expect(status.easing).toEqual([]);
});

test('optimisticMoveEffectKeyframes allows moving keyframes beyond the sequence range', () => {
	const updated = optimisticMoveEffectKeyframes({
		videoConfigValues: null,
		previous,
		keyframes: [
			{effectIndex: 0, fieldKey: 'amount', fromFrame: 20, toFrame: 140},
		],
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const effect = updated.effects[0];
	if (!effect.canUpdate) {
		throw new Error('expected updateable effect');
	}

	const status = effect.props.amount;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 0, value: 0.2},
		{frame: 140, value: 0.5},
	]);
});
