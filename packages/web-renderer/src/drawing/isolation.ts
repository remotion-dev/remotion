import {canApplyCssTransforms} from './has-transform';
import {getMaskImageValue} from './mask-image';
import {getBoxContainment} from './overflow-clip';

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
	'transform',
	'translate',
	'scale',
	'rotate',
	'perspective',
	'view-transition-name',
	'isolation',
	'position',
	'contain',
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

// Chromium keeps a fade in its own layer during the initial delay
// and fully opaque stretches of the active interval. A CSS fade past its end can paint in flow,
// while a paused script effect with forwards fill still contributes.
export const hasApplicableAnimation = (
	element: Element,
	matches: (keyframe: ComputedKeyframe) => boolean,
) => {
	return element.getAnimations().some((animation) => {
		const {effect} = animation;
		if (
			!(effect instanceof KeyframeEffect) ||
			effect.target !== element ||
			effect.pseudoElement
		)
			return false;
		const {
			localTime,
			delay = 0,
			activeDuration,
			progress,
			endTime,
		} = effect.getComputedTiming();
		// Scroll and view timelines report percentages instead of milliseconds.
		// Use the browser's resolved progress when the timing units differ.
		const applies =
			animation instanceof CSSAnimation &&
			typeof localTime === 'number' &&
			typeof activeDuration === 'number' &&
			typeof endTime === 'number'
				? localTime < Math.min(endTime, delay + activeDuration)
				: progress !== null;
		return applies && effect.getKeyframes().some(matches);
	});
};

const hasStackingAnimation = (element: Element, style: CSSStyleDeclaration) =>
	hasApplicableAnimation(
		element,
		(keyframe) =>
			'opacity' in keyframe ||
			'filter' in keyframe ||
			'backdropFilter' in keyframe ||
			(canApplyCssTransforms({element, computedStyle: style}) &&
				('transform' in keyframe ||
					'scale' in keyframe ||
					'rotate' in keyframe ||
					'translate' in keyframe ||
					'offsetPath' in keyframe)),
	);

const zIndexApplies = (element: Element, style: CSSStyleDeclaration) =>
	style.position !== 'static' || isFlexOrGridContainer(element.parentElement);

export const hasStackingHintOrAnimation = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	hasStackingAnimation(element, style) ||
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
		(canApplyCssTransforms({element, computedStyle: style}) &&
			(style.transform !== 'none' ||
				style.translate !== 'none' ||
				style.scale !== 'none' ||
				style.rotate !== 'none' ||
				style.perspective !== 'none' ||
				(Boolean(style.offsetPath) && style.offsetPath !== 'none') ||
				style.transformStyle === 'preserve-3d')) ||
		style.filter !== 'none' ||
		style.backdropFilter !== 'none' ||
		style.clipPath !== 'none' ||
		getMaskImageValue(style) !== null ||
		style.isolation === 'isolate' ||
		(Boolean(style.viewTransitionName) &&
			style.viewTransitionName !== 'none') ||
		getBoxContainment(element, style) !== null ||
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
	style.clipPath === 'none' &&
	getMaskImageValue(style) === null &&
	style.mixBlendMode === 'normal' &&
	style.isolation === 'auto';
