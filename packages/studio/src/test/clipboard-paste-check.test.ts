import {expect, test} from 'bun:test';
import type {KeyframeEasing} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropStatusStatic,
	InteractivitySchemaField,
} from 'remotion';
import {getClipboardPasteProblem} from '../components/Timeline/clipboard-paste-check';

const staticStatus: CanUpdateSequencePropStatusStatic = {
	status: 'static',
	codeValue: undefined,
	keyframeDisplayOffsetAdjustment: null,
};
const step: KeyframeEasing = {type: 'step1'};
const linear: KeyframeEasing = {type: 'linear'};
const number = {type: 'number', default: 1, hiddenFromList: false} as const;
const align = {
	type: 'enum',
	default: 'left',
	variants: {left: {}, right: {}},
	keyframable: true,
} as const;

type FieldType = InteractivitySchemaField['type'];

const cases: {
	[Type in FieldType]: {
		field: Extract<InteractivitySchemaField, {type: Type}>;
		values: unknown[];
		otherValues: unknown[];
		// null if the field cannot have keyframes
		keyframes: unknown[] | null;
		otherKeyframes: unknown[];
	};
} = {
	number: {
		field: number,
		values: [0, -1.5],
		otherValues: ['blue', true, null, Number.NaN],
		keyframes: [0, 1.5],
		otherKeyframes: ['1', null],
	},
	'rotation-degrees': {
		field: {type: 'rotation-degrees', default: 0},
		values: [90],
		otherValues: ['90deg'],
		keyframes: [0, 90],
		otherKeyframes: ['90deg'],
	},
	boolean: {
		field: {type: 'boolean', default: false},
		values: [true, false],
		otherValues: ['true', 1],
		keyframes: [true, false],
		otherKeyframes: [1],
	},
	enum: {
		field: align,
		values: ['left'],
		otherValues: ['italic', 'toString', 1],
		keyframes: ['left', 'right'],
		otherKeyframes: ['italic'],
	},
	'font-weight': {
		field: {type: 'font-weight', default: 400},
		values: [700, '700', 'bold', 'lighter'],
		otherValues: [true],
		keyframes: ['normal', 'bold', '300', 700],
		otherKeyframes: ['italic', 'lighter'],
	},
	scale: {
		field: {type: 'scale', default: 1},
		values: [1.5, '1 2'],
		otherValues: [true, [1, 2]],
		keyframes: [1, '1 2'],
		otherKeyframes: [null],
	},
	translate: {
		field: {type: 'translate', default: '0px 0px'},
		values: ['10px 5px', '50% 0px'],
		otherValues: [10],
		keyframes: ['0px 0px', '10px 5px'],
		otherKeyframes: ['50% 0px'],
	},
	'uv-coordinate': {
		field: {type: 'uv-coordinate', default: [0, 0]},
		values: [[0.5, 1]],
		otherValues: [[0.5], [0, 1, 2], ['0', '1'], '0 1'],
		keyframes: [
			[0, 0],
			[1, 1],
		],
		otherKeyframes: [[0]],
	},
	color: {
		field: {type: 'color', default: undefined},
		values: ['red'],
		otherValues: [255],
		keyframes: ['red', '#fff'],
		otherKeyframes: [0],
	},
	'rotation-css': {
		field: {type: 'rotation-css', default: '0deg'},
		values: ['90deg'],
		otherValues: [90],
		keyframes: ['0deg', '90deg'],
		otherKeyframes: [90],
	},
	'transform-origin': {
		field: {type: 'transform-origin', default: '50% 50%'},
		values: ['0% 0%'],
		otherValues: [0],
		keyframes: ['0% 0%', '50% 50%'],
		otherKeyframes: [0],
	},
	'svg-path': {
		field: {type: 'svg-path', default: undefined},
		values: ['M 0 0'],
		otherValues: [0],
		keyframes: ['M 0 0', 'M 1 1'],
		otherKeyframes: [0],
	},
	hidden: {
		field: {type: 'hidden'},
		values: [1, 'red'],
		otherValues: [],
		keyframes: [0, 1],
		otherKeyframes: [],
	},
	string: {
		field: {type: 'string', default: ''},
		values: ['Hello'],
		otherValues: [1],
		keyframes: null,
		otherKeyframes: ['Hello'],
	},
	'text-content': {
		field: {type: 'text-content', default: ''},
		values: ['Hello'],
		otherValues: [1],
		keyframes: null,
		otherKeyframes: ['Hello'],
	},
	'font-family': {
		field: {type: 'font-family', default: undefined},
		values: ['Arial'],
		otherValues: [1],
		keyframes: null,
		otherKeyframes: ['Arial'],
	},
	asset: {
		field: {type: 'asset', default: undefined},
		values: ['https://remotion.media/video.mp4'],
		otherValues: [1],
		keyframes: null,
		otherKeyframes: ['a.mp4'],
	},
	array: {
		field: {
			type: 'array',
			item: {type: 'color'},
			default: [],
			newItemDefault: 'red',
		},
		values: [['red', 'blue'], []],
		otherValues: ['red'],
		keyframes: null,
		otherKeyframes: [['red']],
	},
	'remotion-captions': {
		field: {type: 'remotion-captions', default: [], keyframable: false},
		values: [[{text: 'Hi', startMs: 0}]],
		otherValues: ['Hi'],
		keyframes: null,
		otherKeyframes: [[]],
	},
	'transition-easing': {
		field: {
			type: 'transition-easing',
			default: {type: 'linear'},
			description: 'Easing',
			keyframable: false,
		},
		values: [{type: 'bezier', x1: 0, y1: 0, x2: 1, y2: 1}],
		otherValues: ['linear'],
		keyframes: null,
		otherKeyframes: [{type: 'linear'}],
	},
};

