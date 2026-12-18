import {splitAtTopLevel} from './background-image-rect';

export type Layer = Pick<
	CSSStyleDeclaration,
	| 'backgroundImage'
	| 'backgroundClip'
	| 'backgroundOrigin'
	| 'backgroundRepeat'
	| 'backgroundPosition'
	| 'backgroundSize'
>;

// Computed longhands can have different list lengths. CSS cycles each
// list independently, starting with the topmost image.
export const getLinearLayers = (style: CSSStyleDeclaration): Layer[] | null => {
	const serialized = style.backgroundImage;
	// A disabled overlay still occupies a slot before the first gradient.
	const stacked = serialized.startsWith('none,')
		? serialized.includes('linear-gradient(')
		: serialized.startsWith('linear-gradient(') && serialized.includes('),');
	if (!stacked) return null;
	const images = splitAtTopLevel(serialized, ',');
	if (
		images.length < 2 ||
		!images.every(
			(image) => image === 'none' || image.startsWith('linear-gradient('),
		) ||
		style.backgroundBlendMode
			.split(',')
			.some((mode) => mode.trim() !== 'normal')
	)
		return null;
	const layerValues = (value: string) => {
		const values = splitAtTopLevel(value, ',');
		return (index: number) => values[index % values.length];
	};

	const clip = layerValues(style.backgroundClip);
	const origin = layerValues(style.backgroundOrigin);
	const position = layerValues(style.backgroundPosition);
	const size = layerValues(style.backgroundSize);
	const repeat = layerValues(style.backgroundRepeat);
	return images.map((backgroundImage, index) => ({
		backgroundImage,
		backgroundClip: clip(index),
		backgroundOrigin: origin(index),
		backgroundRepeat: repeat(index),
		backgroundPosition: position(index),
		backgroundSize: size(index),
	}));
};
