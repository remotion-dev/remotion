import {splitAtTopLevel} from './background-image-rect';

export type Layer = Pick<
	CSSStyleDeclaration,
	| 'backgroundImage'
	| 'backgroundBlendMode'
	| 'backgroundClip'
	| 'backgroundOrigin'
	| 'backgroundRepeat'
	| 'backgroundPosition'
	| 'backgroundSize'
>;

// Computed longhands can have different list lengths. CSS cycles each
// list independently, starting with the topmost image.
const parseLayers = (
	style: CSSStyleDeclaration,
	blended: boolean,
): Layer[] | null => {
	const serialized = style.backgroundImage;
	// Computed image functions are separated by a comma after the closing
	// parenthesis. A disabled overlay still occupies a slot in each list.
	if (!serialized.startsWith('none,') && !serialized.includes('),'))
		return null;
	const images = splitAtTopLevel(serialized, ',');
	if (
		images.length < 2 ||
		images.every((image) => image === 'none') ||
		!images.every(
			(image) =>
				image === 'none' ||
				image.startsWith('linear-gradient(') ||
				image.startsWith('url('),
		)
	)
		return null;
	const layerValues = (value: string) => {
		const values = splitAtTopLevel(value, ',');
		return (index: number) => values[index % values.length];
	};

	const blend = layerValues(style.backgroundBlendMode);
	if (images.some((_, i) => blend(i) !== 'normal') !== blended) return null;
	const clip = layerValues(style.backgroundClip);
	if (
		blended &&
		(clip(0) === 'text' || images.some((_, i) => clip(i) !== clip(0)))
	)
		return null;
	const origin = layerValues(style.backgroundOrigin);
	const position = layerValues(style.backgroundPosition);
	const size = layerValues(style.backgroundSize);
	const repeat = layerValues(style.backgroundRepeat);
	return images.map((backgroundImage, index) => ({
		backgroundImage,
		backgroundClip: clip(index),
		backgroundBlendMode: blend(index),
		backgroundOrigin: origin(index),
		backgroundRepeat: repeat(index),
		backgroundPosition: position(index),
		backgroundSize: size(index),
	}));
};

// Only independently painted layers need the renderer's group filter pass.
export const getLinearLayers = (style: CSSStyleDeclaration) =>
	parseLayers(style, false);

export const getBlendedLayers = (style: CSSStyleDeclaration) =>
	parseLayers(style, true);
