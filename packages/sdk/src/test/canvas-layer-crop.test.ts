import {expect, test} from 'bun:test';
import type {
	InteractivitySchema,
	SequenceNodePath,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {
	canEditSelectedOutlineCrop,
	getSelectedOutlineCropDragChanges,
	getSelectedOutlineCropDragValues,
	getSelectedOutlineCropFollowingTransformOrigin,
	type SelectedOutlineCropDragTarget,
} from '../canvas-layer-crop';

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

test('Crop handles update normalized crop values and keep one pixel visible', () => {
	expect(
		getSelectedOutlineCropDragValues({
			crop: {
				cropLeft: 0.1,
				cropRight: 0.2,
				cropTop: 0.15,
				cropBottom: 0.25,
			},
			dimensions: {width: 100, height: 200},
			handle: 'top-right',
			uv: [0.65, 0.3],
		}),
	).toEqual({
		cropLeft: 0.1,
		cropRight: 0.35,
		cropTop: 0.3,
		cropBottom: 0.25,
	});

	expect(
		getSelectedOutlineCropDragValues({
			crop: {
				cropLeft: 0.1,
				cropRight: 0.2,
				cropTop: 0.15,
				cropBottom: 0.25,
			},
			dimensions: {width: 100, height: 200},
			handle: 'left',
			uv: [1, 0.5],
		}),
	).toEqual({
		cropLeft: 0.79,
		cropRight: 0.2,
		cropTop: 0.15,
		cropBottom: 0.25,
	});
});

test('Each crop edge stops one pixel of its own axis before the opposite edge', () => {
	const crop = {cropLeft: 0.1, cropRight: 0.2, cropTop: 0.15, cropBottom: 0.25};
	const cases = [
		{handle: 'left', uv: [1, 0.5], expected: {cropLeft: 0.79}},
		{handle: 'right', uv: [0, 0.5], expected: {cropRight: 0.89}},
		{handle: 'top', uv: [0.5, 1], expected: {cropTop: 0.745}},
		{handle: 'bottom', uv: [0.5, 0], expected: {cropBottom: 0.845}},
		{
			handle: 'top-left',
			uv: [1, 1],
			expected: {cropLeft: 0.79, cropTop: 0.745},
		},
	] as const;

	for (const {handle, uv, expected} of cases) {
		expect(
			getSelectedOutlineCropDragValues({
				crop,
				dimensions: {width: 100, height: 200},
				handle,
				uv,
			}),
		).toEqual({...crop, ...expected});
	}

	expect(
		getSelectedOutlineCropDragValues({
			crop,
			dimensions: null,
			handle: 'bottom',
			uv: [0.5, 0],
		}),
	).toEqual({...crop, cropBottom: 0.849});
});

test('Crop is only available when all crop fields can be edited', () => {
	const numberField = {
		type: 'number' as const,
		default: 0,
		hiddenFromList: false,
		keyframable: true,
	};
	const schema = {
		cropLeft: numberField,
		cropRight: numberField,
		cropTop: numberField,
		cropBottom: numberField,
	} satisfies InteractivitySchema;
	const propStatuses = {
		cropLeft: {
			status: 'static' as const,
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 0,
		},
		cropRight: {
			status: 'static' as const,
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 0,
		},
		cropTop: {
			status: 'static' as const,
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 0,
		},
		cropBottom: {
			status: 'static' as const,
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 0,
		},
	};

	expect(canEditSelectedOutlineCrop({schema, propStatuses})).toBe(true);
	expect(
		canEditSelectedOutlineCrop({
			schema,
			propStatuses: {
				...propStatuses,
				cropRight: {status: 'computed'},
			},
		}),
	).toBe(false);
	expect(
		canEditSelectedOutlineCrop({
			schema: {
				cropLeft: numberField,
				cropRight: numberField,
				cropTop: numberField,
			},
			propStatuses,
		}),
	).toBe(false);
});

test('Crop handle changes preserve static and keyframed field behavior', () => {
	const schema = {
		cropLeft: {
			type: 'number',
			default: 0,
			hiddenFromList: false,
			keyframable: true,
		},
		cropRight: {
			type: 'number',
			default: 0,
			hiddenFromList: false,
			keyframable: true,
		},
		cropTop: {
			type: 'number',
			default: 0,
			hiddenFromList: false,
			keyframable: true,
		},
		cropBottom: {
			type: 'number',
			default: 0,
			hiddenFromList: false,
			keyframable: true,
		},
	} satisfies InteractivitySchema;
	const nodePath = makeKey(['body', 0]);
	const staticField = (value: number) => ({
		defaultValue: 0,
		fieldSchema: schema.cropLeft,
		propStatus: {
			status: 'static' as const,
			keyframeDisplayOffsetAdjustment: null,
			codeValue: value,
		},
		value,
	});
	const target = {
		fields: {
			cropLeft: staticField(0.1),
			cropRight: {
				defaultValue: 0,
				fieldSchema: schema.cropRight,
				propStatus: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 0, value: 0.2},
						{frame: 20, value: 0.3},
					],
					easing: [{type: 'linear'}],
					clamping: {left: 'extend', right: 'extend'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
				value: 0.2,
			},
			cropTop: staticField(0.15),
			cropBottom: staticField(0.25),
		},
		nodePath,
		schema,
		sourceFrame: 12,
		transformOrigin: null,
	} satisfies SelectedOutlineCropDragTarget;

	expect(
		getSelectedOutlineCropDragChanges({
			dimensions: {width: 100, height: 200},
			target,
			values: {
				cropLeft: 0.25,
				cropRight: 0.35,
				cropTop: 0.15,
				cropBottom: 0.25,
			},
		}),
	).toEqual([
		{
			type: 'static',
			fileName: '/project/src/Comp.tsx',
			nodePath,
			fieldKey: 'cropLeft',
			value: 0.25,
			defaultValue: '0',
			schema,
		},
		{
			type: 'keyframed',
			fileName: '/project/src/Comp.tsx',
			nodePath,
			fieldKey: 'cropRight',
			sourceFrame: 12,
			value: 0.35,
			schema,
		},
	]);

	expect(
		getSelectedOutlineCropDragChanges({
			dimensions: {width: 100, height: 200},
			target: {
				...target,
				transformOrigin: {
					defaultValue: '50% 50%',
					propStatus: {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: undefined,
					},
					value: '50% 50%',
				},
			},
			values: {
				cropLeft: 0.2,
				cropRight: 0.2,
				cropTop: 0.15,
				cropBottom: 0.25,
			},
		}),
	).toEqual([
		{
			type: 'static',
			fileName: '/project/src/Comp.tsx',
			nodePath,
			fieldKey: 'cropLeft',
			value: 0.2,
			defaultValue: '0',
			schema,
		},
		{
			type: 'static',
			fileName: '/project/src/Comp.tsx',
			nodePath,
			fieldKey: 'style.transformOrigin',
			value: '50% 45%',
			defaultValue: '"50% 50%"',
			schema,
		},
	]);

	// The value shown at the press can differ from the code (an optimistic
	// value). A drag back to the code value, or of an absent prop to its
	// default, writes nothing.
	expect(
		getSelectedOutlineCropDragChanges({
			dimensions: {width: 100, height: 200},
			target: {
				...target,
				fields: {
					...target.fields,
					cropTop: {...staticField(0.15), value: 0.3},
					cropBottom: {
						...staticField(0.25),
						propStatus: {
							status: 'static',
							keyframeDisplayOffsetAdjustment: null,
							codeValue: undefined,
						},
						value: 0.1,
					},
				},
			},
			values: {
				cropLeft: 0.1,
				cropRight: 0.2,
				cropTop: 0.15,
				cropBottom: 0,
			},
		}),
	).toEqual([]);
});

