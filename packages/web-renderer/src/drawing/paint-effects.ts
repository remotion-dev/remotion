import type {PaintEffects} from '../display-list';
import type {InternalState} from '../internal-state';
import {splitAtTopLevel} from './background-image-rect';
import {getSvgClipForPrecompositing} from './clip-path';
import {parseForegroundFilter, type ForegroundFilter} from './filter-list';
import {getLinearLayers} from './linear-layers';
import {getMaskImageValue, parseMaskImage} from './mask-image';
import {needsCjkFilterGroup} from './text/cjk';

const needsSubtreeFilter = (
	element: Element,
	style: CSSStyleDeclaration,
	filter: ForegroundFilter,
	effects: PaintEffects | null,
) => {
	if (!(element instanceof HTMLElement)) return false;
	if (!element.childElementCount) {
		// Blur samples beyond the rounded clip. Paint the shape before filtering
		// so the clip cannot cut off the halo on a childless card.
		if (
			filter.blur &&
			style.borderRadius !== '0px' &&
			style.backgroundColor !== 'rgba(0, 0, 0, 0)'
		)
			return true;
		// Even a transparent box can paint overlapping shadows. CSS applies
		// the filter to the combined result, including their overlap.
		if (
			style.boxShadow !== 'none' &&
			splitAtTopLevel(style.boxShadow, ',').length > 1
		)
			return true;
		// Text, borders and inset shadows are separate paints even on a leaf.
		// Apply the filter after they have blended with the background.
		return (
			(style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
				style.backgroundImage !== 'none') &&
			(element.hasChildNodes() ||
				style.borderWidth !== '0px' ||
				style.boxShadow !== 'none' ||
				element instanceof HTMLImageElement ||
				element instanceof HTMLCanvasElement ||
				element instanceof HTMLVideoElement)
		);
	}

	// A child filter can replace its parent's canvas filter. Group the
	// source once, using the dependencies found while recording the frame.
	return filter.group || !effects || effects.filteredChildren;
};

// CSS mix-blend-mode keywords share their names with canvas composite
// operations, except plus-lighter which is called lighter on canvas.
export const getBlendMode = (
	mixBlendMode: string,
): GlobalCompositeOperation | null => {
	switch (mixBlendMode) {
		case 'multiply':
		case 'screen':
		case 'overlay':
		case 'darken':
		case 'lighten':
		case 'color-dodge':
		case 'color-burn':
		case 'hard-light':
		case 'soft-light':
		case 'difference':
		case 'exclusion':
		case 'hue':
		case 'saturation':
		case 'color':
		case 'luminosity':
			return mixBlendMode;
		case 'plus-lighter':
			return 'lighter';
		default:
			return null;
	}
};

// Snapshot authored effects before measuring any transforms. A layer
// replay can consume an effect without changing what its children inherit.
export const snapshotEffectStyle = (style: CSSStyleDeclaration) => ({
	opacity: parseFloat(style.opacity),
	blendMode: getBlendMode(style.mixBlendMode),
	clipPath: style.clipPath,
	maskImage: getMaskImageValue(style),
	filter: parseForegroundFilter(style.filter),
	hasBackdrop: Boolean(style.backdropFilter && style.backdropFilter !== 'none'),
});

// Decide what remains on the source for this pass. Mask and clip resources
// are resolved only for boxes we paint, so a hidden or skipped subtree never
// needs a working URL or a supported mask format.
export const resolveSourceEffects = ({
	element,
	style,
	effects,
	applied,
	isolated,
	measureText,
}: {
	element: HTMLElement | SVGElement;
	style: CSSStyleDeclaration;
	effects: PaintEffects | null;
	applied: InternalState['layerEffects'];
	isolated: boolean;
	measureText: boolean;
}) => {
	// Temporary measurement spans never contribute paint effects of their own.
	const source = effects ?? snapshotEffectStyle(style);
	const maskImageValue = applied || measureText ? null : source.maskImage;
	const maskImageInfo = maskImageValue
		? parseMaskImage(maskImageValue, style, element)
		: null;
	const blendMode = applied || measureText ? null : source.blendMode;
	const skipClip = measureText || applied?.clip;
	const {opacity, clipPath} = source;
	let svgClip = skipClip
		? null
		: getSvgClipForPrecompositing(clipPath, element, false);
	const hasBackdrop = !skipClip && source.hasBackdrop;
	const filter = measureText || applied?.filter ? null : source.filter;
	let filterForPrecompositing: string | null = null;
	if (
		filter &&
		(blendMode !== null ||
			isolated ||
			svgClip !== null ||
			filter.value.includes('url(') ||
			filter.value.includes('drop-shadow(') ||
			!('filter' in OffscreenCanvasRenderingContext2D.prototype) ||
			hasBackdrop ||
			needsSubtreeFilter(element, style, filter, effects) ||
			getLinearLayers(style) !== null ||
			// Clip the children before filtering so the halo extends past the clip.
			(filter.blur &&
				((element.currentCSSZoom ?? 1) !== 1 || effects?.clippedOverflow)) ||
			needsCjkFilterGroup(element, filter.value))
	) {
		filterForPrecompositing = filter.value;
	}

	// A single URL shape normally clips the source during drawing. A
	// precomposed SVG needs the shape on the filtered output instead.
	if (
		filterForPrecompositing &&
		!svgClip &&
		element instanceof SVGSVGElement &&
		clipPath.startsWith('url(')
	) {
		svgClip = getSvgClipForPrecompositing(clipPath, element, true);
	}

	// CSS clips the filtered result. Leave the source uncut so pixels
	// outside the shape can still contribute to the blur.
	if (
		!skipClip &&
		(filterForPrecompositing || hasBackdrop) &&
		!svgClip &&
		(element instanceof HTMLElement || element instanceof SVGSVGElement) &&
		/^(inset|polygon|circle|ellipse|path)\(/.test(clipPath)
	) {
		svgClip = clipPath;
	}

	return {
		opacity,
		maskImageValue,
		maskImageInfo,
		svgClip,
		filterForPrecompositing,
		blendMode,
	};
};