test.each(Object.values(cases))(
	'a value can be pasted onto $field.type only if the field accepts it',
	({field, values, otherValues, keyframes, otherKeyframes}) => {
		const paste = (value: unknown) =>
			getClipboardPasteProblem({
				field,
				propStatus: staticStatus,
				values: [value],
				keyframed: false,
				insertedEasing: null,
			});
		const pasteKeyframes = (pasted: unknown[]) =>
			getClipboardPasteProblem({
				field,
				propStatus: staticStatus,
				values: pasted,
				keyframed: true,
				insertedEasing: pasted.slice(1).map(() => step),
			});

		expect(values.map(paste)).toEqual(values.map(() => null));
		expect(otherValues.map(paste)).toEqual(
			otherValues.map(() => 'incompatible'),
		);
		if (keyframes) expect(pasteKeyframes(keyframes)).toBe(null);
		for (const value of otherKeyframes) {
			expect(pasteKeyframes([value])).toBe('incompatible');
		}
	},
);

test.each<
	[
		string,
		Partial<Parameters<typeof getClipboardPasteProblem>[0]>,
		ReturnType<typeof getClipboardPasteProblem>,
	]
>([
	['linear keyframes', {insertedEasing: [linear]}, null],
	[
		'linear keyframes onto an integer',
		{field: {...number, integer: true}, insertedEasing: [linear]},
		'incompatible',
	],
	[
		'keyframes that hold their value onto an integer',
		{field: {...number, integer: true}, insertedEasing: [step]},
		null,
	],
	[
		'keyframes onto a field without keyframes',
		{field: {...number, keyframable: false}},
		'incompatible',
	],
	[
		'keyframes onto an enum without keyframes',
		{field: {...align, keyframable: false}, values: ['left', 'right']},
		'incompatible',
	],
	[
		'keyframes where the frame is unknown',
		{propStatus: {...staticStatus, canKeyframe: false}},
		'uncopyable',
	],
	[
		// The keyframes come from an equal prop, whose code is written unchanged.
		'a keyframed value onto the same integer prop',
		{field: {...number, integer: true}, insertedEasing: null},
		null,
	],
	[
		'a keyframed value onto the same prop without keyframes',
		{field: {...number, keyframable: false}, insertedEasing: null},
		null,
	],
	[
		'a keyframed value where the frame is unknown',
		{
			propStatus: {...staticStatus, canKeyframe: false},
			insertedEasing: null,
		},
		null,
	],
	[
		'a keyframed value outside a component',
		{
			propStatus: {
				...staticStatus,
				canKeyframe: false,
				keyframeUnavailableReason: 'outside-component-function',
			},
			insertedEasing: null,
		},
		'uncopyable',
	],
	[
		'null onto a prop that is null by default',
		{
			field: {...number, default: null},
			values: [null],
			keyframed: false,
			insertedEasing: null,
		},
		null,
	],
	[
		'a value onto a computed prop',
		{propStatus: {status: 'computed'}},
		'uncopyable',
	],
	['a value onto an unknown prop', {field: null}, 'incompatible'],
])('pasting %s', (_, options, problem) => {
	expect(
		getClipboardPasteProblem({
			field: number,
			propStatus: staticStatus,
			values: [0, 1],
			keyframed: true,
			insertedEasing: [step],
			...options,
		}),
	).toBe(problem);
});
