import {expect, test} from 'bun:test';
import {Easing} from 'remotion';
import {
	areTimelineKeyframeEasingsEqual,
	getTimelineKeyframeEasingFields,
	getTimelineKeyframeEasingFunction,
	getTimelineKeyframeEasingToWrite,
	timelineKeyframeEasingLimits,
	type EditorKeyframeEasing,
	type TimelineKeyframeEasingFields,
} from '../index';

const spring = {
	type: 'spring',
	allowTail: true,
	damping: 10,
	durationRestThreshold: 0.02,
	mass: 1,
	overshootClamping: false,
	stiffness: 100,
} as const satisfies EditorKeyframeEasing;

test('the limits of the Studio are published as data', () => {
	expect(timelineKeyframeEasingLimits).toEqual({
		bezier: {x: {min: 0, max: 1}, y: {min: -2, max: 3}, decimalPlaces: 4},
		spring: {
			damping: {min: 1, max: 200, step: 1, decimalPlaces: 0},
			durationRestThreshold: {
				min: 0.001,
				max: 0.5,
				step: 0.001,
				decimalPlaces: 3,
				default: 0.02,
			},
			mass: {min: 0.1, max: 20, step: 0.1, decimalPlaces: 2},
			stiffness: {min: 1, max: 1000, step: 1, decimalPlaces: 0},
		},
	});
});

test.each([
	{
		name: 'linear shows a diagonal bezier and the default spring',
		easing: {type: 'linear'},
		expected: {mode: 'bezier', bezier: [0.25, 0.25, 0.75, 0.75], spring},
	},
	{
		name: 'hold',
		easing: {type: 'step1'},
		expected: {mode: 'hold', bezier: [0.25, 0.25, 0.75, 0.75], spring},
	},
	{
		name: 'a bezier keeps its control points',
		easing: {type: 'bezier', x1: 0.42, y1: 0, x2: 0.58, y2: 1},
		expected: {mode: 'bezier', bezier: [0.42, 0, 0.58, 1], spring},
	},
	{
		name: 'a bezier outside the limits keeps its control points',
		easing: {type: 'bezier', x1: 0.2, y1: -4, x2: 0.8, y2: 5},
		expected: {mode: 'bezier', bezier: [0.2, -4, 0.8, 5], spring},
	},
	{
		name: 'a bezier x outside 0 to 1 is clamped',
		easing: {type: 'bezier', x1: -1, y1: -4, x2: 2, y2: 5},
		expected: {mode: 'bezier', bezier: [0, -4, 1, 5], spring},
	},
	{
		name: 'a spring is clamped and rounded',
		easing: {
			type: 'spring',
			allowTail: null,
			damping: 0,
			durationRestThreshold: 0.12345,
			mass: 25.555,
			overshootClamping: true,
			stiffness: 99.6,
		},
		expected: {
			mode: 'spring',
			bezier: [0.25, 0.25, 0.75, 0.75],
			spring: {
				type: 'spring',
				allowTail: null,
				damping: 1,
				durationRestThreshold: 0.123,
				mass: 20,
				overshootClamping: true,
				stiffness: 100,
			},
		},
	},
	{
		name: 'a spring value that is not finite gets the default',
		easing: {
			...spring,
			damping: Number.NaN,
			mass: Number.POSITIVE_INFINITY,
			stiffness: Number.NEGATIVE_INFINITY,
			durationRestThreshold: Number.NaN,
		},
		expected: {mode: 'spring', bezier: [0.25, 0.25, 0.75, 0.75], spring},
	},
	{
		name: 'a spring without a rest threshold keeps it unset',
		easing: {...spring, durationRestThreshold: null},
		expected: {
			mode: 'spring',
			bezier: [0.25, 0.25, 0.75, 0.75],
			spring: {...spring, durationRestThreshold: null},
		},
	},
] satisfies {
	name: string;
	easing: EditorKeyframeEasing;
	expected: TimelineKeyframeEasingFields;
}[])('fields: $name', ({easing, expected}) => {
	expect(getTimelineKeyframeEasingFields(easing)).toEqual(expected);
});

