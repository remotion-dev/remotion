import {createLinearGradient} from './create-linear-gradient.js';

export type LinearGradientUvCoordinate = readonly [number, number];

export type LinearGradientParams = {
	/**
	 * UV coordinate where `startColor` is reached. Defaults to `[0, 0.5]`.
	 */
	readonly start?: LinearGradientUvCoordinate;
	/**
	 * UV coordinate where `endColor` is reached. Defaults to `[1, 0.5]`.
	 */
	readonly end?: LinearGradientUvCoordinate;
	/**
	 * Color at `start`. Defaults to black.
	 */
	readonly startColor?: string;
	/**
	 * Color at `end`. Defaults to white.
	 */
	readonly endColor?: string;
};

export const linearGradient = createLinearGradient<LinearGradientParams>({
	type: 'dev.remotion.effects.linearGradient',
	name: 'linearGradient',
	slug: 'linear-gradient',
	repeating: false,
	defaults: {
		start: [0, 0.5],
		end: [1, 0.5],
		startColor: '#000000',
		endColor: '#ffffff',
	},
});
