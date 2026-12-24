import {describe, expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatus,
	InteractivitySchema,
	InteractivitySchemaField,
} from 'remotion';
import {Interactive} from 'remotion';
import {
	getEditorPropEdit,
	getEditorPropReset,
	type EditorPropReset,
} from '../index';

type VisibleField = Exclude<InteractivitySchemaField, {type: 'hidden'}>;
type StaticStatus = Extract<CanUpdateSequencePropStatus, {status: 'static'}>;

const number = (
	defaultValue: number | null | undefined,
): Extract<VisibleField, {type: 'number'}> => ({
	type: 'number',
	default: defaultValue,
	hiddenFromList: false,
});

const inCode = (codeValue: unknown): StaticStatus => ({
	status: 'static',
	codeValue,
	keyframeDisplayOffsetAdjustment: null,
});

const unset = inCode(undefined);
const computed: CanUpdateSequencePropStatus = {status: 'computed'};
const keyframed: CanUpdateSequencePropStatus = {
	status: 'keyframed',
	keyframeSyntax: 'expression',
	keyframeDisplayOffsetAdjustment: null,
	interpolationFunction: 'interpolate',
	keyframes: [
		{frame: 0, value: 0},
		{frame: 20, value: 0.5},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
};

describe('getEditorPropEdit()', () => {
	const cases: {
		name: string;
		field: VisibleField;
		propStatus: StaticStatus;
		value: unknown;
		writes: {value: unknown; defaultValue: unknown};
		unchanged: boolean;
	}[] = [
		{
			name: 'a new value',
			field: number(1),
			propStatus: inCode(0.5),
			value: 0.75,
			writes: {value: 0.75, defaultValue: 1},
			unchanged: false,
		},
		{
			name: 'a value of a field without a default',
			field: number(undefined),
			propStatus: unset,
			value: 24,
			writes: {value: 24, defaultValue: null},
			unchanged: false,
		},
		{
			name: 'the value that is in the code',
			field: number(1),
			propStatus: inCode(0.5),
			value: 0.5,
			writes: {value: 0.5, defaultValue: 1},
			unchanged: true,
		},
		{
			name: 'the default while another value is in the code',
			field: number(1),
			propStatus: inCode(0.5),
			value: 1,
			writes: {value: 1, defaultValue: 1},
			unchanged: false,
		},
		{
			name: 'the default while the prop is not set',
			field: number(1),
			propStatus: unset,
			value: 1,
			writes: {value: 1, defaultValue: 1},
			unchanged: true,
		},
		{
			name: 'the default while it is written in the code',
			field: number(1),
			propStatus: inCode(1),
			value: 1,
			writes: {value: 1, defaultValue: 1},
			unchanged: true,
		},
		{
			name: 'an array that equals the default while the prop is not set',
			field: {type: 'uv-coordinate', default: [0.5, 0.5]},
			propStatus: unset,
			value: [0.5, 0.5],
			writes: {value: [0.5, 0.5], defaultValue: [0.5, 0.5]},
			unchanged: true,
		},
		{
			name: 'a text that equals its default',
			field: {type: 'string', default: 'Title'},
			propStatus: unset,
			value: 'Title',
			writes: {value: 'Title', defaultValue: null},
			unchanged: false,
		},
		{
			name: 'a text content that equals its default',
			field: {type: 'text-content', default: 'Title'},
			propStatus: inCode('Other'),
			value: 'Title',
			writes: {value: 'Title', defaultValue: null},
			unchanged: false,
		},
		{
			name: 'no value for a field without a default',
			field: number(undefined),
			propStatus: inCode(24),
			value: undefined,
			writes: {value: undefined, defaultValue: null},
			unchanged: false,
		},
		{
			name: 'no value for a field with a default',
			field: {type: 'color', default: 'transparent'},
			propStatus: inCode('red'),
			value: undefined,
			writes: {value: 'transparent', defaultValue: 'transparent'},
			unchanged: false,
		},
		{
			name: 'no value for a text',
			field: {type: 'string', default: 'Title'},
			propStatus: inCode('Other'),
			value: undefined,
			writes: {value: 'Title', defaultValue: 'Title'},
			unchanged: false,
		},
		{
			name: 'no value while the default is written in the code',
			field: number(1),
			propStatus: inCode(1),
			value: undefined,
			writes: {value: 1, defaultValue: 1},
			unchanged: false,
		},
		{
			name: 'no value while the prop is not set',
			field: number(1),
			propStatus: unset,
			value: undefined,
			writes: {value: 1, defaultValue: 1},
			unchanged: true,
		},
	];

	for (const {name, field, propStatus, value, writes, unchanged} of cases) {
		test(name, () => {
			expect(
				getEditorPropEdit({field, key: 'prop', propStatus, value}),
			).toStrictEqual({
				update: {key: 'prop', ...writes, retimeKeyframes: false},
				unchanged,
			});
		});
	}

	test('a new speed moves keyframes', () => {
		expect(
			getEditorPropEdit({
				field: Interactive.baseSchema.playbackRate,
				key: 'playbackRate',
				propStatus: unset,
				value: 2,
			}),
		).toStrictEqual({
			update: {
				key: 'playbackRate',
				value: 2,
				defaultValue: 1,
				retimeKeyframes: true,
			},
			unchanged: false,
		});
	});
});

describe('getEditorPropReset()', () => {
	const premountFor = Interactive.premountSchema.premountFor as VisibleField;
	const children = Interactive.childrenSchema.children as VisibleField;

	test.each<
		[
			Extract<EditorPropReset, {canReset: false}>['reason'],
			VisibleField,
			string,
			CanUpdateSequencePropStatus | null,
		]
	>([
		['source-unknown', number(1), 'opacity', null],
		['source-unknown', premountFor, 'premountFor', null],
		['computed', number(1), 'opacity', computed],
		['computed', number(undefined), 'fontSize', computed],
		['computed', premountFor, 'premountFor', computed],
		['no-default', number(undefined), 'fontSize', inCode(24)],
		['no-default', number(undefined), 'fontSize', unset],
		['no-default', number(undefined), 'fontSize', keyframed],
		['keyframed', premountFor, 'premountFor', keyframed],
		['already-default', number(1), 'opacity', unset],
		['already-default', number(null), 'amount', unset],
		['already-default', premountFor, 'premountFor', unset],
		['already-default', children, 'children', inCode('')],
	])('%s: %o as %s with %o', (reason, field, key, propStatus) => {
		expect(
			getEditorPropReset({
				target: 'layer',
				schema: {[key]: field},
				field,
				key,
				propStatus,
			}),
		).toEqual({canReset: false, reason});
	});

	test.each<[VisibleField, string, CanUpdateSequencePropStatus, unknown]>([
		[number(1), 'opacity', inCode(0.5), 1],
		[number(1), 'opacity', keyframed, 1],
		[number(1), 'opacity', inCode(1), 1],
		[number(1), 'opacity', inCode(null), 1],
		[
			{type: 'uv-coordinate', default: [0.5, 0.5]},
			'center',
			inCode([0.5, 0.5]),
			[0.5, 0.5],
		],
		[number(null), 'amount', inCode(3), undefined],
		[number(null), 'amount', inCode(null), undefined],
		[{type: 'string', default: 'Title'}, 'title', inCode('Other'), 'Title'],
		[{type: 'string', default: 'Title'}, 'title', inCode(''), 'Title'],
		[children, 'children', inCode('Hello'), ''],
		[premountFor, 'premountFor', inCode(30), undefined],
		[premountFor, 'premountFor', inCode(0), undefined],
		[premountFor, 'premountFor', inCode(null), undefined],
	])('resets %o as %s with %o', (field, key, propStatus, value) => {
		expect(
			getEditorPropReset({
				target: 'layer',
				schema: {[key]: field},
				field,
				key,
				propStatus,
			}),
		).toStrictEqual({
			canReset: true,
			updates: [
				{key, value, defaultValue: value ?? null, retimeKeyframes: false},
			],
		});
	});

	test('resetting the speed moves keyframes', () => {
		expect(
			getEditorPropReset({
				target: 'layer',
				schema: Interactive.baseSchema,
				field: Interactive.baseSchema.playbackRate,
				key: 'playbackRate',
				propStatus: inCode(2),
			}),
		).toStrictEqual({
			canReset: true,
			updates: [
				{
					key: 'playbackRate',
					value: 1,
					defaultValue: 1,
					retimeKeyframes: true,
				},
			],
		});
	});

	test('uses the field that is shown if two enum variants share a key', () => {
		const large = number(20);
		const schema = {
			size: {
				type: 'enum',
				default: 'small',
				variants: {small: {padding: number(10)}, large: {padding: large}},
			},
		} satisfies InteractivitySchema;

		expect(
			getEditorPropReset({
				target: 'layer',
				schema,
				field: large,
				key: 'padding',
				propStatus: inCode(10),
			}),
		).toMatchObject({canReset: true, updates: [{key: 'padding', value: 20}]});
	});

	test('resets the corners of a border radius to their own defaults', () => {
		const schema = {
			'style.borderRadius': number(0),
			'style.borderTopLeftRadius': number(1),
			'style.borderTopRightRadius': number(2),
			'style.borderBottomRightRadius': number(3),
			'style.borderBottomLeftRadius': number(4),
		} satisfies InteractivitySchema;
		const reset = (withSchema: InteractivitySchema) => {
			const result = getEditorPropReset({
				target: 'layer',
				schema: withSchema,
				field: schema['style.borderRadius'],
				key: 'style.borderRadius',
				propStatus: inCode(12),
			});
			return result.canReset
				? result.updates.map(({key, value, defaultValue}) => ({
						key,
						value,
						defaultValue,
					}))
				: result.reason;
		};

		expect(reset(schema)).toEqual([
			{key: 'style.borderRadius', value: 0, defaultValue: 0},
			{key: 'style.borderTopLeftRadius', value: 1, defaultValue: 1},
			{key: 'style.borderTopRightRadius', value: 2, defaultValue: 2},
			{key: 'style.borderBottomRightRadius', value: 3, defaultValue: 3},
			{key: 'style.borderBottomLeftRadius', value: 4, defaultValue: 4},
		]);
		expect(
			reset({
				'style.borderRadius': number(0),
				'style.borderTopLeftRadius': {type: 'hidden'},
				'style.borderTopRightRadius': number(undefined),
			}),
		).toEqual([
			{key: 'style.borderRadius', value: 0, defaultValue: 0},
			{
				key: 'style.borderTopRightRadius',
				value: undefined,
				defaultValue: null,
			},
		]);
	});

	test('an effect has no special rules for the names of its parameters', () => {
		const reset = (key: string, field: VisibleField) =>
			getEditorPropReset({
				target: 'effect',
				schema: {
					[key]: field,
					'style.borderTopLeftRadius': number(1),
				},
				field,
				key,
				propStatus: inCode(5),
			});
		expect(reset('premountFor', number(undefined))).toEqual({
			canReset: false,
			reason: 'no-default',
		});
		for (const key of ['style.borderRadius', 'playbackRate']) {
			expect(reset(key, number(1))).toStrictEqual({
				canReset: true,
				updates: [{key, value: 1, defaultValue: 1, retimeKeyframes: false}],
			});
		}
	});
});
