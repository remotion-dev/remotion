import type {VisibilitySnapshot} from '../internal-state';
import {canApplyCssTransforms, isReplacedElement} from './has-transform';
import {getMaskImageValue} from './mask-image';
import {instanceInput} from './svg-instance-input';
import {captureSvgVisibility} from './turn-svg-into-drawable';

export const hasCurvedOrDiagonalClip = (style: CSSStyleDeclaration) =>
	/^(circle|ellipse|polygon|path)\(.+\)$/.test(style.clipPath);

export const coversBackdrop = (style: CSSStyleDeclaration) =>
	style.backgroundColor.startsWith('rgb(') &&
	style.backgroundClip === 'border-box' &&
	style.backgroundBlendMode === 'normal' &&
	style.borderRadius === '0px';

const backdropRootHint =
	/(?:^|,)\s*(?:opacity|filter|backdrop-filter|clip-path|mask|mask-image|mix-blend-mode)\s*(?:,|$)/;

const willChangeStackingContextProperties = new Set([
	'opacity',
	'transform',
	'translate',
	'scale',
	'rotate',
	'perspective',
	'filter',
	'backdrop-filter',
	'clip-path',
	'mask',
	'mask-image',
	'mix-blend-mode',
	'view-transition-name',
	'isolation',
	'position',
	'contain',
]);

// Layout and paint containment require a principal box and do not
// apply to non-atomic inlines or internal table boxes other than cells.
const canContainPaint = (element: Element, display: string) => {
	if (display === 'inline')
		return element instanceof SVGSVGElement || isReplacedElement(element);
	if (display.startsWith('table-'))
		return display === 'table-cell' || display === 'table-caption';
	return display !== 'none' && display !== 'contents';
};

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
export const createsStackingContext = (element: Element) => {
	const style = getComputedStyle(element);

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
		// content-visibility implies containment without changing computed contain.
		((style.contentVisibility === 'auto' ||
			style.contentVisibility === 'hidden' ||
			/\b(paint|layout|strict|content)\b/.test(style.contain)) &&
			canContainPaint(element, style.display)) ||
		style.mixBlendMode !== 'normal' ||
		hasStackingHintOrAnimation(element, style)
	);
};

// A transparent host with no other paint can travel with its generated
// boxes when they all participate at the same positive stack level.
const generatedStackLevel = (element: Element, style: CSSStyleDeclaration) => {
	if (
		!(element instanceof HTMLDivElement) ||
		element.hasChildNodes() ||
		style.position === 'static' ||
		style.display === 'contents' ||
		style.backgroundImage !== 'none' ||
		style.borderWidth !== '0px' ||
		style.boxShadow !== 'none' ||
		style.outlineStyle !== 'none' ||
		style.overflow !== 'visible' ||
		style.backgroundColor !== 'rgba(0, 0, 0, 0)'
	)
		return 0;
	let level = 0;
	for (const selector of ['::before', '::after']) {
		const pseudo = getComputedStyle(element, selector);
		if (
			pseudo.content === 'none' ||
			pseudo.content === 'normal' ||
			pseudo.display === 'none'
		)
			continue;
		const z = Number(pseudo.zIndex);
		if (
			pseudo.content !== '""' ||
			pseudo.position === 'static' ||
			!(z > 0) ||
			(level !== 0 && level !== z)
		)
			return 0;
		level = z;
	}

	return level && !createsStackingContext(element) ? level : 0;
};

