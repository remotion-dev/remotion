import {expect, test} from 'bun:test';
import {optimisticUpdateForPropStatuses} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropsResponse,
	CanUpdateSequencePropStatus,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	BORDER_RADIUS_LONGHAND_KEYS,
	BORDER_RADIUS_SHORTHAND_KEY,
	getBorderRadiusConversion,
	getBorderRadiusConversionChanges,
} from '../components/Timeline/border-radius-representation';

test('a static shorthand can be converted to individual corners', () => {
	const conversion = getBorderRadiusConversion({
		'style.borderRadius': {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 12,
		},
	});
	expect(conversion).toEqual({type: 'individual', value: 12});
	if (conversion === null) {
		throw new Error('Expected a border radius conversion');
	}

	const changes = getBorderRadiusConversionChanges(conversion);
	expect(changes).toEqual([
		{fieldKey: BORDER_RADIUS_SHORTHAND_KEY, value: undefined},
		...BORDER_RADIUS_LONGHAND_KEYS.map((fieldKey) => ({
			fieldKey,
			value: 12,
		})),
	]);

	const initial: CanUpdateSequencePropsResponse = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			[BORDER_RADIUS_SHORTHAND_KEY]: {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 12,
			},
			...Object.fromEntries(
				BORDER_RADIUS_LONGHAND_KEYS.map((key) => [
					key,
					{
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 12,
					},
				]),
			),
		},
		effects: [],
	};
	const optimistic = changes.reduce<CanUpdateSequencePropsResponse>(
		(previous, change) =>
			optimisticUpdateForPropStatuses({
				previous,
				fieldKey: change.fieldKey,
				value: change.value,
				defaultValue: null,
				schema: NoReactInternals.sequenceSchema,
			}),
		initial,
	);
	expect(optimistic.canUpdate).toBe(true);
	if (optimistic.canUpdate) {
		expect(optimistic.props[BORDER_RADIUS_SHORTHAND_KEY]).toEqual({
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: undefined,
		});
	}
});

test('an unauthored border radius can be converted to zero-valued corners', () => {
	for (const props of [
		undefined,
		{},
		{
			[BORDER_RADIUS_SHORTHAND_KEY]: {
				status: 'static' as const,
				keyframeDisplayOffsetAdjustment: null,
				codeValue: undefined,
			},
			...Object.fromEntries(
				BORDER_RADIUS_LONGHAND_KEYS.map((key) => [
					key,
					{
						status: 'static' as const,
						keyframeDisplayOffsetAdjustment: null,
						codeValue: undefined,
					},
				]),
			),
		},
	]) {
		const conversion = getBorderRadiusConversion(props);
		expect(conversion).toEqual({type: 'individual', value: 0});
		if (conversion === null) {
			throw new Error('Expected an unauthored border radius conversion');
		}

		expect(getBorderRadiusConversionChanges(conversion)).toEqual([
			{fieldKey: BORDER_RADIUS_SHORTHAND_KEY, value: undefined},
			...BORDER_RADIUS_LONGHAND_KEYS.map((fieldKey) => ({
				fieldKey,
				value: 0,
			})),
		]);
	}
});

test('four equal static longhands can be converted to a shorthand', () => {
	expect(
		getBorderRadiusConversion(
			Object.fromEntries(
				BORDER_RADIUS_LONGHAND_KEYS.map((key) => [
					key,
					{
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 8,
					},
				]),
			) as Record<string, CanUpdateSequencePropStatus>,
		),
	).toEqual({type: 'shorthand', value: 8});
});

test('static drag overrides determine the border radius conversion', () => {
	expect(
		getBorderRadiusConversion(
			{
				[BORDER_RADIUS_SHORTHAND_KEY]: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 12,
				},
			},
			{
				[BORDER_RADIUS_SHORTHAND_KEY]: {type: 'static', value: 18},
			},
		),
	).toEqual({type: 'individual', value: 18});

	const unequalLonghands = Object.fromEntries(
		BORDER_RADIUS_LONGHAND_KEYS.map((key, index) => [
			key,
			{
				status: 'static' as const,
				keyframeDisplayOffsetAdjustment: null,
				codeValue: index,
			},
		]),
	);
	expect(
		getBorderRadiusConversion(
			unequalLonghands,
			Object.fromEntries(
				BORDER_RADIUS_LONGHAND_KEYS.map((key) => [
					key,
					{type: 'static' as const, value: 24},
				]),
			),
		),
	).toEqual({type: 'shorthand', value: 24});

	expect(
		getBorderRadiusConversion(
			Object.fromEntries(
				BORDER_RADIUS_LONGHAND_KEYS.map((key) => [
					key,
					{
						status: 'static' as const,
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 8,
					},
				]),
			),
			{
				[BORDER_RADIUS_LONGHAND_KEYS[0]]: {type: 'static', value: 9},
			},
		),
	).toBe(null);
});

test('unequal, keyframed, and computed radii cannot be converted', () => {
	expect(
		getBorderRadiusConversion({
			'style.borderTopLeftRadius': {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 1,
			},
			'style.borderTopRightRadius': {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 2,
			},
			'style.borderBottomRightRadius': {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 1,
			},
			'style.borderBottomLeftRadius': {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 2,
			},
		}),
	).toBe(null);
	expect(
		getBorderRadiusConversion({
			'style.borderRadius': {status: 'computed'},
		}),
	).toBe(null);
	expect(
		getBorderRadiusConversion({
			'style.borderRadius': {
				status: 'keyframed',
				keyframeSyntax: 'expression',
				keyframeDisplayOffsetAdjustment: null,
				interpolationFunction: 'interpolate',
				keyframes: [{frame: 0, value: 0}],
				easing: [],
				clamping: {left: 'extend', right: 'extend'},
				posterize: undefined,
				output: undefined,
				outputType: null,
			},
		}),
	).toBe(null);
});
