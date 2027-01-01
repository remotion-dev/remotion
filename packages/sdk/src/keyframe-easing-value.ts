import {Internals} from 'remotion';
import type {EditorKeyframeEasing} from './keyframes';
import {roundToDecimalPlaces} from './translate-value';

type CubicBezierTuple = [number, number, number, number];
type BezierEasing = Extract<EditorKeyframeEasing, {type: 'bezier'}>;
type SpringEasing = Extract<EditorKeyframeEasing, {type: 'spring'}>;
type SpringNumberKey =
	| 'damping'
	| 'durationRestThreshold'
	| 'mass'
	| 'stiffness';

const Y_MIN = -2;
const Y_MAX = 3;
const BEZIER_DECIMAL_PLACES = 4;
const LINEAR_EASING: EditorKeyframeEasing = {type: 'linear'};
const LINEAR_BEZIER: CubicBezierTuple = [0.25, 0.25, 0.75, 0.75];
const DEFAULT_DURATION_REST_THRESHOLD = 0.02;
const DEFAULT_SPRING_EASING: SpringEasing = {
	type: 'spring',
	allowTail: true,
	damping: 10,
	durationRestThreshold: DEFAULT_DURATION_REST_THRESHOLD,
	mass: 1,
	overshootClamping: false,
	stiffness: 100,
};
const SPRING_LIMITS: Record<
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

const SPRING_DECIMAL_PLACES: Record<SpringNumberKey, number> = {
	damping: 0,
	durationRestThreshold: 3,
	mass: 2,
	stiffness: 0,
};

const getSpringLimit = (key: SpringNumberKey) => ({
	...SPRING_LIMITS[key],
	decimalPlaces: SPRING_DECIMAL_PLACES[key],
});

/**
 * The values that the Remotion Studio allows for a bezier or spring easing.
 * Spring values outside are clamped by `getTimelineKeyframeEasingFields()` and
 * `getTimelineKeyframeEasingToWrite()`, and rounded to `decimalPlaces`.
 * Bezier x values are clamped to 0 to 1 and y values are only rounded: an
 * editor clamps the y that the user edits, and draws a control point outside
 * at the edge of the graph.
 */
export const timelineKeyframeEasingLimits = {
	bezier: {
		/** The time axis of the two control points. */
		x: {min: 0, max: 1},
		/** The value axis of the two control points; values outside 0 to 1 overshoot. */
		y: {min: Y_MIN, max: Y_MAX},
		decimalPlaces: BEZIER_DECIMAL_PLACES,
	},
	spring: {
		damping: getSpringLimit('damping'),
		durationRestThreshold: {
			...getSpringLimit('durationRestThreshold'),
			/** The value of the default spring, shown for a spring that does not set it. */
			default: DEFAULT_DURATION_REST_THRESHOLD,
		},
		mass: getSpringLimit('mass'),
		stiffness: getSpringLimit('stiffness'),
	},
} as const;

const clamp = (value: number, min: number, max: number) => {
	return Math.min(max, Math.max(min, value));
};

const isSpringEasing = (
	easing: EditorKeyframeEasing,
): easing is SpringEasing => {
	return easing.type === 'spring';
};

const isBezierEasing = (
	easing: EditorKeyframeEasing,
): easing is BezierEasing => {
	return easing.type === 'bezier';
};

const clampBezierX = (bezier: CubicBezierTuple): CubicBezierTuple => [
	clamp(bezier[0], 0, 1),
	bezier[1],
	clamp(bezier[2], 0, 1),
	bezier[3],
];

const easingToBezier = (easing: EditorKeyframeEasing): CubicBezierTuple => {
	return isBezierEasing(easing)
		? clampBezierX([easing.x1, easing.y1, easing.x2, easing.y2])
		: LINEAR_BEZIER;
};

const easingToMode = (
	easing: EditorKeyframeEasing,
): TimelineKeyframeEasingMode => {
	if (isSpringEasing(easing)) {
		return 'spring';
	}

	return easing.type === 'step1' ? 'hold' : 'bezier';
};

const roundCoordinate = (value: number) =>
	roundToDecimalPlaces(value, BEZIER_DECIMAL_PLACES);

const serializeBezier = (bezier: CubicBezierTuple): EditorKeyframeEasing => {
	const rounded = clampBezierX(bezier).map(roundCoordinate) as CubicBezierTuple;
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

const sanitizeSpringValue = (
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

const sanitizeSpring = (spring: SpringEasing): SpringEasing => ({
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

const easingToSpring = (easing: EditorKeyframeEasing): SpringEasing => {
	return isSpringEasing(easing)
		? sanitizeSpring(easing)
		: DEFAULT_SPRING_EASING;
};

/** The kind of easing that an easing editor shows. */
type TimelineKeyframeEasingMode = 'bezier' | 'hold' | 'spring';

/** The fields of an easing editor for one easing. */
export type TimelineKeyframeEasingFields = {
	readonly mode: TimelineKeyframeEasingMode;
	/** The control points `[x1, y1, x2, y2]`, with x clamped to 0 to 1 and y as written, also outside the limits. Linear for an easing that is not a bezier. */
	readonly bezier: [number, number, number, number];
	/** The spring, clamped to the limits and rounded. The default spring for an easing that is not a spring. */
	readonly spring: SpringEasing;
};

/**
 * Reads an easing into the fields of an easing editor: its mode, and a bezier
 * and a spring to show when the user switches the mode.
 */
export const getTimelineKeyframeEasingFields = (
	easing: EditorKeyframeEasing,
): TimelineKeyframeEasingFields => ({
	mode: easingToMode(easing),
	bezier: easingToBezier(easing),
	spring: easingToSpring(easing),
});

/**
 * The easing to write into the source: spring values are clamped to the limits
 * and rounded, bezier x values are clamped to 0 to 1, bezier control points
 * are rounded, and a bezier on the diagonal becomes linear.
 */
export const getTimelineKeyframeEasingToWrite = (
	easing: EditorKeyframeEasing,
): EditorKeyframeEasing => {
	if (isBezierEasing(easing)) {
		return serializeBezier([easing.x1, easing.y1, easing.x2, easing.y2]);
	}

	return isSpringEasing(easing) ? sanitizeSpring(easing) : easing;
};

/** Whether two easings are the same, value by value. */
export const areTimelineKeyframeEasingsEqual = ({
	first,
	second,
}: {
	readonly first: EditorKeyframeEasing;
	readonly second: EditorKeyframeEasing;
}): boolean => {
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

/** The easing as a function from progress (0 to 1) to the eased progress, as `interpolate()` applies it. */
export const getTimelineKeyframeEasingFunction = (
	easing: EditorKeyframeEasing,
): ((progress: number) => number) =>
	Internals.easingToFn({
		easing,
		forceSpringAllowTail: null,
	});