test('Crop follows an absent or crop-centered static transform origin', () => {
	const initialCrop = {
		cropLeft: 0.11,
		cropRight: 0.64,
		cropTop: 0,
		cropBottom: 0.17,
	};
	const nextCrop = {...initialCrop, cropLeft: 0.21};
	const dimensions = {width: 1920, height: 1080};

	expect(
		getSelectedOutlineCropFollowingTransformOrigin({
			dimensions,
			initialCrop,
			nextCrop,
			transformOrigin: {
				defaultValue: '50% 50%',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: undefined,
				},
				value: '50% 50%',
			},
		}),
	).toBe('28.5% 41.5%');
	expect(
		getSelectedOutlineCropFollowingTransformOrigin({
			dimensions,
			initialCrop,
			nextCrop,
			transformOrigin: {
				defaultValue: '50% 50%',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '23.5% 41.5% 10px',
				},
				value: '23.5% 41.5% 10px',
			},
		}),
	).toBe('28.5% 41.5% 10px');
});

test('Crop leaves custom, keyframed and computed transform origins alone', () => {
	const initialCrop = {
		cropLeft: 0.11,
		cropRight: 0.64,
		cropTop: 0,
		cropBottom: 0.17,
	};
	const base = {
		dimensions: {width: 1920, height: 1080},
		initialCrop,
		nextCrop: {...initialCrop, cropLeft: 0.21},
	};

	expect(
		getSelectedOutlineCropFollowingTransformOrigin({
			...base,
			transformOrigin: {
				defaultValue: '50% 50%',
				propStatus: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: '50% 50%',
				},
				value: '50% 50%',
			},
		}),
	).toBeNull();
	expect(
		getSelectedOutlineCropFollowingTransformOrigin({
			...base,
			transformOrigin: {
				defaultValue: '50% 50%',
				propStatus: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [{frame: 0, value: '23.5% 41.5%'}],
					easing: [],
					clamping: {left: 'extend', right: 'extend'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
				value: '23.5% 41.5%',
			},
		}),
	).toBeNull();
	expect(
		getSelectedOutlineCropFollowingTransformOrigin({
			...base,
			transformOrigin: {
				defaultValue: '50% 50%',
				propStatus: {status: 'computed'},
				value: '23.5% 41.5%',
			},
		}),
	).toBeNull();
});
