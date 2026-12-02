import {createLinearGradient} from './create-linear-gradient.js';
import type {UvCoordinate} from './uv-coordinate.js';

export type RepeatingLinearGradientParams = {
	/** Start of a gradient period in element UV coordinates. Defaults to `[0.5, 0]`. */
	readonly start?: UvCoordinate;
	/** End of a gradient period in element UV coordinates. Defaults to `[0.5, 0.12]`. */
	readonly end?: UvCoordinate;
	/** Color at the start of each period. Defaults to `#e49a35`. */
	readonly startColor?: string;
	/** Color approached at the end of each period. Defaults to `#361b0c`. */
	readonly endColor?: string;
};

export const repeatingLinearGradient =
	createLinearGradient<RepeatingLinearGradientParams>({
		type: 'remotion/repeating-linear-gradient',
		name: 'repeatingLinearGradient',
		slug: 'repeating-linear-gradient',
		repeating: true,
		defaults: {
			start: [0.5, 0],
			end: [0.5, 0.12],
			startColor: '#e49a35',
			endColor: '#361b0c',
		},
	});
