import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropsResponse,
	InteractivitySchema,
} from 'remotion';
import {
	optimisticAddEffectKeyframe,
	optimisticAddSequenceKeyframe,
} from '../optimistic-add-keyframe';

test('optimisticAddSequenceKeyframe converts a static prop to a single keyframe', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			opacity: {
				status: 'static',
				codeValue: 0.5,
				keyframeDisplayOffsetAdjustment: 5,
			},
		},
		effects: [],
	};

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'opacity',
		frame: 25,
		value: 0.75,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.opacity;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([{frame: 25, value: 0.75}]);
	expect(status.easing).toEqual([]);
	expect(status.clamping).toEqual({left: 'clamp', right: 'clamp'});
	expect(status.keyframeDisplayOffsetAdjustment).toBe(5);
});

test('optimisticAddSequenceKeyframe adds a missing prop before keyframing it', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {},
		effects: [],
	};
	const schema = {
		opacity: {
			type: 'number',
			default: 1,
			hiddenFromList: false,
		},
	} satisfies InteractivitySchema;

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'opacity',
		frame: 25,
		value: 0.75,
		schema,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.opacity;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([{frame: 25, value: 0.75}]);
	expect(status.interpolationFunction).toBe('interpolate');
});

test('optimisticAddSequenceKeyframe uses interpolate for translate fields', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			'style.translate': {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: '0px 59px',
			},
		},
		effects: [],
	};
	const schema = {
		'style.translate': {
			type: 'translate',
			default: '0px 0px',
		},
	} satisfies InteractivitySchema;

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'style.translate',
		frame: 44,
		value: '0px 59px',
		schema,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props['style.translate'];
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.interpolationFunction).toBe('interpolate');
	expect(status.keyframes).toEqual([{frame: 44, value: '0px 59px'}]);
	expect(status.clamping).toEqual({left: 'clamp', right: 'clamp'});
});

test('optimisticAddSequenceKeyframe keeps the font-weight output type of a font-weight keyword', () => {
	const schema = {
		'style.fontWeight': {
			type: 'font-weight',
			default: 400,
		},
	} satisfies InteractivitySchema;
	const firstKeyframe = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous: {
			durationDependentKeyframes: null,
			canUpdate: true,
			props: {
				'style.fontWeight': {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 'bold',
				},
			},
			effects: [],
			effectsSource: 'editable',
		},
		fieldKey: 'style.fontWeight',
		frame: 0,
		value: 'bold',
		schema,
	});
	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous: firstKeyframe,
		fieldKey: 'style.fontWeight',
		frame: 30,
		value: 'normal',
		schema,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props['style.fontWeight'];
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 0, value: 'bold'},
		{frame: 30, value: 'normal'},
	]);
	expect(status.outputType).toBe('font-weight');
});

test('optimisticAddSequenceKeyframe uses interpolate for rotation-css fields', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			'style.rotate': {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: '0deg',
			},
		},
		effects: [],
	};
	const schema = {
		'style.rotate': {
			type: 'rotation-css',
			default: '0deg',
		},
	} satisfies InteractivitySchema;

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'style.rotate',
		frame: 44,
		value: '19deg',
		schema,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props['style.rotate'];
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.interpolationFunction).toBe('interpolate');
	expect(status.keyframes).toEqual([{frame: 44, value: '19deg'}]);
	expect(status.clamping).toEqual({left: 'clamp', right: 'clamp'});
});

test('optimisticAddSequenceKeyframe ignores non-keyframable fields', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			playbackRate: {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 1,
			},
		},
		effects: [],
	};
	const schema = {
		playbackRate: {
			type: 'number',
			default: 1,
			hiddenFromList: false,
			keyframable: false,
		},
	} satisfies InteractivitySchema;

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'playbackRate',
		frame: 25,
		value: 2,
		schema,
	});

	expect(updated).toEqual(previous);
});

test('optimisticAddSequenceKeyframe ignores enum fields', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			layout: {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 'absolute-fill',
			},
		},
		effects: [],
	};
	const schema = {
		layout: {
			type: 'enum',
			default: 'absolute-fill',
			variants: {
				'absolute-fill': {},
				none: {},
			},
		},
	} satisfies InteractivitySchema;

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'layout',
		frame: 25,
		value: 'none',
		schema,
	});

	expect(updated).toEqual(previous);
});

test('optimisticAddSequenceKeyframe uses hold easing for enabled enum fields', () => {
	const schema = {
		cursor: {
			type: 'enum',
			default: 'default',
			keyframable: true,
			variants: {
				default: {},
				'ne-resize': {},
			},
		},
	} satisfies InteractivitySchema;
	const initial: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			cursor: {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 'default',
			},
		},
		effects: [],
	};
	const withFirstKeyframe = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous: initial,
		fieldKey: 'cursor',
		frame: 0,
		value: 'default',
		schema,
	});
	const withSecondKeyframe = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous: withFirstKeyframe,
		fieldKey: 'cursor',
		frame: 100,
		value: 'ne-resize',
		schema,
	});

	if (!withSecondKeyframe.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = withSecondKeyframe.props.cursor;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.interpolationFunction).toBe('interpolate');
	expect(status.keyframes).toEqual([
		{frame: 0, value: 'default'},
		{frame: 100, value: 'ne-resize'},
	]);
	expect(status.easing).toEqual([{type: 'step1'}]);
});