// A boxless wrapper never participates as a flex or grid item.
export const getStackLevel = (element: Element, style: CSSStyleDeclaration) => {
	if (style.zIndex === 'auto') return generatedStackLevel(element, style);
	if (style.display === 'contents') return 0;
	if (
		style.position === 'static' &&
		!isFlexOrGridContainer(element.parentElement)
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
	parseFloat(style.opacity) === 1 &&
	style.filter === 'none' &&
	style.clipPath === 'none' &&
	getMaskImageValue(style) === null &&
	style.mixBlendMode === 'normal' &&
	style.isolation === 'auto';

// Each layer already isolates its root. Descendants with partial opacity need
// their own layer, as do stacking contexts containing a blending descendant.
export const getElementsNeedingIsolation = ({
	interleavedGroups,
	visibility,
	rootElement,
	acceptNode,
}: {
	rootElement: HTMLElement | SVGElement;
	interleavedGroups: WeakSet<Element>;
	visibility: VisibilitySnapshot | null;
	acceptNode: (node: Node) => number;
}) => {
	const isolatedElements = new WeakSet<Element>();
	const treeWalker = document.createTreeWalker(
		rootElement,
		NodeFilter.SHOW_ELEMENT,
		acceptNode,
	);

	while (treeWalker.nextNode()) {
		const element = treeWalker.currentNode as Element;
		const style = getComputedStyle(element);
		visibility?.set(element, style.visibility);
		// A negative descendant can precede its wrapper's background. A
		// positive one can follow its wrapper's later siblings. In either
		// case, the direct children can already look sorted.
		const level = getStackLevel(element, style);
		if (level) {
			let group = element.parentElement;
			let nested = false;
			while (group) {
				// collectBoxChildren promotes descendants through display: contents.
				// Only a real box between the layer and this group needs splitting.
				if (
					group !== rootElement &&
					getComputedStyle(group).display === 'contents'
				) {
					group = group.parentElement;
					continue;
				}

				const boundary = group === rootElement || createsStackingContext(group);
				if (nested && (level < 0 ? boundary : group.childElementCount > 1)) {
					interleavedGroups.add(group);
				}

				if (boundary) break;
				nested = true;
				group = group.parentElement;
			}
		}

		// SVG descendants are serialized as one image and skipped by the walker.
		if (visibility && element instanceof SVGSVGElement) {
			for (const child of element.querySelectorAll('*')) {
				const computed = getComputedStyle(child);
				visibility.set(child, computed.visibility);
				// Layout overrides can also activate svg[style] > foreignObject rules.
				if (child.parentNode === element && style.visibility !== 'visible') {
					visibility.backgrounds.set(
						child,
						computed.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
							computed.backgroundImage !== 'none'
							? computed.background
							: '',
					);
				}

				// Layout overrides can activate selectors such as svg[style] use.
				if (child.localName === 'use') {
					const variables = new Map<string, string>();
					const root = child.getRootNode();
					for (const name of computed) {
						if (!name.startsWith('--')) continue;
						// A visibility alias can reference a paint variable in an
						// unused fallback. Capture its value before layout overrides.
						// Serialization only copies inputs used by the template.
						const value =
							root instanceof Document || root instanceof ShadowRoot
								? instanceInput(child, root, computed, name)
								: computed.getPropertyValue(name);
						if (value) variables.set(name, value);
					}

					visibility.useVariables.set(child, variables);
				}
			}

			// Resolve nested aliases while selectors still see authored attributes.
			// Transform measurement can add a temporary style to the root SVG.
			if (element.querySelector('use'))
				visibility.svgInstances?.set(
					element,
					captureSvgVisibility(element, visibility),
				);
			else visibility.svgInstances?.delete(element);
		}

		const opacity = parseFloat(style.opacity);
		if (opacity > 0 && opacity < 1 && style.display !== 'contents') {
			isolatedElements.add(element);
		}

		// Basic clips and will-change hints can establish a backdrop root
		// without otherwise requiring a separate canvas.
		// A descendant blur must only sample paint inside the clipped group.
		if (style.backdropFilter?.startsWith('blur(')) {
			// Apply antialiased edges once to the blur and foreground together.
			if (
				hasCurvedOrDiagonalClip(style) &&
				!coversBackdrop(style) &&
				style.display !== 'contents' &&
				/Chrome\/|Chromium\//.test(navigator.userAgent)
			)
				isolatedElements.add(element);
			for (
				let parent = element.parentElement;
				parent && parent !== rootElement;
				parent = parent.parentElement
			) {
				if (isolatedElements.has(parent)) break;
				const ancestorStyle = getComputedStyle(parent);
				if (
					ancestorStyle.display !== 'contents' &&
					(/^(circle|ellipse|polygon|inset|path)\(/.test(
						ancestorStyle.clipPath,
					) ||
						backdropRootHint.test(ancestorStyle.willChange))
				) {
					isolatedElements.add(parent);
					break;
				}
			}
		}

		if (style.mixBlendMode === 'normal') {
			continue;
		}

		let ancestor = element.parentElement;
		while (ancestor && ancestor !== rootElement) {
			if (isolatedElements.has(ancestor)) {
				break;
			}

			if (createsStackingContext(ancestor)) {
				isolatedElements.add(ancestor);
				break;
			}

			ancestor = ancestor.parentElement;
		}
	}

	return isolatedElements;
};

export const hasPreserve3dParent = (element: Element) => {
	for (
		let parent = element.parentElement;
		parent;
		parent = parent.parentElement
	) {
		const style = getComputedStyle(parent);
		if (style.display !== 'contents') return preserves3d(parent, style);
	}

	return false;
};
