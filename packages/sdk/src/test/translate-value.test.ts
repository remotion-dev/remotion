import {expect, test} from 'bun:test';
import {
	parseEditorTranslate,
	parseEditorTranslateWithUnits,
	serializeEditorTranslate,
	serializeEditorTranslateWithUnits,
} from '../translate-value';

test('parseEditorTranslate normalizes floating point noise', () => {
	expect(
		parseEditorTranslate('10.020000000000001px 30.240000000000002px'),
	).toEqual([10.02, 30.24, null]);
	expect(
		parseEditorTranslate(
			'10.020000000000001px 30.240000000000002px 40.480000000000004px',
		),
	).toEqual([10.02, 30.24, 40.48]);
});

test('serializeEditorTranslate normalizes floating point noise', () => {
	expect(
		serializeEditorTranslate({
			translate: [0.1 + 0.2, 10.020000000000001, null],
		}),
	).toBe('0.3px 10px');
	expect(
		serializeEditorTranslate({
			translate: [0.1 + 0.2, 10.020000000000001, 20.030000000000001],
		}),
	).toBe('0.3px 10px 20px');
});

test('serializeEditorTranslate limits coordinates to one decimal place', () => {
	expect(
		serializeEditorTranslate({translate: [254.854512, 393.565342, null]}),
	).toBe('254.9px 393.6px');
});

test('serializeEditorTranslate respects more precise steps', () => {
	expect(
		serializeEditorTranslate({
			translate: [254.854512, 393.565342, 12.3456],
			decimalPlaces: 2,
		}),
	).toBe('254.85px 393.57px 12.35px');
});

test('parseEditorTranslateWithUnits preserves percentage units', () => {
	expect(parseEditorTranslateWithUnits('71.44625% 2.164444%')).toEqual([
		{value: 71.44625, unit: '%'},
		{value: 2.164444, unit: '%'},
		null,
	]);
});

test('parseEditorTranslateWithUnits accepts unitless zero', () => {
	expect(parseEditorTranslateWithUnits('0')).toEqual([
		{value: 0, unit: 'px'},
		{value: 0, unit: 'px'},
		null,
	]);
	expect(parseEditorTranslateWithUnits('0% 0')).toEqual([
		{value: 0, unit: '%'},
		{value: 0, unit: 'px'},
		null,
	]);
	expect(parseEditorTranslateWithUnits('0 0 0')).toEqual([
		{value: 0, unit: 'px'},
		{value: 0, unit: 'px'},
		{value: 0, unit: 'px'},
	]);
});

test('parseEditorTranslateWithUnits rejects non-zero unitless coordinates', () => {
	expect(parseEditorTranslateWithUnits('20 0')).toBeNull();
	expect(parseEditorTranslateWithUnits('0 20')).toBeNull();
	expect(parseEditorTranslateWithUnits('0 0 20')).toBeNull();
});

test('serializeEditorTranslateWithUnits preserves percentage units', () => {
	expect(
		serializeEditorTranslateWithUnits({
			translate: [
				{value: 71.44625, unit: '%'},
				{value: 2.164444, unit: '%'},
				null,
			],
		}),
	).toBe('71.4% 2.2%');
});
