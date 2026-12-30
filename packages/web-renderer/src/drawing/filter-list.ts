import {scalePixelLengths, splitAtTopLevel} from './background-image-rect';

export type BlurStage = {
	type: 'blur';
	sigma: number;
	before: string;
	after: string;
};

type ShadowStage = {type: 'shadow'; value: string};
export type BackdropFilter =
	| {type: 'color'; value: string; opacity: number | null}
	| {type: 'spatial'; stages: (BlurStage | ShadowStage)[]};

const colorOperation =
	/^(brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia)\(([^)]+)\)$/;
const identity =
	/^(?:(?:opacity|brightness|contrast|saturate)\(1\)|(?:grayscale|invert|sepia)\(0\)|blur\(0px\)|hue-rotate\(0deg\))$/;

export type ForegroundFilter = {
	value: string;
	operations: string[];
	blur: boolean;
	group: boolean;
};

// Identity operations still establish CSS containing blocks and effect
// boundaries. Remove them only from the work done on the painted source.
export const parseForegroundFilter = (
	value: string,
): ForegroundFilter | null => {
	if (!value || value === 'none') return null;
	const operations = splitAtTopLevel(value, ' ').filter(
		(part) => !identity.test(part),
	);
	if (operations.length === 0) return null;
	return {
		value: operations.join(' '),
		operations,
		blur: operations.some((part) => part.startsWith('blur(')),
		// Alpha changes and out-of-range colors cannot be applied to each
		// paint separately. Clamp only after blending overlapping paints.
		group: operations.some((part) => {
			if (/^(?:opacity|hue-rotate|sepia|blur|drop-shadow|url)\(/.test(part))
				return true;
			const match = /^(?:brightness|contrast|saturate)\(([^)]+)\)$/.exec(part);
			return match !== null && Number(match[1]) > 1;
		}),
	};
};

// Resolve the whole list in order before deciding where to sample. A zero
// blur has no sampling footprint. An identity list still establishes a
// backdrop root and can contribute alpha when the input is translucent.
export const parseBackdropFilter = ({
	value,
	foreground,
	zoom,
	blurOnly,
}: {
	value: string;
	foreground: ForegroundFilter | null;
	zoom: number;
	blurOnly: boolean;
}): BackdropFilter | null => {
	const stages: (BlurStage | ShadowStage)[] = [];
	const colors: string[] = [];
	let opacity: number | null = 1;
	const operations = splitAtTopLevel(value, ' ');
	// Chromium applies the element's CSS filter to the backdrop before
	// clipping it to the panel. Foreground ink has its own filter bounds.
	// SVG filter references have a separate source rectangle and graph.
	if (!blurOnly && foreground && !foreground.value.includes('url('))
		operations.push(...foreground.operations);
	for (const operation of operations) {
		const part = scalePixelLengths(operation, zoom);
		if (identity.test(part)) continue;
		const blur = /^blur\(([\d.]+)px\)$/.exec(part);
		if (blur) {
			stages.push({
				type: 'blur',
				sigma: Number(blur[1]),
				before: colors.join(' '),
				after: '',
			});
			colors.length = 0;
			continue;
		}

		if (blurOnly) return null;
		if (part.startsWith('drop-shadow(')) {
			stages.push({type: 'shadow', value: [...colors, part].join(' ')});
			colors.length = 0;
			continue;
		}

		const match = colorOperation.exec(part);
		if (!match) return null;
		if (match[1] === 'opacity' && opacity !== null) opacity *= Number(match[2]);
		else opacity = null;
		colors.push(part);
	}

	const tail = colors.join(' ');
	const last = stages.at(-1);
	if (!last)
		return !blurOnly
			? {type: 'color', value: tail || 'opacity(1)', opacity}
			: null;
	if (last.type === 'blur') last.after = tail;
	else if (tail) last.value += ' ' + tail;
	return {type: 'spatial', stages};
};
