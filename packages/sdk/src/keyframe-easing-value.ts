import {Internals} from 'remotion';
import type {EditorKeyframeEasing} from './keyframes';
import {roundToDecimalPlaces} from './translate-value';

export type CubicBezierTuple = [number, number, number, number];
type BezierEasing = Extract<EditorKeyframeEasing, {type: 'bezier'}>;
export type SpringEasing = Extract<EditorKeyframeEasing, {type: 'spring'}>;
export type EditorMode = 'bezier' | 'hold' | 'spring';
export type SpringNumberKey =
	| 'damping'
	| 'durationRestThreshold'
	| 'mass'
	| 'stiffness';

export const Y_MIN = -2;
export const Y_MAX = 3;
const LINEAR_EASING: EditorKeyframeEasing = {type: 'linear'};
const LINEAR_BEZIER: CubicBezierTuple = [0.25, 0.25, 0.75, 0.75];
export const DEFAULT_DURATION_REST_THRESHOLD = 0.02;
const DEFAULT_SPRING_EASING: SpringEasing = {
	type: 'spring',
	allowTail: true,
	damping: 10,
	durationRestThreshold: DEFAULT_DURATION_REST_THRESHOLD,
	mass: 1,
	overshootClamping: false,
	stiffness: 100,
};
export const SPRING_LIMITS: Record<
	SpringNumberKey,
	{
		readonly min: number;
		readonly max: number;
		readonly step: number;
	}
> = {
	damping: {min: 1, max: 200, step: 1},
	durationRestThreshold: {min: 0.001, max: 0.5, step: 0.001},
	mass: {min: 0.1, max: 20, step: 0.1},
	stiffness: {min: 1, max: 1000, step: 1},
};

export const SPRING_DECIMAL_PLACES: Record<SpringNumberKey, number> = {
	damping: 0,
	durationRestThreshold: 3,
	mass: 2,
	stiffness: 0,
};

export const SPRING_FALLBACKS: Record<SpringNumberKey, number> = {
	damping: DEFAULT_SPRING_EASING.damping,
	durationRestThreshold: DEFAULT_DURATION_REST_THRESHOLD,
	mass: DEFAULT_SPRING_EASING.mass,
	stiffness: DEFAULT_SPRING_EASING.stiffness,
};

const clamp = (value: number, min: number, max: number) => {
	return Math.min(max, Math.max(min, value));
};

export const sanitizeBezier = (bezier: CubicBezierTuple): CubicBezierTuple => [
	clamp(bezier[0], 0, 1),
	clamp(bezier[1], Y_MIN, Y_MAX),
	clamp(bezier[2], 0, 1),
	clamp(bezier[3], Y_MIN, Y_MAX),
];

export const isSpringEasing = (
	easing: EditorKeyframeEasing,
): easing is SpringEasing => {
	return easing.type === 'spring';
};

const isBezierEasing = (
	easing: EditorKeyframeEasing,
): easing is BezierEasing => {
	return easing.type === 'bezier';
};

export const easingToBezier = (
	easing: EditorKeyframeEasing,
): CubicBezierTuple => {
	return isBezierEasing(easing)
		? sanitizeBezier([easing.x1, easing.y1, easing.x2, easing.y2])
		: LINEAR_BEZIER;
};

export const easingToMode = (easing: EditorKeyframeEasing): EditorMode => {
	if (isSpringEasing(easing)) {
		return 'spring';
	}

	return easing.type === 'step1' ? 'hold' : 'bezier';
};

export const roundCoordinate = (value: number) =>
	roundToDecimalPlaces(value, 4);

export const serializeBezier = (
	bezier: CubicBezierTuple,
): EditorKeyframeEasing => {
	const rounded = sanitizeBezier(bezier).map(
		roundCoordinate,
	) as CubicBezierTuple;
	if (rounded[0] === rounded[1] && rounded[2] === rounded[3]) {
		return LINEAR_EASING;
	}

	return {
		type: 'bezier',
		x1: rounded[0],
		y1: rounded[1],
		x2: rounded[2],
		y2: rounded[3],
	};
};

export const sanitizeSpringValue = (
	value: number,
	key: SpringNumberKey,
	fallback: number,
) => {
	const limits = SPRING_LIMITS[key];
	if (!Number.isFinite(value)) {
		return fallback;
	}

	return roundToDecimalPlaces(
		clamp(value, limits.min, limits.max),
		SPRING_DECIMAL_PLACES[key],
	);
};

export const sanitizeSpring = (spring: SpringEasing): SpringEasing => ({
	type: 'spring',
	allowTail: spring.allowTail,
	damping: sanitizeSpringValue(
		spring.damping,
		'damping',
		DEFAULT_SPRING_EASING.damping,
	),
	durationRestThreshold:
		spring.durationRestThreshold === null
			? null
			: sanitizeSpringValue(
					spring.durationRestThreshold,
					'durationRestThreshold',
					DEFAULT_DURATION_REST_THRESHOLD,
				),
	mass: sanitizeSpringValue(spring.mass, 'mass', DEFAULT_SPRING_EASING.mass),
	overshootClamping: spring.overshootClamping,
	stiffness: sanitizeSpringValue(
		spring.stiffness,
		'stiffness',
		DEFAULT_SPRING_EASING.stiffness,
	),
});

export const easingToSpring = (easing: EditorKeyframeEasing): SpringEasing => {
	return isSpringEasing(easing)
		? sanitizeSpring(easing)
		: DEFAULT_SPRING_EASING;
};

export const serializeSpring = (spring: SpringEasing): EditorKeyframeEasing => {
	return sanitizeSpring(spring);
};

export const areEasingsEqual = (
	first: EditorKeyframeEasing,
	second: EditorKeyframeEasing,
) => {
	if (first === second) {
		return true;
	}

	if (first.type !== second.type) {
		return false;
	}

	switch (first.type) {
		case 'linear':
		case 'step1':
			return true;
		case 'spring':
			return (
				second.type === 'spring' &&
				first.allowTail === second.allowTail &&
				first.damping === second.damping &&
				first.durationRestThreshold === second.durationRestThreshold &&
				first.mass === second.mass &&
				first.overshootClamping === second.overshootClamping &&
				first.stiffness === second.stiffness
			);
		case 'bezier':
			return (
				second.type === 'bezier' &&
				first.x1 === second.x1 &&
				first.y1 === second.y1 &&
				first.x2 === second.x2 &&
				first.y2 === second.y2
			);
		default:
			throw new Error(
				`Unsupported easing: ${JSON.stringify(first satisfies never)}`,
			);
	}
};

export const easingToFunction = (easing: EditorKeyframeEasing) =>
	Internals.easingToFn({
		easing,
		forceSpringAllowTail: null,
	});