test('optimisticAddSequenceKeyframe appends a keyframe to an existing interpolation', () => {
	const previous: CanUpdateSequencePropsResponse = {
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
					{frame: 60, value: 2},
				],
				easing: [{type: 'linear'}],
				clamping: {left: 'extend', right: 'extend'},
				posterize: undefined,
				output: undefined,
				outputType: null,
			},
		},
		effects: [],
	};

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'scale',
		frame: 30,
		value: 1.5,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 0, value: 1},
		{frame: 30, value: 1.5},
		{frame: 60, value: 2},
	]);
	expect(status.easing).toEqual([{type: 'linear'}, {type: 'linear'}]);
});

test('optimisticAddSequenceKeyframe duplicates the easing for the split segment', () => {
	const previous: CanUpdateSequencePropsResponse = {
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
					{frame: 31, value: 2},
					{frame: 60, value: 3},
				],
				easing: [
					{type: 'linear'},
					{type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
				],
				clamping: {left: 'extend', right: 'extend'},
				posterize: undefined,
				output: undefined,
				outputType: null,
			},
		},
		effects: [],
	};

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'scale',
		frame: 38,
		value: 2.5,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.easing).toEqual([
		{type: 'linear'},
		{type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
		{type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
	]);
});

test('optimisticAddSequenceKeyframe uses linear easing outside the keyframe range', () => {
	const previous: CanUpdateSequencePropsResponse = {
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
					{frame: 60, value: 3},
				],
				easing: [{type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1}],
				clamping: {left: 'extend', right: 'extend'},
				posterize: undefined,
				output: undefined,
				outputType: null,
			},
		},
		effects: [],
	};

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'scale',
		frame: 90,
		value: 4,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.easing).toEqual([
		{type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
		{type: 'linear'},
	]);
});

test('optimisticAddSequenceKeyframe updates an existing keyframe at the same frame', () => {
	const previous: CanUpdateSequencePropsResponse = {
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
					{frame: 60, value: 2},
				],
				easing: [{type: 'linear'}],
				clamping: {left: 'extend', right: 'extend'},
				posterize: undefined,
				output: undefined,
				outputType: null,
			},
		},
		effects: [],
	};

	const updated = optimisticAddSequenceKeyframe({
		videoConfigValues: null,
		previous,
		fieldKey: 'scale',
		frame: 60,
		value: 3,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const status = updated.props.scale;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([
		{frame: 0, value: 1},
		{frame: 60, value: 3},
	]);
	expect(status.easing).toEqual([{type: 'linear'}]);
});

test('optimisticAddEffectKeyframe appends a keyframe on the target effect', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {},
		effects: [
			{
				canUpdate: true,
				effectIndex: 0,
				callee: 'tint',
				importPath: null,
				hasUnlistedParams: false,
				props: {
					amount: {
						status: 'keyframed',
						keyframeSyntax: 'expression',
						keyframeDisplayOffsetAdjustment: null,
						interpolationFunction: 'interpolate',
						keyframes: [{frame: 0, value: 0.2}],
						easing: [],
						clamping: {left: 'extend', right: 'extend'},
						posterize: undefined,
						output: undefined,
						outputType: null,
					},
				},
			},
		],
	};

	const updated = optimisticAddEffectKeyframe({
		videoConfigValues: null,
		previous,
		effectIndex: 0,
		fieldKey: 'amount',
		frame: 30,
		value: 0.5,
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
		{frame: 30, value: 0.5},
	]);
});

test('optimisticAddEffectKeyframe converts a static prop to a single keyframe', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {},
		effects: [
			{
				canUpdate: true,
				effectIndex: 0,
				callee: 'tint',
				importPath: null,
				hasUnlistedParams: false,
				props: {
					amount: {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 0.2,
					},
				},
			},
		],
	};

	const updated = optimisticAddEffectKeyframe({
		videoConfigValues: null,
		previous,
		effectIndex: 0,
		fieldKey: 'amount',
		frame: 30,
		value: 0.5,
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

	expect(status.keyframes).toEqual([{frame: 30, value: 0.5}]);
	expect(status.easing).toEqual([]);
	expect(status.clamping).toEqual({left: 'clamp', right: 'clamp'});
});

test('optimisticAddEffectKeyframe adds a missing prop before keyframing it', () => {
	const previous: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {},
		effects: [
			{
				canUpdate: true,
				effectIndex: 0,
				callee: 'linearProgressiveBlur',
				importPath: '@remotion/effects/linear-progressive-blur',
				hasUnlistedParams: false,
				props: {},
			},
		],
	};
	const schema = {
		startBlur: {
			type: 'number',
			default: 0,
			hiddenFromList: false,
		},
	} satisfies InteractivitySchema;

	const updated = optimisticAddEffectKeyframe({
		videoConfigValues: null,
		previous,
		effectIndex: 0,
		fieldKey: 'startBlur',
		frame: 55,
		value: 12,
		schema,
	});

	if (!updated.canUpdate) {
		throw new Error('expected updateable sequence');
	}

	const effect = updated.effects[0];
	if (!effect.canUpdate) {
		throw new Error('expected updateable effect');
	}

	const status = effect.props.startBlur;
	if (!status || status.status !== 'keyframed') {
		throw new Error('expected keyframed status');
	}

	expect(status.keyframes).toEqual([{frame: 55, value: 12}]);
	expect(status.interpolationFunction).toBe('interpolate');
});