test.each([
	{name: 'linear', easing: {type: 'linear'}, expected: {type: 'linear'}},
	{name: 'hold', easing: {type: 'step1'}, expected: {type: 'step1'}},
	{
		name: 'a bezier is rounded to 4 decimals',
		easing: {type: 'bezier', x1: 0.123456, y1: -0.98766, x2: 0.5, y2: 1.00004},
		expected: {type: 'bezier', x1: 0.1235, y1: -0.9877, x2: 0.5, y2: 1},
	},
	{
		name: 'a bezier outside the limits is written as it is',
		easing: {type: 'bezier', x1: 0.3, y1: -4, x2: 0.8, y2: 5.00001},
		expected: {type: 'bezier', x1: 0.3, y1: -4, x2: 0.8, y2: 5},
	},
	{
		name: 'a bezier x outside 0 to 1 is clamped',
		easing: {type: 'bezier', x1: 1.5, y1: 4, x2: -0.5, y2: -3},
		expected: {type: 'bezier', x1: 1, y1: 4, x2: 0, y2: -3},
	},
	{
		name: 'a bezier on the diagonal becomes linear',
		easing: {type: 'bezier', x1: 0.3, y1: 0.3, x2: 0.80001, y2: 0.8},
		expected: {type: 'linear'},
	},
	{
		name: 'a spring is clamped and rounded',
		easing: {...spring, damping: 250.4, mass: 0.01, stiffness: 12.5},
		expected: {...spring, damping: 200, mass: 0.1, stiffness: 13},
	},
] satisfies {
	name: string;
	easing: EditorKeyframeEasing;
	expected: EditorKeyframeEasing;
}[])('to write: $name', ({easing, expected}) => {
	expect(getTimelineKeyframeEasingToWrite(easing)).toEqual(expected);
});

test.each([
	{first: {type: 'linear'}, second: {type: 'linear'}, expected: true},
	{first: {type: 'step1'}, second: {type: 'step1'}, expected: true},
	{first: {type: 'linear'}, second: {type: 'step1'}, expected: false},
	{
		first: {type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
		second: {type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
		expected: true,
	},
	{
		first: {type: 'bezier', x1: 0.42, y1: 0, x2: 1, y2: 1},
		second: {type: 'bezier', x1: 0.42, y1: 0, x2: 0.58, y2: 1},
		expected: false,
	},
	{first: spring, second: {...spring}, expected: true},
	{first: spring, second: {...spring, allowTail: null}, expected: false},
	{
		first: spring,
		second: {...spring, durationRestThreshold: null},
		expected: false,
	},
	{first: spring, second: {...spring, stiffness: 101}, expected: false},
] satisfies {
	first: EditorKeyframeEasing;
	second: EditorKeyframeEasing;
	expected: boolean;
}[])('equal: %j', ({first, second, expected}) => {
	expect(areTimelineKeyframeEasingsEqual({first, second})).toBe(expected);
	expect(areTimelineKeyframeEasingsEqual({first: second, second: first})).toBe(
		expected,
	);
});

test('the easing function is the one of interpolate()', () => {
	const bezier = getTimelineKeyframeEasingFunction({
		type: 'bezier',
		x1: 0.42,
		y1: 0,
		x2: 0.58,
		y2: 1,
	});
	const springFunction = getTimelineKeyframeEasingFunction(spring);
	const expectedSpring = Easing.spring({
		allowTail: true,
		damping: 10,
		durationRestThreshold: 0.02,
		mass: 1,
		overshootClamping: false,
		stiffness: 100,
	});
	for (const progress of [0, 0.1, 0.5, 0.9, 1]) {
		expect(bezier(progress)).toBeCloseTo(
			Easing.bezier(0.42, 0, 0.58, 1)(progress),
			10,
		);
		expect(springFunction(progress)).toBeCloseTo(expectedSpring(progress), 10);
	}

	expect(getTimelineKeyframeEasingFunction({type: 'linear'})(0.3)).toBe(0.3);
	expect(getTimelineKeyframeEasingFunction({type: 'step1'})(0.5)).toBe(0);
	expect(getTimelineKeyframeEasingFunction({type: 'step1'})(1)).toBe(1);
});
