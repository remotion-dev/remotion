import {hasApplicableAnimation} from './has-applicable-animation';
import {canApplyCssTransforms} from './has-transform';
import {getMaskImageValue} from './mask-image';
import {
	getBoxContainment,
	hasFixedContainingBlockStyle,
	isContainingBlockKeyframe,
	willChangeContainingBlock,
} from './overflow-clip';

const willChangeBackdropRootProperties = new Set([
	'opacity',
	'filter',
	'backdrop-filter',
	'clip-path',
	'mask',
	'mask-image',
	'mix-blend-mode',
]);

const willChangeStackingContextProperties = new Set([
	...willChangeBackdropRootProperties,
	...willChangeContainingBlock,
	'view-transition-name',
	'isolation',
	'position',
]);

// A transform isolates blending but does not stop backdrop sampling.
// https://drafts.csswg.org/filter-effects-2/#BackdropRoot
export const createsBackdropRoot = (
	style: CSSStyleDeclaration,
	hasMask: boolean,
) =>
	style.display !== 'contents' &&
	(hasMask ||
		style.opacity !== '1' ||
		style.filter !== 'none' ||
		style.clipPath !== 'none' ||
		style.backdropFilter !== 'none' ||
		style.mixBlendMode !== 'normal' ||
		(style.willChange !== 'auto' &&
			style.willChange
				.split(',')
				.some((property) =>
					willChangeBackdropRootProperties.has(property.trim()),
				)));

// Boxless ancestors do not interrupt flex or grid item participation.
export const isFlexOrGridContainer = (element: Element | null) => {
	for (let parent = element; parent; parent = parent.parentElement) {
		const {display} = getComputedStyle(parent);
		if (display !== 'contents')
			return display.includes('flex') || display.includes('grid');
	}

	return false;
};

const zIndexApplies = (element: Element, style: CSSStyleDeclaration) =>
	style.position !== 'static' || isFlexOrGridContainer(element.parentElement);

export const hasStackingHintOrAnimation = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	hasApplicableAnimation(
		element,
		(keyframe) =>
			'opacity' in keyframe ||
			isContainingBlockKeyframe(element, style, keyframe),
	) ||
	style.willChange.split(',').some((value) => {
		const property = value.trim();
		if (property === 'z-index') return zIndexApplies(element, style);
		return willChangeStackingContextProperties.has(property);
	});

// https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Stacking_context#features_creating_stacking_contexts
// Every stacking context is an isolated group for mix-blend-mode.
export const createsStackingContext = (
	element: Element,
	style = getComputedStyle(element),
) => {
	// display: contents has no box, so its children participate directly in
	// the ancestor's stacking context even if these properties are specified.
	if (style.display === 'contents') return false;

	if (style.zIndex !== 'auto' && zIndexApplies(element, style)) return true;
	return (
		style.position === 'fixed' ||
		style.position === 'sticky' ||
		parseFloat(style.opacity) < 1 ||
		hasFixedContainingBlockStyle(element, style) ||
		style.clipPath !== 'none' ||
		getMaskImageValue(style) !== null ||
		style.isolation === 'isolate' ||
		(Boolean(style.viewTransitionName) &&
			style.viewTransitionName !== 'none') ||
		style.mixBlendMode !== 'normal' ||
		hasStackingHintOrAnimation(element, style)
	);
};

// A boxless wrapper never participates as a flex or grid item.
export const getStackLevel = (element: Element, style: CSSStyleDeclaration) => {
	if (
		style.zIndex === 'auto' ||
		style.display === 'contents' ||
		!zIndexApplies(element, style)
	)
		return 0;
	return Number(style.zIndex);
};

// Grouping properties force the used value of transform-style to flat.
// https://drafts.csswg.org/css-transforms-2/#grouping-property-values
export const preserves3d = (
	element: Element,
	style = getComputedStyle(element),
) =>
	style.transformStyle === 'preserve-3d' &&
	canApplyCssTransforms({element, computedStyle: style}) &&
	style.overflow === 'visible' &&
	getBoxContainment(element, style) !== 'paint' &&
	parseFloat(style.opacity) === 1 &&
	style.filter === 'none' &&
	// A backdrop filter composites the children into the panel before projection.
	(!style.backdropFilter || style.backdropFilter === 'none') &&
	style.clipPath === 'none' &&
	getMaskImageValue(style) === null &&
	style.mixBlendMode === 'normal' &&
	style.isolation === 'auto';
