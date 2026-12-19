import type {VisibilitySnapshot} from '../internal-state';
import {getBackgroundImageRect, splitAtTopLevel} from './background-image-rect';
import {parseBorderRadius} from './border-radius';
import {
	drawBorderRadius,
	getShadowOutsets,
	parseBoxShadow,
} from './draw-box-shadow';
import {
	getEmbeddedFontStyleForSvg,
	insertFontStyleInSvg,
} from './embed-registered-fonts-in-svg';
import {parseFilterOutsets} from './filter-outsets';
import {
	getBoxBasedOnBackgroundClip,
	getContentBox,
	getPaddingBox,
} from './get-padding-box';
import {fitsGradientSurface} from './gradient-surface';
import {hasLocalLayers} from './inset-paint';
import {isWebKit} from './opacity';
import {
	preserveSvgAttributeSelectors,
	svgStylesBeforeFilter,
} from './preserve-svg-style-selectors';
import {imageBlobDataUrl} from './raster-image-loader';
import {loadFallbackShadow, wrapShadowedSvg} from './wrap-shadowed-svg';

const textFontProperties = [
	'font-family',
	'font-size',
	'font-style',
	'font-weight',
	'font-stretch',
] as const;

// eslint-disable-next-line no-control-regex
export const xmlControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

export const serializeSvg = (svg: SVGSVGElement) =>
	new XMLSerializer().serializeToString(svg).replace(xmlControls, '');

const getSvgTextElements = (svg: SVGSVGElement) =>
	Array.from(
		svg.querySelectorAll<SVGTextContentElement>('text, tspan, textPath'),
	).filter((element) => element.namespaceURI === 'http://www.w3.org/2000/svg');

const readTextFont = (element: SVGTextContentElement) => {
	const style = getComputedStyle(element);
	return textFontProperties.map((property) => style.getPropertyValue(property));
};

export const snapshotSvgTextFonts = (svg: SVGSVGElement) =>
	new Map(
		getSvgTextElements(svg).map((element) => [element, readTextFont(element)]),
	);

const getReferencedTemplates = (svg: SVGSVGElement) => {
	const documentUrl = new URL(svg.ownerDocument.URL);
	documentUrl.hash = '';
	const templates = new Set<Element>();
	for (const use of svg.querySelectorAll('use')) {
		try {
			const url = new URL(use.href.baseVal, use.baseURI);
			const id = decodeURIComponent(url.hash.slice(1));
			url.hash = '';
			if (url.href !== documentUrl.href) continue;
			const template = svg.getElementById(id);
			if (template) templates.add(template);
		} catch {
			// Invalid authored references do not instantiate a template.
			continue;
		}
	}

	return templates;
};

const repairDeclarations = (
	style: string,
	declarations: CSSStyleDeclaration,
	doc: Document,
) => {
	const reparsed = doc.createElement('div').style;
	reparsed.cssText = style;
	const parsed = new Set(reparsed);
	const lost = Array.from(declarations)
		.filter((property) => !parsed.has(property))
		.map(
			(property) =>
				`${property}: ${declarations.getPropertyValue(property)}${declarations.getPropertyPriority(property) ? ' !important' : ''};`,
		);
	return lost.length === 0 ? null : [style, ...lost].join(' ');
};

// WebKit serializes `border-radius` together with `corner-shape` as `corner`
// shorthands, which it cannot parse while `CSSCornersShorthandEnabled` is off.
// Returns the style attribute with the declarations that would get lost
// appended, or `null` if parsing the attribute again loses nothing.
const getRepairedStyle = (element: Element) => {
	const style = element.getAttribute('style');
	if (!style?.includes('corner') || !('style' in element)) return null;
	const declarations = element.style as CSSStyleDeclaration;
	return repairDeclarations(style, declarations, element.ownerDocument);
};

const drawableBySvg = new WeakMap<
	SVGSVGElement,
	{
		fontStyleKey: string | null;
		serializedSvg: string;
		standaloneInset: boolean;
		drawable: Promise<HTMLImageElement>;
	}
>();

type VisibilityRule = Pick<
	CSSStyleRule,
	'parentRule' | 'selectorText' | 'style'
>;

const collectVisibilitySelectors = (
	source: CSSRuleList | CSSStyleSheet,
	element: Element,
	selectors: {
		visibility: VisibilityRule[];
		aliases: VisibilityRule[];
		external: VisibilityRule[];
		registrations: Map<string, string>;
	},
	requireProbe: () => void,
) => {
	const view = element.ownerDocument.defaultView!;
	if (source instanceof view.CSSStyleSheet) {
		if (
			source.disabled ||
			(source.media.mediaText &&
				!view.matchMedia(source.media.mediaText).matches)
		)
			return;
		// Titled sheets may belong to an inactive set even when disabled is
		// false. Probe document styles, but keep embedded expressions that
		// are serialized with the SVG and can resolve per instance.
		if (
			source.title &&
			!(source.ownerNode && element.contains(source.ownerNode))
		) {
			requireProbe();
			return;
		}

		let rules: CSSRuleList;
		try {
			rules = source.cssRules;
		} catch (error) {
			if (error instanceof DOMException && error.name === 'SecurityError') {
				requireProbe();
				return;
			}

			throw error;
		}

		collectVisibilitySelectors(rules, element, selectors, requireProbe);
		return;
	}

	for (const rule of source) {
		// Starting styles seed transitions and do not participate in the resting cascade.
		if (view.CSSStartingStyleRule && rule instanceof view.CSSStartingStyleRule)
			continue;
		if (view.CSSNamespaceRule && rule instanceof view.CSSNamespaceRule) {
			// matches() cannot resolve prefixes from this sheet.
			requireProbe();
		}

		if (rule instanceof view.CSSImportRule) {
			if (rule.supportsText && !view.CSS.supports(`(${rule.supportsText})`))
				continue;
			if (rule.styleSheet)
				collectVisibilitySelectors(
					rule.styleSheet,
					element,
					// Imported sheets are not available to a standalone SVG image.
					{...selectors, visibility: selectors.external},
					requireProbe,
				);
			continue;
		}

		if (
			rule instanceof view.CSSMediaRule &&
			!view.matchMedia(rule.conditionText).matches
		)
			continue;
		if (
			view.CSSSupportsRule &&
			rule instanceof view.CSSSupportsRule &&
			!view.CSS.supports(rule.conditionText)
		)
			continue;
		if (view.CSSPropertyRule && rule instanceof view.CSSPropertyRule) {
			selectors.registrations.set(rule.name, rule.cssText);
			continue;
		}

		const declaration =
			rule instanceof CSSStyleRule
				? rule
				: view.CSSNestedDeclarations &&
					  rule instanceof view.CSSNestedDeclarations
					? {selectorText: '&', parentRule: rule.parentRule, style: rule.style}
					: null;
		if (declaration) {
			const {style} = declaration;
			if (style.visibility || style.all) selectors.visibility.push(declaration);
			if (
				Array.from(style).some(
					(name) =>
						name.startsWith('--') &&
						style.getPropertyValue(name).includes('var('),
				)
			)
				selectors.aliases.push(declaration);
		}

		if ('cssRules' in rule)
			collectVisibilitySelectors(
				(rule as CSSGroupingRule).cssRules,
				element,
				selectors,
				requireProbe,
			);
	}
};

// Scope bounds and container queries depend on the matched element's ancestors. Ask the
// browser to evaluate the same nested conditions without changing visibility.
const matchesVisibilityConditions = (
	element: Element,
	rule: VisibilityRule,
	isReferenced: (node: Element) => boolean,
) => {
	const view = element.ownerDocument.defaultView!;

	// matches() binds :scope to the element. Let the stylesheet engine
	// bind it to the @scope root when evaluating the nested selector.
	// Rebuild the nesting context so the browser resolves & against the
	// authored parent, including implicit descendant selectors.
	const needsContext =
		rule.selectorText.includes(':scope') || rule.selectorText.includes('&');
	if (!needsContext && !element.matches(rule.selectorText)) return false;
	const selector = rule.selectorText;
	let query = '';
	for (let parent = rule.parentRule; parent; parent = parent.parentRule) {
		let header: string;
		if (parent instanceof CSSStyleRule) {
			header = parent.selectorText;
		} else if (
			view.CSSContainerRule &&
			parent instanceof view.CSSContainerRule
		) {
			header = '@container ' + parent.conditionText;
		} else if (view.CSSScopeRule && parent instanceof view.CSSScopeRule) {
			// The instance tree starts at the referenced template. A scope
			// rooted above it can match the source but not the instance.
			if (!parent.start) return false;
			const start = element.closest(parent.start);
			if (!start || !isReferenced(start)) return false;
			header =
				'@scope (' +
				parent.start +
				')' +
				(parent.end ? ' to (' + parent.end + ')' : '');
		} else continue;
		query =
			header +
			' {' +
			(query || selector + ' { --remotion-condition-match: 1 }') +
			'}';
	}

	if (!query) return !needsContext || element.matches(rule.selectorText);
	const root = element.getRootNode();
	if (!(root instanceof Document || root instanceof ShadowRoot)) return false;
	const sheet = new view.CSSStyleSheet();
	sheet.replaceSync(':where(svg *) { --remotion-condition-match: 0 }' + query);
	const previous = [...root.adoptedStyleSheets];
	root.adoptedStyleSheets = [...previous, sheet];
	try {
		return (
			view
				.getComputedStyle(element)
				.getPropertyValue('--remotion-condition-match')
				.trim() === '1'
		);
	} finally {
		root.adoptedStyleSheets = previous;
	}
};

const matchesRule = (
	element: Element,
	rule: VisibilityRule,
	isReferenced: (node: Element) => boolean,
	onUnknown: boolean,
) => {
	try {
		return matchesVisibilityConditions(element, rule, isReferenced);
	} catch (error) {
		// Namespace prefixes in a stylesheet are unavailable to matches().
		if (!(error instanceof DOMException && error.name === 'SyntaxError'))
			throw error;
		return onUnknown;
	}
};

const matchesVisibility = (
	selectors: VisibilityRule[],
	element: Element,
	onUnknown: boolean,
	isReferenced: (node: Element) => boolean,
) =>
	selectors.some((rule) => {
		// Inline visibility can resolve var() differently for each use.
		// Only an important author rule can override a normal inline value.
		if (
			(element instanceof SVGElement || element instanceof HTMLElement) &&
			(element.style.visibility || element.style.all) &&
			(element.style.getPropertyPriority('visibility') === 'important' ||
				element.style.getPropertyPriority('all') === 'important' ||
				(rule.style.getPropertyPriority('visibility') !== 'important' &&
					rule.style.getPropertyPriority('all') !== 'important'))
		)
			return false;

		return matchesRule(element, rule, isReferenced, onUnknown);
	});

const selectorFor = (element: Element, root: Document | ShadowRoot) => {
	const path: string[] = [];
	for (
		let current: Element | null = element;
		current;
		current = current.parentElement
	) {
		const parent = current.parentNode!;
		const index = Array.prototype.indexOf.call(parent.children, current) + 1;
		path.unshift(':nth-child(' + index + ')');
	}

	if (root instanceof Document) path[0] = ':root';
	else path.unshift(':host');

	return path.join(' > ');
};

// CSSOM returns decoded names from computed styles. Parse escaped
// identifiers with the browser so probes and snapshots use the same key.
const variableInputs = (expression: string) => {
	const names: string[] = [];
	for (const match of expression.matchAll(
		/var\(\s*(--(?:[\w-]|\P{ASCII}|\\(?:[0-9a-fA-F]{1,6}[\t\n\f\r ]?|[^0-9a-fA-F\n\r\f]))+)\s*[,)]/gu,
	)) {
		const raw = match[1];
		if (!raw.includes('\\')) {
			names.push(raw);
			continue;
		}

		const declaration = document.createElement('div').style;
		declaration.cssText = raw + ':initial';
		if (declaration.length) names.push(declaration.item(0));
	}

	return names;
};

// Only freeze a nested use's own variables. Inherited values come from
// its instance tree and may differ from those inside the original defs.
const inheritsVariable = (
	{source, template}: {source: Element; template: Element},
	root: Document | ShadowRoot,
	variable: string,
	input: string,
) => {
	// Probe outside the referenced subtree. A declaration on a group
	// between the use and the template boundary survives instantiation.
	const parent = template.parentElement;
	if (!parent) return false;
	const sheet = new source.ownerDocument.defaultView!.CSSStyleSheet();
	sheet.replaceSync(
		selectorFor(parent, root) +
			' {' +
			CSS.escape(input) +
			': remotion-inherited !important}',
	);
	const previous = [...root.adoptedStyleSheets];
	root.adoptedStyleSheets = [...previous, sheet];
	try {
		if (
			getComputedStyle(parent).getPropertyValue(input).trim() !==
			'remotion-inherited'
		)
			return null;
		return (
			getComputedStyle(source).getPropertyValue(variable).trim() ===
			'remotion-inherited'
		);
	} finally {
		root.adoptedStyleSheets = previous;
	}
};

// Test whether a declaration actually wins the cascade before copying an
// instance-dependent value. Never change the original element or stylesheet.
const tracksVisibility = ({
	element,
	root,
	source,
	property,
	expression,
}: {
	element: Element;
	root: Document | ShadowRoot;
	source: Element;
	property: string;
	expression: string | null;
}) => {
	const sheet = new element.ownerDocument.defaultView!.CSSStyleSheet();
	const marker =
		getComputedStyle(element).visibility === 'visible' ? 'hidden' : 'visible';
	sheet.replaceSync(
		selectorFor(source, root) +
			' {' +
			CSS.escape(property) +
			':' +
			marker +
			' !important}',
	);
	const previous = [...root.adoptedStyleSheets];
	const authored = new Set(source.getAnimations({subtree: true}));
	const cancelProbeTransitions = () => {
		for (const animation of source.getAnimations({subtree: true})) {
			if (
				animation instanceof CSSTransition &&
				(animation.transitionProperty === 'visibility' ||
					animation.transitionProperty === property) &&
				!authored.has(animation)
			)
				animation.cancel();
		}
	};

	root.adoptedStyleSheets = [...previous, sheet];
	try {
		cancelProbeTransitions();
		// A parent with inline !important can defeat the probe itself. In that
		// case a matching child value is not evidence of a local declaration.
		if (
			property === 'visibility' &&
			getComputedStyle(source).visibility !== marker
		)
			return null;
		if (getComputedStyle(element).visibility !== marker) return false;
		if (!expression) return true;
		// Two matching declarations can depend on the same variable. Compare
		// their fallback behavior with the browser's winner while it is unset.
		const {style} = sheet.cssRules[0] as CSSStyleRule;
		style.setProperty(property, 'initial', 'important');
		cancelProbeTransitions();
		const fallback = getComputedStyle(element).visibility;
		style.setProperty('visibility', expression, 'important');
		cancelProbeTransitions();
		return getComputedStyle(element).visibility === fallback;
	} finally {
		root.adoptedStyleSheets = previous;
		cancelProbeTransitions();
	}
};

// WebKit rounds small blur kernels out beyond three standard deviations.
// Leave a guard band per pass so the image edge cannot cut off the blur.
export const filterMargin = (
	filter: string | null,
	style: CSSStyleDeclaration,
) => {
	if (!filter) return null;
	const passes = filter.match(/(?:blur|drop-shadow)\(/g)?.length ?? 0;
	const outline =
		style.outlineStyle === 'none'
			? 0
			: Math.ceil(
					parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset),
				);
	if (!passes && outline <= 0 && style.boxShadow === 'none') return null;
	// The outline and the outer shadows share a source box before filtering.
	const {x, y, right, bottom} = getShadowOutsets(style.boxShadow, 'ordinary');
	const shadow = {left: x, top: y, right, bottom};
	const outsets = parseFilterOutsets(filter);
	const padded = (side: keyof typeof shadow) =>
		Math.max(outline, shadow[side]) + Math.ceil(outsets[side]) + 4 * passes;
	return {
		left: padded('left'),
		top: padded('top'),
		right: padded('right'),
		bottom: padded('bottom'),
	};
};

const wrapFilteredRetry = ({
	imageRoot,
	viewport,
	clipBox,
	box,
	filter,
	margin,
	style,
	agent,
}: {
	imageRoot: SVGSVGElement;
	viewport: ReturnType<typeof svgFilterMargins.get>;
	clipBox: DOMRect | null;
	box: {width: number; height: number};
	filter: string;
	margin: ReturnType<typeof filterMargin>;
	style: CSSStyleDeclaration;
	agent: string;
}) => {
	const asImage = (root: SVGSVGElement) =>
		'data:image/svg+xml;charset=utf-8,' +
		encodeURIComponent(serializeSvg(root));
	const pad = {left: 0, right: 0, top: 0, bottom: 0, ...margin};
	// An edge without shadow ink must clamp to the source edge during resampling.
	if (
		margin &&
		filter.includes('drop-shadow(') &&
		style.outlineStyle === 'none'
	) {
		const bounds = parseFilterOutsets(filter);
		for (const edge of ['top', 'right', 'bottom', 'left'] as const)
			if (!bounds[edge]) pad[edge] = 0;
	}

	const wrapper = imageRoot.ownerDocument.createElementNS(
		'http://www.w3.org/2000/svg',
		'svg',
	);
	wrapper.setAttribute('width', String(box.width + pad.left + pad.right));
	wrapper.setAttribute('height', String(box.height + pad.top + pad.bottom));
	const source = imageRoot.ownerDocument.createElementNS(
		'http://www.w3.org/2000/svg',
		'image',
	);
	// Space tiling may enlarge or crop the source independently of the filter halo.
	const {left = 0, right = 0, top = 0, bottom = 0} = viewport ?? {};
	source.setAttribute('width', String(box.width + left + right));
	source.setAttribute('height', String(box.height + top + bottom));
	source.setAttribute('x', String(pad.left - left));
	source.setAttribute('y', String(pad.top - top));
	const insets = clipBox
		? [
				top + clipBox.top,
				right + box.width - clipBox.right,
				bottom + box.height - clipBox.bottom,
				left + clipBox.left,
			]
		: [top, right, bottom, left];
	const clip =
		'inset(' +
		insets.map((v) => v + 'px').join(' ') +
		' round ' +
		style.borderRadius +
		')';
	imageRoot.style.setProperty('filter', 'none', 'important');
	wrapper.style.filter = filter;
	imageRoot.style.setProperty('clip-path', clip, 'important');
	if ('filter' in OffscreenCanvasRenderingContext2D.prototype)
		source.style.clipPath = clip + ' fill-box';
	// Firefox clips the gradient and the nested SVG separately. Keep the
	// two coverage masks independent where the foreground overlaps a corner.
	if (agent.includes('Firefox') && style.borderRadius !== '0px') {
		const background = source.cloneNode(false) as SVGImageElement;
		background.setAttribute(
			'href',
			asImage(imageRoot.cloneNode(false) as SVGSVGElement),
		);
		wrapper.appendChild(background);
		imageRoot.style.setProperty('background', 'none', 'important');
		source.style.clipPath = 'none';
	}

	source.setAttribute('href', asImage(imageRoot));
	wrapper.appendChild(source);
	if (style.outlineStyle === 'solid') {
		const line = parseFloat(style.outlineWidth);
		const gap = parseFloat(style.outlineOffset) + line / 2;
		// Stroke the centerline of the outline. Resolve percentages against the
		// unexpanded box, then offset each corner while preserving square corners.
		const radii = parseBorderRadius({
			borderRadius: style.borderRadius,
			width: box.width,
			height: box.height,
		});
		const adjust = (r: number) => (r === 0 ? 0 : Math.max(0, r + gap));
		const [tl, tr, br, bl] = [
			radii.topLeft,
			radii.topRight,
			radii.bottomRight,
			radii.bottomLeft,
		].map(({horizontal, vertical}) => ({
			x: adjust(horizontal),
			y: adjust(vertical),
		}));
		const x = pad.left - gap;
		const y = pad.top - gap;
		const endX = pad.left + box.width + gap;
		const endY = pad.top + box.height + gap;
		const outline = imageRoot.ownerDocument.createElementNS(
			'http://www.w3.org/2000/svg',
			'path',
		);
		outline.setAttribute(
			'd',
			[
				`M ${x + tl.x} ${y}`,
				`H ${endX - tr.x} A ${tr.x} ${tr.y} 0 0 1 ${endX} ${y + tr.y}`,
				`V ${endY - br.y} A ${br.x} ${br.y} 0 0 1 ${endX - br.x} ${endY}`,
				`H ${x + bl.x} A ${bl.x} ${bl.y} 0 0 1 ${x} ${endY - bl.y}`,
				`V ${y + tl.y} A ${tl.x} ${tl.y} 0 0 1 ${x + tl.x} ${y} Z`,
			].join(' '),
		);
		outline.setAttribute('fill', 'none');
		outline.setAttribute('stroke', style.outlineColor);
		outline.setAttribute('stroke-width', String(line));
		wrapper.appendChild(outline);
	}

	return {wrapper, pad};
};

// Filter the background, border and SVG together. Canvas applies the
// filter after restoring the border where supported. WebKit needs CSS.
const restoreFallbackFilter = (
	box: {width: number; height: number} | null | undefined,
	root: SVGSVGElement,
	paint: CSSStyleDeclaration,
	filter: string,
) => {
	paint.setProperty('filter', 'none', 'important');
	paint.setProperty('position', 'static', 'important');
	const canvasFilter = 'filter' in OffscreenCanvasRenderingContext2D.prototype;
	if (canvasFilter) paint.setProperty('outline', 'none', 'important');
	else root.style.setProperty('filter', filter, 'important');
	if (
		box &&
		paint.backgroundClip === 'border-box' &&
		paint.borderRadius === '0px' &&
		(paint.borderTop !== paint.borderRight ||
			paint.borderTop !== paint.borderBottom ||
			paint.borderTop !== paint.borderLeft) &&
		['left', 'right', 'top', 'bottom'].every((edge) => {
			const prop = 'border-' + edge;
			return (
				paint.getPropertyValue(prop + '-width') === '0px' ||
				(paint.getPropertyValue(prop + '-style') === 'solid' &&
					/^rgb\([0-9, ]+\)$/.test(paint.getPropertyValue(prop + '-color')))
			);
		})
	) {
		// Standalone SVG images paint their right and bottom CSS borders
		// outside the viewport. Shift a copy by both border widths on each
		// axis and clip the copies at the inside edges of the top and left
		// borders. This keeps the browser's native diagonal color joins.
		const {width: w, height: h} = box;
		const left = parseFloat(paint.borderLeftWidth);
		const top = parseFloat(paint.borderTopWidth);
		const dx = left + parseFloat(paint.borderRightWidth);
		const dy = top + parseFloat(paint.borderBottomWidth);
		const border = root.cloneNode(false) as SVGSVGElement;
		border.removeAttribute('style');
		border.setAttribute('width', String(w));
		border.setAttribute('height', String(h));
		for (const edge of ['top', 'bottom', 'left', 'right'])
			border.style.setProperty(
				'border-' + edge,
				paint.getPropertyValue('border-' + edge),
			);
		for (const x of dx ? [0, dx] : [0]) {
			for (const y of dy ? [0, dy] : [0]) {
				border.style.marginLeft = -x + 'px';
				border.style.marginTop = -y + 'px';
				const tile = root.ownerDocument.createElementNS(
					'http://www.w3.org/2000/svg',
					'image',
				);
				tile.setAttribute('width', String(w));
				tile.setAttribute('height', String(h));
				tile.setAttribute(
					'href',
					'data:image/svg+xml;charset=utf-8,' +
						encodeURIComponent(serializeSvg(border)),
				);
				tile.style.clipPath =
					'inset(' +
					(y ? top : 0) +
					'px ' +
					(x || !dx ? 0 : w - left) +
					'px ' +
					(y || !dy ? 0 : h - top) +
					'px ' +
					(x ? left : 0) +
					'px)';
				root.appendChild(tile);
			}
		}

		return (
			'inset(' +
			[
				paint.borderTopWidth,
				paint.borderRightWidth,
				paint.borderBottomWidth,
				paint.borderLeftWidth,
			].join(' ') +
			')'
		);
	}

	if (canvasFilter) return false;
	// A border on the image root expands its intrinsic size. A uniform
	// inside outline keeps the viewport unchanged and is filtered with it.
	const side = paint.borderTop;
	if (
		!side ||
		paint.borderTopStyle !== 'solid' ||
		side !== paint.borderRight ||
		side !== paint.borderBottom ||
		side !== paint.borderLeft
	)
		return false;
	root.style.setProperty('outline', side, 'important');
	root.style.setProperty(
		'outline-offset',
		'-' + paint.borderTopWidth,
		'important',
	);
	root.style.setProperty('border-radius', paint.borderRadius, 'important');
	return true;
};

// Filter outsets enlarge the image document. Resolve viewport units
// against the mounted page before changing its SVG or wrapping the clone.
// Keep percentage lengths live so each SVG viewport still resolves them.
const readViewportGeometry = (
	elements: Element[],
	sheets: (SVGStyleElement | HTMLStyleElement)[],
	isReferenced: (element: Element) => boolean,
) => {
	const viewportUnit = /[0-9.](?:s|l|d)?v(?:w|h|min|max|i|b)\b/i;

	const geometry = [
		// HTML inside foreignObject inherits these lengths from its own
		// subtree, outside the SVG text snapshot.
		'font-size',
		'line-height',
		'letter-spacing',
		'word-spacing',
		'width',
		'height',
		'x',
		'y',
		'cx',
		'cy',
		'r',
		'rx',
		'ry',
		'stroke-width',
		'transform',
		'translate',
		'transform-origin',
	];
	const fromSheet = new Map<string, CSSStyleRule[]>();
	const collect = (rules: CSSRuleList) => {
		for (const rule of rules) {
			if (rule instanceof CSSStyleRule) {
				for (const property of geometry) {
					const expression = rule.style.getPropertyValue(property);
					if (!viewportUnit.test(expression) && !expression.includes('var('))
						continue;
					const group = fromSheet.get(property) ?? [];
					group.push(rule);
					fromSheet.set(property, group);
				}
			}

			if ('cssRules' in rule) collect((rule as CSSGroupingRule).cssRules);
		}
	};

	for (const sheet of sheets) {
		if (!sheet.sheet || sheet.sheet.disabled) continue;
		try {
			collect(sheet.sheet.cssRules);
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'SecurityError'))
				throw error;
		}
	}

	const result: {index: number; property: string; value: string}[] = [];
	elements.forEach((element, index) => {
		if (
			!index ||
			!(element instanceof SVGElement || element instanceof HTMLElement)
		)
			return;
		// Computed custom properties already include inherited values and
		// substitutions through other variables. Leave percentage-only aliases
		// live so that each instance still resolves its own reference box.
		const dependsOnViewport = (expression: string) =>
			viewportUnit.test(expression) ||
			(expression.includes('var(') &&
				variableInputs(expression).some((name) =>
					viewportUnit.test(getComputedStyle(element).getPropertyValue(name)),
				));
		for (const property of geometry) {
			if (
				!fromSheet
					.get(property)
					?.some(
						(rule) =>
							matchesRule(element, rule, isReferenced, true) &&
							dependsOnViewport(rule.style.getPropertyValue(property)),
					) &&
				!dependsOnViewport(element.getAttribute(property) ?? '') &&
				!dependsOnViewport(element.style.getPropertyValue(property))
			)
				continue;
			const value = getComputedStyle(element).getPropertyValue(property);
			// Computed transforms serialize as matrices. Individual translations
			// can retain a percentage component alongside the resolved pixels.
			if (
				value &&
				(value.endsWith('px') ||
					property === 'transform' ||
					property === 'translate' ||
					property === 'transform-origin')
			)
				result.push({index, property, value});
		}
	});
	return result;
};

export const svgFilterMargins = new WeakMap<
	HTMLImageElement,
	ReturnType<typeof parseFilterOutsets>
>();

// Space ignores the specified position when two tiles fit. Extend the
// viewport by whole intervals so padding can expose neighboring tiles
// without changing the browser's gap calculation.
const spacedAxis = ({
	start,
	length,
	size,
	extent,
	canCrop,
}: {
	start: number;
	length: number;
	size: number;
	extent: number;
	canCrop: boolean;
}) => {
	if (size <= 0 || length < 2 * size) return null;
	const count = Math.floor(length / size);
	const interval = (length - size) / (count - 1);
	const gap = interval - size;
	const end = extent - start - length;
	// A fractional interval can still produce an integral viewport by
	// extending a full span between the first and last tile origins.
	for (const step of [interval, length - size]) {
		const before = Math.ceil(start / step) * step;
		const after = Math.ceil(end / step) * step;
		const total = length + before + after;
		if (
			Number.isInteger(total) &&
			Number.isInteger(before - start) &&
			Math.floor(total / size) ===
				count + Math.round((before + after) / interval)
		)
			return {offset: before - start, total};
	}

	if (canCrop && start <= gap && end <= gap)
		return {offset: -start, total: length};
	return null;
};

const resolveRepeat = (mode: string, length: number, dimension: number) =>
	mode === 'round'
		? 'repeat'
		: mode === 'space' && length < 2 * dimension
			? 'no-repeat'
			: mode;

// Space ignores background-position. A viewport expanded for another
// layer is usable only if both the interval and the phase still match.
// Otherwise place the visible tiles explicitly, including padding overhang.
const spacePositions = ({
	snapSpacing,
	start,
	length,
	size,
	extent,
	origin,
	span,
}: {
	snapSpacing: boolean;
	start: number;
	length: number;
	size: number;
	extent: number;
	origin: number;
	span: number;
}) => {
	if (size <= 0 || length < 2 * size) return null;
	const count = Math.floor(length / size);
	const pitch = (length - size) / (count - 1);
	// WebKit rounds the distance between consecutive tile origins.
	const step =
		snapSpacing && Number.isInteger(size) ? Math.round(pitch) : pitch;
	if (!Number.isFinite(step) || step <= 0) return null;
	const slots = Math.floor(span / size);
	if (
		slots >= 2 &&
		(span - size) / (slots - 1) === step &&
		Number.isInteger((start - origin) / step)
	)
		return null;
	if (step === size) return {first: start, step, count: 1, repeat: 'repeat'};
	const first = start - Math.ceil(start / step) * step;
	return {
		first,
		step,
		count: Math.ceil((extent - first) / step),
		repeat: 'no-repeat',
	};
};

// Firefox can expose every layer while returning an empty shorthand.
// Setting that empty value on the clone would erase all of its paint.
const backgroundProperties = (style: CSSStyleDeclaration) =>
	style.background
		? ['background']
		: [
				'background-color',
				'background-image',
				'background-position',
				'background-size',
				'background-repeat',
				'background-origin',
				'background-clip',
				'background-attachment',
			];

type RasterSizes = ReadonlyMap<number, {width: number; height: number}>;
// A nested SVG loses its CSS box in the blob fallback. Preserve paint
// order by placing the inset shadow between the root background and content.
const restoreInset = async (
	svg: SVGSVGElement,
	box: {width: number; height: number},
) => {
	const {width, height} = box;
	if (!fitsGradientSurface(width, height)) return null;
	const canvas = new OffscreenCanvas(Math.ceil(width), Math.ceil(height));
	try {
		const ctx = canvas.getContext('2d')!;
		ctx.scale(canvas.width / width, canvas.height / height);
		drawBorderRadius({
			element: svg,
			ctx,
			rect: new DOMRect(0, 0, width, height),
			computedStyle: svg.style,
			borderRadius: parseBorderRadius({
				borderRadius: svg.style.borderRadius,
				width,
				height,
			}),
			inset: true,
		});
		return await imageBlobDataUrl(await canvas.convertToBlob(), null);
	} finally {
		canvas.width = 0;
		canvas.height = 0;
	}
};

// Chromium samples a fractional space interval differently from individual
// no-repeat images. Paint at the authored size, then crop from the first
// tile origin to the last. This gives an integral repeating span without
// rounding each intermediate tile to a CSS pixel.
const spacedImage = ({
	svg,
	width,
	height,
	periodX,
	periodY,
	image,
	size,
	repeat,
	position,
}: {
	svg: SVGSVGElement;
	width: number;
	height: number;
	periodX: number;
	periodY: number;
	image: string;
	size: string;
	repeat: string;
	position: string;
}) => {
	const make = (w: number, h: number) => {
		const doc = svg.ownerDocument.createElementNS(
			'http://www.w3.org/2000/svg',
			'svg',
		);
		doc.setAttribute('width', String(w));
		doc.setAttribute('height', String(h));
		return doc;
	};

	const url = (doc: SVGSVGElement) =>
		'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serializeSvg(doc));
	const full = make(width, height);
	full.style.backgroundImage = image;
	full.style.backgroundSize = size;
	full.style.backgroundRepeat = repeat;
	full.style.backgroundPosition = position;
	const crop = make(periodX, periodY);
	const layerImage = svg.ownerDocument.createElementNS(
		'http://www.w3.org/2000/svg',
		'image',
	);
	layerImage.setAttribute('width', String(width));
	layerImage.setAttribute('height', String(height));
	layerImage.setAttribute('href', url(full));
	crop.append(layerImage);
	return 'url("' + url(crop) + '")';
};

const fractionalSpacing = (length: number, size: number) =>
	size > 0 &&
	length >= 2 * size &&
	!Number.isInteger((length - size) / (Math.floor(length / size) - 1));

const restoreSvgBox = (
	root: SVGSVGElement,
	svg: SVGSVGElement,
	box: {width: number; height: number},
	{
		imageElement,
		rasterSizes,
	}: {
		imageElement: HTMLImageElement | null;
		rasterSizes: RasterSizes | undefined;
	},
) => {
	const {style} = svg;
	let fractionalRound = false;
	const rect = new DOMRect(0, 0, box.width, box.height);
	const content = getContentBox(rect, style, 1);
	// A standalone SVG has no CSS padding box for sizing its background.
	const images = splitAtTopLevel(style.backgroundImage, ',');
	if (images.some((image) => image.includes('gradient('))) {
		const layer = (property: string) => {
			const values = splitAtTopLevel(property, ',');
			return (index: number) => values[index % values.length];
		};

		const size = layer(style.backgroundSize);
		const position = layer(style.backgroundPosition);
		const repeat = layer(style.backgroundRepeat);
		const origin = layer(style.backgroundOrigin);
		const tiles = images.map((image, index) => {
			const intrinsicSize = rasterSizes?.get(index) ?? null;
			if (!intrinsicSize && !image.includes('gradient(')) return null;
			const area = getBoxBasedOnBackgroundClip(rect, style, origin(index), 1);
			const tile = getBackgroundImageRect({
				positioningArea: area,
				backgroundSize: size(index),
				backgroundPosition: position(index),
				backgroundRepeat: repeat(index),
				intrinsicSize,
			});
			const [rx, ry = rx] = repeat(index).trim().split(/\s+/);
			return {area, tile, rx, ry};
		});
		let viewport = rect;
		const distributed = tiles.find(
			(t) => t?.rx === 'space' || t?.ry === 'space',
		);
		if (
			imageElement &&
			tiles.every((tile, index) => tile !== null || images[index] === 'none')
		) {
			if (distributed) {
				const {area, tile, rx, ry} = distributed;
				const canCrop =
					images.length === 1 && style.backgroundColor === 'rgba(0, 0, 0, 0)';
				const x =
					rx === 'space'
						? spacedAxis({
								start: area.x,
								length: area.width,
								size: tile.width,
								extent: rect.width,
								canCrop,
							})
						: null;
				const y =
					ry === 'space'
						? spacedAxis({
								start: area.y,
								length: area.height,
								size: tile.height,
								extent: rect.height,
								canCrop,
							})
						: null;
				viewport = new DOMRect(
					-(x?.offset ?? 0),
					-(y?.offset ?? 0),
					x?.total ?? rect.width,
					y?.total ?? rect.height,
				);
			} else if (
				style.backgroundRepeat.includes('round') &&
				style.borderStyle === 'solid' &&
				/^rgb\([0-9, ]+\)$/.test(style.borderColor) &&
				style.borderRadius === '0px'
			) {
				// Opaque borders clip the start of the background paint. Preserve
				// that origin for interpolation across fractional tile boundaries.
				viewport = getPaddingBox(rect, style, 1);
			}

			if (!fitsGradientSurface(viewport.width, viewport.height))
				viewport = rect;
		}

		const chromium = /Chrome\/|Chromium\//.test(
			svg.ownerDocument.defaultView?.navigator.userAgent ?? '',
		);
		const snapSpacing = isWebKit(
			svg.ownerDocument.defaultView?.navigator.userAgent ?? '',
		);
		const repaint = new Map<number, string>();
		const indices: number[] = [];
		let extraLayers = 0;
		let extraCharacters = 0;
		const sizes: string[] = [];
		const positions: string[] = [];
		const repeats: string[] = [];
		for (const [index, entry] of tiles.entries()) {
			if (!entry) {
				indices.push(index);
				sizes.push(size(index));
				positions.push(position(index));
				repeats.push(repeat(index));
				continue;
			}

			const {tile, area, rx, ry} = entry;
			if (
				(rx === 'round' && !Number.isInteger(tile.width)) ||
				(ry === 'round' && !Number.isInteger(tile.height))
			)
				fractionalRound = true;
			// Firefox sizes standalone SVG backgrounds against the raster at
			// CSS zoom. Keep single or full-area tiles relative to the viewport. Smaller repeated
			// tiles need their exact pitch to avoid rounding at each seam.
			const length = (value: number, basis: number) =>
				((rx === 'no-repeat' && ry === 'no-repeat') ||
					(tile.width === area.width && tile.height === area.height)) &&
				basis !== 0
					? (value / basis) * 100 + '%'
					: value + 'px';
			const x =
				rx === 'space'
					? spacePositions({
							snapSpacing,
							start: area.x,
							length: area.width,
							size: tile.width,
							extent: rect.width,
							origin: viewport.x,
							span: viewport.width,
						})
					: null;
			const y =
				ry === 'space'
					? spacePositions({
							snapSpacing,
							start: area.y,
							length: area.height,
							size: tile.height,
							extent: rect.height,
							origin: viewport.y,
							span: viewport.height,
						})
					: null;
			const fractionalX =
				rx === 'space' && fractionalSpacing(area.width, tile.width);
			const fractionalY =
				ry === 'space' && fractionalSpacing(area.height, tile.height);
			if (
				chromium &&
				(fractionalX || fractionalY) &&
				images[index].includes('gradient(') &&
				[area.width, area.height, tile.width, tile.height].every(
					Number.isInteger,
				) &&
				fitsGradientSurface(area.width, area.height)
			) {
				const across = Boolean(x || fractionalX);
				const down = Boolean(y || fractionalY);
				const width = across ? area.width : viewport.width;
				const height = down ? area.height : viewport.height;
				const periodX = across ? width - tile.width : width;
				const periodY = down ? height - tile.height : height;
				repaint.set(
					index,
					spacedImage({
						svg,
						width,
						height,
						periodX,
						periodY,
						image: images[index],
						size: tile.width + 'px ' + tile.height + 'px',
						repeat:
							resolveRepeat(rx, area.width, tile.width) +
							' ' +
							resolveRepeat(ry, area.height, tile.height),
						position:
							tile.x - viewport.x + 'px ' + (tile.y - viewport.y) + 'px',
					}),
				);
				indices.push(index);
				sizes.push(periodX + 'px ' + periodY + 'px');
				positions.push(
					(across ? area.x - viewport.x : 0) +
						'px ' +
						(down ? area.y - viewport.y : 0) +
						'px',
				);
				repeats.push(
					(across ? 'repeat' : 'no-repeat') +
						' ' +
						(down ? 'repeat' : 'no-repeat'),
				);
				continue;
			}

			// Bound the serialized image even with microscopic tiles or embedded data URLs.
			const copies = (x?.count ?? 1) * (y?.count ?? 1);
			const replay =
				copies >= 1 &&
				extraLayers + copies - 1 <= 1024 &&
				extraCharacters + (copies - 1) * images[index].length <=
					4 * 1024 * 1024;
			const columns = replay && x ? x.count : 1;
			const rows = replay && y ? y.count : 1;
			extraLayers += columns * rows - 1;
			extraCharacters += (columns * rows - 1) * images[index].length;
			const horizontal =
				replay && x ? x.repeat : resolveRepeat(rx, area.width, tile.width);
			const vertical =
				replay && y ? y.repeat : resolveRepeat(ry, area.height, tile.height);
			for (let row = 0; row < rows; row++) {
				for (let column = 0; column < columns; column++) {
					indices.push(index);
					sizes.push(
						length(tile.width, viewport.width) +
							' ' +
							length(tile.height, viewport.height),
					);
					const left = replay && x ? x.first + column * x.step : tile.x;
					const top = replay && y ? y.first + row * y.step : tile.y;
					positions.push(
						length(left - viewport.x, viewport.width - tile.width) +
							' ' +
							length(top - viewport.y, viewport.height - tile.height),
					);
					repeats.push(
						horizontal === vertical ? horizontal : horizontal + ' ' + vertical,
					);
				}
			}
		}

		if (extraLayers || repaint.size) {
			for (const property of [
				'background-image',
				'background-blend-mode',
				'background-clip',
				'background-origin',
				'background-attachment',
			]) {
				const value = style.getPropertyValue(property);
				if (!value) continue;
				const original = layer(value);
				root.style.setProperty(
					property,
					indices
						.map((i) =>
							property === 'background-image'
								? (repaint.get(i) ?? images[i])
								: original(i),
						)
						.join(', '),
					'important',
				);
			}
		}

		if (imageElement && viewport !== rect) {
			for (const key of ['width', 'height'] as const) {
				root.setAttribute(key, String(viewport[key]));
				root.style.setProperty(key, viewport[key] + 'px', 'important');
			}

			svgFilterMargins.set(imageElement, {
				left: -viewport.left,
				top: -viewport.top,
				right: viewport.right - rect.width,
				bottom: viewport.bottom - rect.height,
			});
			content.x -= viewport.x;
			content.y -= viewport.y;
		}

		root.style.setProperty(
			'background-repeat',
			repeats.join(', '),
			'important',
		);
		root.style.setProperty('background-size', sizes.join(', '), 'important');
		root.style.setProperty(
			'background-position',
			positions.join(', '),
			'important',
		);
	}

	style.setProperty('border', 'none', 'important');
	style.setProperty('padding', '0', 'important');
	for (const key of ['x', 'y', 'width', 'height'] as const) {
		const value = Math.max(0, content[key]);
		svg.setAttribute(key, String(value));
		style.setProperty(key, value + 'px', 'important');
	}

	return fractionalRound;
};

// A standalone SVG image has no padding or border. Inside the smallest
// clip all layers participate in blending with the nested SVG. Outside it,
// keep the same layer indices but omit images that end at the inner edge.
type BackgroundBand = {clip: string; image: HTMLImageElement};
export const svgBackgroundBands = new WeakMap<
	HTMLImageElement,
	BackgroundBand[]
>();
export const svgBoxFallbacks = new WeakMap<
	HTMLImageElement,
	{borderInImage: boolean}
>();

const loadBackgroundBands = async (
	root: SVGSVGElement,
	image: HTMLImageElement,
	inset: SVGImageElement | null,
) => {
	const clips = splitAtTopLevel(root.style.backgroundClip, ',');
	// A WebKit filter may include its border as an inside outline. Keep
	// that outline in an outer band even when every background stops earlier.
	const borderInImage = svgBoxFallbacks.get(image)?.borderInImage;
	if (
		clips.length < 2 &&
		!(inset && clips[0] === 'content-box') &&
		!borderInImage
	)
		return;
	const images = splitAtTopLevel(root.style.backgroundImage, ',');
	const boxes = images.map((_, i) => clips[i % clips.length]);
	const order = ['content-box', 'padding-box', 'border-box'].filter(
		(box) =>
			boxes.includes(box) ||
			(borderInImage && box === 'border-box') ||
			(box === 'padding-box' &&
				Boolean(inset) &&
				boxes.includes('content-box')),
	);
	if (!order.length) return;
	const bands: BackgroundBand[] = [{clip: order[0], image}];
	for (let i = 1; i < order.length; i++) {
		const outer = root.cloneNode(false) as SVGSVGElement;
		if (inset && order[i] === 'padding-box')
			outer.append(inset.cloneNode(true));
		const layers = images.map((value, index) =>
			order.indexOf(boxes[index]) >= i ? value : 'none',
		);
		outer.style.setProperty('background-image', layers.join(', '), 'important');
		if (order.indexOf(boxes[boxes.length - 1]) < i)
			outer.style.setProperty('background-color', 'transparent', 'important');
		const url = URL.createObjectURL(
			new Blob([serializeSvg(outer)], {type: 'image/svg+xml'}),
		);
		try {
			const background = new Image();
			background.src = url;
			await background.decode();
			bands.push({clip: order[i], image: background});
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	svgBackgroundBands.set(image, bands);
};

// The authored SVG keeps its computed size. The enclosing image must
// include its border and padding even for content-box sizing.
const svgBorderBox = (style: CSSStyleDeclaration) => {
	let width = parseFloat(style.width);
	let height = parseFloat(style.height);
	if (style.boxSizing !== 'border-box') {
		width +=
			parseFloat(style.borderLeftWidth) +
			parseFloat(style.paddingLeft) +
			parseFloat(style.paddingRight) +
			parseFloat(style.borderRightWidth);
		height +=
			parseFloat(style.borderTopWidth) +
			parseFloat(style.paddingTop) +
			parseFloat(style.paddingBottom) +
			parseFloat(style.borderBottomWidth);
	}

	return {width, height};
};

// CSS can filter the background, SVG content and outer decorations in a
// single paint. Separate canvas draws can clip the outline or filter twice.
export const inlineGradientFilter = (
	element: Element,
	style: CSSStyleDeclaration,
) => {
	if (
		!(element instanceof SVGSVGElement) ||
		style.filter === 'none' ||
		style.filter === 'opacity(1)' ||
		// Keep simple opacity groups on the existing canvas path.
		('filter' in OffscreenCanvasRenderingContext2D.prototype &&
			/^opacity\([^)]+\)$/.test(style.filter) &&
			style.outlineStyle === 'none' &&
			style.borderRadius === '0px') ||
		!style.backgroundImage.includes('gradient(') ||
		!hasLocalLayers(style.backgroundImage) ||
		style.backgroundClip.includes('text') ||
		style.backgroundAttachment
			.split(',')
			.some((value) => value.trim() !== 'scroll') ||
		style.borderImageSource !== 'none' ||
		style.outlineStyle === 'auto' ||
		(style.boxShadow !== 'none' &&
			(style.borderRadius !== '0px' ||
				style.filter.includes('blur(') ||
				style.filter.includes('drop-shadow(') ||
				parseBoxShadow(style.boxShadow).some(
					(shadow) => shadow.inset || shadow.blurRadius !== 0,
				))) ||
		!/^((drop-shadow|blur|brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia)\((?:[^()]|\([^()]*\))+\)\s*)+$/.test(
			style.filter,
		)
	)
		return null;
	const margin = filterMargin(style.filter, style);
	if (margin) {
		const {width, height} = svgBorderBox(style);
		if (
			!style.width.endsWith('px') ||
			!style.height.endsWith('px') ||
			!fitsGradientSurface(
				width + margin.left + margin.right,
				height + margin.top + margin.bottom,
			)
		)
			return null;
	}

	return style.filter;
};

// Firefox also paints foreignObject inside <use>. Baking the source
// background into the template loses each instance's inherited paint.
export const needsInlineBackground = (svg: SVGSVGElement) =>
	Boolean(
		/Firefox\//.test(
			svg.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		svg.querySelector('use') &&
		svg.querySelector('foreignObject'),
	) ||
	Array.from(svg.querySelectorAll('*')).some(
		(child) => getComputedStyle(child).mixBlendMode !== 'normal',
	);

export const turnSvgWithBackgroundIntoDrawable = (
	svg: SVGSVGElement,
	fontSources: Parameters<typeof getEmbeddedFontStyleForSvg>[1],
	visibility: VisibilitySnapshot | null,
	embeddedBackground: {image: string; rasterSizes: RasterSizes} | null,
) => {
	const rootStyle = getComputedStyle(svg);
	const {width, height, opacity} = rootStyle;
	const {fill, color} = svgStylesBeforeFilter.get(svg) ?? rootStyle;
	const originalWidth = svg.getAttribute('width');
	const originalHeight = svg.getAttribute('height');
	const resolvedWidth = width.endsWith('px') && parseFloat(width);
	const resolvedHeight = height.endsWith('px') && parseFloat(height);
	const [authoredWidth, authoredHeight] = [
		svg.width.baseVal,
		svg.height.baseVal,
	].map((length) =>
		[
			SVGLength.SVG_LENGTHTYPE_NUMBER,
			SVGLength.SVG_LENGTHTYPE_PX,
			SVGLength.SVG_LENGTHTYPE_CM,
			SVGLength.SVG_LENGTHTYPE_MM,
			SVGLength.SVG_LENGTHTYPE_IN,
			SVGLength.SVG_LENGTHTYPE_PT,
			SVGLength.SVG_LENGTHTYPE_PC,
		].some((unit) => unit === length.unitType)
			? length.value
			: null,
	);
	const resizedWithoutViewBox =
		!svg.hasAttribute('viewBox') &&
		originalWidth !== null &&
		originalHeight !== null &&
		authoredWidth !== null &&
		authoredHeight !== null &&
		authoredWidth >= 0 &&
		authoredHeight >= 0 &&
		Number.isFinite(authoredWidth) &&
		Number.isFinite(authoredHeight) &&
		resolvedWidth &&
		resolvedHeight &&
		(resolvedWidth !== authoredWidth || resolvedHeight !== authoredHeight);
	const needsExplicitDimensions =
		resizedWithoutViewBox ||
		svg.preserveAspectRatio.baseVal.align ===
			SVGPreserveAspectRatio.SVG_PRESERVEASPECTRATIO_NONE;

	// HTML percentages in a foreignObject can resolve against its owning page.
	// Capture used sizes before changing the SVG viewport for its image document.
	const foreignObjectSizes = resizedWithoutViewBox
		? Array.from(
				svg.querySelectorAll<HTMLElement>('foreignObject > *'),
				(child) => {
					if (child.namespaceURI !== 'http://www.w3.org/1999/xhtml')
						return null;
					const computed = getComputedStyle(child);
					// Used pixel heights can come from auto. Freezing them makes
					// percentage-height descendants resolve against a definite box.
					const sizes = child.computedStyleMap?.();
					const capture = (axis: 'width' | 'height') => {
						const value = sizes?.get(axis)?.toString() ?? child.style[axis];
						return value && value !== 'auto' ? computed[axis] : '';
					};

					return {width: capture('width'), height: capture('height')};
				},
			)
		: null;

	const textElements = getSvgTextElements(svg);
	const referencedTemplates =
		textElements.length || visibility?.has(svg)
			? getReferencedTemplates(svg)
			: new Set<Element>();
	// Templates can inherit fonts and custom properties from each <use>.
	const getTemplateRoot = (element: Element) => {
		let ancestor: Element | null = element;
		while (ancestor && ancestor !== svg) {
			if (referencedTemplates.has(ancestor)) return ancestor;
			ancestor = ancestor.parentElement;
		}

		return null;
	};

	const isReferenced = (element: Element) => getTemplateRoot(element) !== null;

	const textStyles = textElements.map((element) => {
		if (element.closest('defs, symbol') || isReferenced(element)) return null;
		return (
			svgStylesBeforeFilter.get(svg)?.fonts.get(element) ??
			readTextFont(element)
		);
	});

	const saved = svgStylesBeforeFilter.get(svg);
	const embeddedFontStyle =
		saved && fontSources === null
			? saved.embeddedFontStyle
			: getEmbeddedFontStyleForSvg(svg, fontSources, null);
	// Non-CSS style elements do not parse carried font rules. Clone sheets are detached.
	const styles = Array.from(svg.querySelectorAll('style'));
	let fontStyleIndex = styles
		.map((style) => Boolean(style.sheet))
		.lastIndexOf(true);

	// Preserve visibility changes where external rules disappear from the image.
	const visibilityOverrides = new Map<number, string>();
	const visibilityVariables = new Set<string>();
	const templateAliases = new Map<number, {name: string; value: string}>();
	// A visibility declaration carried by the template can depend on custom
	// properties inherited from each <use>. Keep those declarations intact,
	// but capture visibility changes from the surrounding document.
	const registrations = new Map<string, string>();
	const carried: VisibilityRule[] = [];
	const external: VisibilityRule[] = [];
	const aliases: VisibilityRule[] = [];

	// External rules disappear when the SVG is serialized. An explicit
	// declaration can match <defs> yet differ from the inheriting <use>.
	// When a sheet cannot be read, probe inheritance through the parent.
	// A declaration on the template itself could override a layered author rule.
	let unknown = false;
	const root = svg.getRootNode();
	if (
		visibility?.has(svg) &&
		referencedTemplates.size &&
		(root instanceof Document || root instanceof ShadowRoot)
	) {
		for (const sheet of [...root.styleSheets, ...root.adoptedStyleSheets]) {
			collectVisibilitySelectors(
				sheet,
				svg,
				{
					visibility:
						sheet.ownerNode && svg.contains(sheet.ownerNode)
							? carried
							: external,
					aliases,
					registrations,
					external,
				},
				() => {
					unknown = true;
				},
			);
		}
	}

	if (visibility?.has(svg)) {
		const scopedRules = [...external, ...carried].filter((rule) => {
			const Scope = svg.ownerDocument.defaultView!.CSSScopeRule;
			if (!Scope) return false;
			for (let parent = rule.parentRule; parent; parent = parent.parentRule)
				if (parent instanceof Scope) return true;
			return false;
		});
		const carriedVariables = carried.filter(({style}) =>
			style.visibility.includes('var('),
		);
		const variableRules = [...external, ...carriedVariables].filter(({style}) =>
			style.visibility.includes('var('),
		);
		[svg, ...svg.querySelectorAll('*')].forEach((element, i) => {
			const keyword = visibility.get(element);
			if (keyword === undefined) return;
			const template = referencedTemplates.size > 0 && isReferenced(element);
			// A matching embedded rule can lose the cascade to a rule that
			// disappears on serialization. In that case use the captured result.
			const externalMatch =
				template && matchesVisibility(external, element, false, isReferenced);
			if (template && !externalMatch) {
				if (element instanceof SVGElement || element instanceof HTMLElement) {
					for (const name of variableInputs(element.style.visibility))
						visibilityVariables.add(name);
				}

				for (const rule of carriedVariables) {
					if (matchesVisibility([rule], element, false, isReferenced)) {
						for (const name of variableInputs(rule.style.visibility))
							visibilityVariables.add(name);
					}
				}
			}

			if (
				template &&
				!externalMatch &&
				(element.hasAttribute('visibility') ||
					((element instanceof SVGElement || element instanceof HTMLElement) &&
						(element.style.visibility !== '' || element.style.all !== '')) ||
					matchesVisibility(carried, element, true, isReferenced))
			)
				return;
			if (
				externalMatch &&
				(root instanceof Document || root instanceof ShadowRoot)
			) {
				for (const rule of variableRules) {
					if (!matchesVisibility([rule], element, false, isReferenced))
						continue;
					const expression = rule.style.visibility;
					const variable = expression.startsWith('var(')
						? variableInputs(expression)[0]
						: null;
					if (
						variable &&
						tracksVisibility({
							element,
							root,
							source: element,
							property: variable,
							expression,
						})
					) {
						// Keep a variable expression only if the instance can supply it.
						// A local declaration inside the template survives as its computed value.
						const parent = getTemplateRoot(element)?.parentElement;
						if (
							parent &&
							!tracksVisibility({
								element,
								root,
								source: parent,
								property: variable,
								expression: null,
							})
						) {
							// A template-local alias can still depend on the instance.
							const alias = rule.style.getPropertyValue(variable).trim();
							const [dependency] = variableInputs(alias);
							if (
								dependency &&
								tracksVisibility({
									element,
									root,
									source: parent,
									property: dependency,
									expression: null,
								})
							) {
								for (const name of variableInputs(alias))
									visibilityVariables.add(name);
								templateAliases.set(i, {name: variable, value: alias});
								visibilityOverrides.set(i, expression);
							} else {
								visibilityOverrides.set(i, keyword);
							}

							return;
						}

						for (const name of variableInputs(expression))
							visibilityVariables.add(name);
						visibilityOverrides.set(i, expression);
						return;
					}
				}
			}

			const inherited =
				element === svg ? 'visible' : visibility.get(element.parentElement!);
			if (
				template &&
				keyword === inherited &&
				((template && unknown) || externalMatch) &&
				(root instanceof Document || root instanceof ShadowRoot) &&
				element.parentElement &&
				tracksVisibility({
					element,
					root,
					source: element.parentElement,
					property: 'visibility',
					expression: null,
				}) !== false
			) {
				visibilityOverrides.set(i, 'inherit');
				return;
			}

			// A scope above the definition may hide its source without reaching
			// the instance. Keep the instance's inherited visibility in that case.
			if (
				template &&
				!externalMatch &&
				keyword !== inherited &&
				matchesVisibility(scopedRules, element, false, () => true)
			)
				return;
			if (keyword !== inherited || externalMatch || (template && unknown))
				visibilityOverrides.set(i, keyword);
		});
	}

	const carryLiveRules =
		referencedTemplates.size > 0 &&
		styles.length > 0 &&
		Boolean(visibility?.has(svg));
	// The composer already painted the resolved gradient. Strip it only on the clone.
	const paintedBackground = visibility?.paintedSvgBackgrounds.has(svg);
	const inlineFilter = inlineGradientFilter(svg, rootStyle);
	const canvasOutline =
		!inlineFilter &&
		rootStyle.outlineStyle !== 'none' &&
		rootStyle.backgroundImage.includes('gradient(');
	const inlineBackground =
		!paintedBackground &&
		!visibilityOverrides.has(0) &&
		rootStyle.backgroundImage.includes('gradient(') &&
		(inlineFilter !== null || needsInlineBackground(svg));
	// Computed style is live. Snapshot before temporary text layout styles
	// can activate attribute selectors on the source SVG.
	// The synthetic root and its foreignObject reset inherited SVG paint.
	// Resolve it on the authored root, leaving child overrides intact.
	const shadows = inlineFilter ? parseBoxShadow(rootStyle.boxShadow) : [];
	const margin = inlineBackground
		? filterMargin(inlineFilter, rootStyle)
		: null;
	const box = inlineBackground ? svgBorderBox(rootStyle) : null;

	const canvasFilter =
		inlineBackground &&
		!inlineFilter &&
		rootStyle.filter !== 'none' &&
		'filter' in OffscreenCanvasRenderingContext2D.prototype;
	// Outer shadows are painted outside the viewport. Inset shadows must
	// blend above the background and below the SVG contents.
	const insetShadows =
		inlineBackground && rootStyle.boxShadow.includes('inset')
			? splitAtTopLevel(rootStyle.boxShadow, ',')
					.filter((shadow) => /\binset\b/.test(shadow))
					.join(',')
			: 'none';
	const resolvedPaint = inlineBackground
		? [
				...backgroundProperties(rootStyle),
				'background-blend-mode',
				'image-rendering',
				'text-shadow',
				'box-sizing',
				'padding',
				'border-width',
				'border-style',
				'border-color',
				'border-radius',
				...(inlineFilter
					? [
							'outline-style',
							'outline-width',
							'outline-color',
							'outline-offset',
						]
					: []),
				'font-family',
				'font-size',
				'font-weight',
				'font-style',
				'font-stretch',
				'font-variant',
				'font-size-adjust',
				'font-feature-settings',
				'font-variation-settings',
				'line-height',
				'letter-spacing',
				'word-spacing',
				'font-kerning',
				'text-align',
				'text-anchor',
				'dominant-baseline',
				'text-rendering',
				'text-transform',
				'white-space',
				'writing-mode',
				'text-orientation',
				'stroke',
				'stroke-width',
				'stroke-opacity',
				'stroke-dasharray',
				'stroke-dashoffset',
				'stroke-linecap',
				'stroke-linejoin',
				'stroke-miterlimit',
				'marker-start',
				'marker-mid',
				'marker-end',
				'paint-order',
				'fill-opacity',
				'fill-rule',
				'clip-rule',
				'shape-rendering',
				'color-interpolation',
				'color-interpolation-filters',
			].map((name) => [name, rootStyle.getPropertyValue(name)] as const)
		: [];
	const authoredElements =
		inlineBackground ||
		saved ||
		paintedBackground ||
		textElements.length > 0 ||
		visibilityOverrides.size > 0 ||
		visibilityVariables.size > 0 ||
		carryLiveRules ||
		needsExplicitDimensions
			? [svg, ...svg.querySelectorAll('*')]
			: null;
	// Snapshot before adding any [style] attribute to the mounted SVG.
	const useVariables: {index: number; name: string; value: string}[] = [];
	if (
		visibilityVariables.size &&
		(root instanceof Document || root instanceof ShadowRoot)
	) {
		const uses = (authoredElements ?? [])
			.map((source, index) => ({source, index}))
			.filter(({source}) => source.localName === 'use');
		// Iterating the set also visits newly discovered alias dependencies.
		for (const name of visibilityVariables) {
			for (const {source, index} of uses) {
				let value = visibility?.useVariables.get(source)?.get(name) ?? '';
				const template = getTemplateRoot(source);
				if (template) {
					if (inheritsVariable({source, template}, root, name, name) !== false)
						continue;
					for (const rule of aliases) {
						const alias = rule.style.getPropertyValue(name).trim();
						if (!alias) continue;
						const inputs = variableInputs(alias);
						if (
							!inputs.length ||
							!matchesRule(source, rule, isReferenced, false)
						)
							continue;
						if (
							!inputs.some((input) =>
								inheritsVariable({source, template}, root, name, input),
							)
						)
							continue;
						value = alias;
						for (const input of inputs) visibilityVariables.add(input);
						break;
					}
				}

				// A reset must still win over a carried rule. An empty custom
				// property declaration would suppress var() fallback instead.
				useVariables.push({index, name, value: value || 'initial'});
			}
		}
	}

	const elementStylesBeforeSerialization =
		authoredElements?.map((element) => {
			if (element === svg && svgStylesBeforeFilter.has(svg))
				return svgStylesBeforeFilter.get(svg)?.attribute ?? null;
			return element.getAttribute('style');
		}) ?? null;
	// Repairing corner shorthands changes the serialized style attribute.
	// A selector can depend on its original spelling even in an SVG without text.
	const cornerStylesBeforeSerialization =
		!authoredElements &&
		fontStyleIndex >= 0 &&
		(svg.getAttribute('style')?.includes('corner') ||
			svg.querySelector('[style*="corner"]'))
			? [svg, ...svg.querySelectorAll('*')].map((element) =>
					element.getAttribute('style'),
				)
			: null;
	const authoredMedia =
		authoredElements?.map((element) => element.getAttribute('media')) ?? null;
	const authoredEmpty =
		authoredElements?.map((element) => element.matches(':empty')) ?? null;
	// The retry can expand the image to distribute space tiles or shrink
	// it to the padding box for round tiles under an opaque border.
	const changesViewport = Boolean(
		margin || (box && /\b(?:space|round)\b/.test(rootStyle.backgroundRepeat)),
	);
	const viewportGeometry =
		changesViewport && authoredElements
			? readViewportGeometry(authoredElements, styles, isReferenced)
			: [];
	const authoredWidths = needsExplicitDimensions
		? authoredElements!.map((element) => element.getAttribute('width'))
		: null;
	const authoredHeights = needsExplicitDimensions
		? authoredElements!.map((element) => element.getAttribute('height'))
		: null;

	// Only direct children can inherit the root opacity. Preserve their computed
	// values before neutralizing the root; descendants then inherit as authored.
	const childOpacities =
		opacity === '1'
			? []
			: Array.from(svg.children, (child) => ({
					child: child as SVGElement,
					opacity: getComputedStyle(child).opacity,
					style: child.getAttribute('style'),
				})).filter((child) => child.opacity !== '1');
	for (const child of childOpacities) {
		child.child.style.setProperty('opacity', child.opacity, 'important');
	}

	// Restoring the attribute makes the browser parse it again.
	const originalStyle = getRepairedStyle(svg) ?? svg.getAttribute('style');

	// Without a viewBox, layout sizes the viewport without scaling SVG user
	// coordinates. Give the detached image the same viewport to preserve them.
	if (needsExplicitDimensions) {
		svg.setAttribute('width', width);
		svg.setAttribute('height', height);
	}

	// Position, transforms, and opacity are applied by the canvas renderer. Remove them
	// from the serialized SVG so they are not applied again inside its viewport.
	svg.style.position = 'static';
	svg.style.inset = 'auto';
	svg.style.setProperty('transform', 'none', 'important');
	svg.style.setProperty('opacity', '1', 'important');
	svg.style.setProperty('translate', 'none', 'important');
	svg.style.setProperty('scale', 'none', 'important');
	svg.style.setProperty('rotate', 'none', 'important');
	svg.style.transformOrigin = '';
	// Margins were already included in the positioning calculation,
	// so we need to remove them to avoid double counting.
	svg.style.marginLeft = '0';
	svg.style.marginRight = '0';
	svg.style.marginTop = '0';
	svg.style.marginBottom = '0';
	svg.style.fill = fill;
	svg.style.color = color;
	// The image document only sees the style attributes, not the parsed styles.
	const repairedStyles = [svg, ...svg.querySelectorAll('[style]')].map(
		getRepairedStyle,
	);
	const hasRepairedStyles = repairedStyles.some((style) => style !== null);
	// CSSStyleSheet.disabled is runtime state and is not serialized as markup.
	// Neutralize rules only in a clone, preserving nodes for structural selectors.
	const hasDisabledStyles = styles.some((style) => style.sheet?.disabled);
	// External stylesheet rules disappear when the SVG becomes an image.
	// Preserve resolved font selection without mutating mounted text elements.
	// insertRule() and deleteRule() change CSSOM without updating textContent.
	// A variable copied to <use> must retain its inheritance and initial
	// value in the standalone image, even when registered outside the SVG.
	const properties = Array.from(visibilityVariables, (name) =>
		registrations.get(name),
	).filter(Boolean);
	const svgForSerialization =
		!saved &&
		!canvasOutline &&
		!inlineBackground &&
		!paintedBackground &&
		properties.length === 0 &&
		textStyles.length === 0 &&
		embeddedFontStyle === null &&
		!hasDisabledStyles &&
		!needsExplicitDimensions &&
		!carryLiveRules &&
		!hasRepairedStyles &&
		visibilityOverrides.size === 0 &&
		useVariables.length === 0
			? svg
			: (svg.cloneNode(true) as SVGSVGElement);
	if (hasRepairedStyles) {
		[
			svgForSerialization,
			...svgForSerialization.querySelectorAll('[style]'),
		].forEach((element, index) => {
			const style = repairedStyles[index];
			if (style !== null) element.setAttribute('style', style);
		});
	}

	if (foreignObjectSizes) {
		const children =
			svgForSerialization.querySelectorAll<HTMLElement>('foreignObject > *');
		foreignObjectSizes.forEach((size, index) => {
			if (size === null) return;
			let declarations = children[index].getAttribute('style') ?? '';
			for (const property of ['width', 'height'] as const) {
				if (size[property].endsWith('px')) {
					declarations += `;${property}:${size[property]} !important;`;
				}
			}

			children[index].setAttribute('style', declarations);
		});
	}

	if (hasDisabledStyles) {
		const clonedStyles = svgForSerialization.querySelectorAll('style');
		for (let i = 0; i < styles.length; i++) {
			if (styles[i].sheet?.disabled) {
				const text = styles[i].textContent;
				// Preserve :empty as well as the element's structural position.
				clonedStyles[i].textContent = text?.trim()
					? '/* Disabled stylesheet. */'
					: text;
			}
		}
	}

	getSvgTextElements(svgForSerialization).forEach((element, index) => {
		const fontStyle = textStyles[index];
		if (fontStyle === null) return;
		textFontProperties.forEach((property, propertyIndex) => {
			element.style.setProperty(
				property,
				fontStyle[propertyIndex],
				'important',
			);
		});
	});
	if (embeddedFontStyle && styles[fontStyleIndex]?.matches(':empty')) {
		// Keep an authored empty sheet empty when an earlier active carrier can
		// retain font order. A later CSSOM rule remains an ordering boundary.
		for (let index = styles.length - 1; index >= 0; index--) {
			const style = styles[index];
			const {sheet} = style;
			if (!sheet) continue;
			let ruleCount: number;
			try {
				ruleCount = sheet.cssRules.length;
			} catch {
				break;
			}

			const media = sheet.media.mediaText;
			if (
				!sheet.disabled &&
				(!media || media.toLowerCase() === 'all') &&
				!style.matches(':empty')
			) {
				fontStyleIndex = index;
				break;
			}

			if (ruleCount !== 0) break;
		}
	}

	// A titled sheet can be inactive without sheet.disabled being set. Put
	// registered faces after local faces in every candidate when sets are used.
	// Empty and disabled sheets can still be selected by the image document;
	// their paint is normalized separately from font availability.
	const usesStylesheetSets = Boolean(
		styles[fontStyleIndex]?.getAttribute('title')?.trim(),
	);
	const fontCarriers =
		embeddedFontStyle && usesStylesheetSets
			? Array.from(styles, (style, index) =>
					style.sheet ? index : null,
				).filter((index) => index !== null)
			: [fontStyleIndex];

	if (embeddedFontStyle || carryLiveRules) {
		const clonedStyles = svgForSerialization.querySelectorAll('style');
		for (const index of carryLiveRules ? styles.keys() : fontCarriers) {
			const carrier = styles[index];
			if (carrier?.sheet && !carrier.sheet.disabled) {
				// An image has its own viewport. Retain the stylesheet state that
				// applied in the composition, including sheets inactive at capture.
				const media = carrier.sheet.media.mediaText;
				if (carryLiveRules && media) {
					clonedStyles[index].setAttribute(
						'media',
						svg.ownerDocument.defaultView!.matchMedia(media).matches
							? 'all'
							: 'not all',
					);
				}

				clonedStyles[index].textContent =
					Array.from(carrier.sheet.cssRules, (rule) => {
						if (
							rule instanceof CSSStyleRule &&
							rule.cssText.includes('corner')
						) {
							const repaired = repairDeclarations(
								rule.style.cssText,
								rule.style,
								svg.ownerDocument,
							);
							if (repaired)
								return rule.cssText.replace(rule.style.cssText, () => repaired);
						}

						return rule.cssText;
					}).join('') || '/* Empty stylesheet rules. */';
			}
		}
	}

	// The canvas paints the outline, including its inset portion.
	if (canvasOutline) {
		svgForSerialization.style.setProperty('outline', 'none', 'important');
	}

	// Chrome paints a standalone SVG image's document background even when
	// the outer SVG is hidden. Only the clone should lose this box paint.
	if (visibilityOverrides.has(0) || paintedBackground) {
		// Only direct children inherit from the root. Preserve their computed
		// backgrounds so descendants can still inherit through a foreignObject.
		Array.from(svg.children).forEach((child, i) => {
			const target = svgForSerialization.children[i];
			if (!(target instanceof SVGElement || target instanceof HTMLElement))
				return;
			const background = visibility?.backgrounds.get(child);
			if (background)
				target.style.setProperty('background', background, 'important');
		});
		svgForSerialization.style.setProperty('background', 'none', 'important');
	}

	// A single linear gradient may skip the layer pass. In that case the
	// canvas still filters the entire blended SVG, including its background.
	if (saved || canvasFilter)
		svgForSerialization.style.setProperty('filter', 'none', 'important');
	if (
		visibilityOverrides.size ||
		visibilityVariables.size ||
		viewportGeometry.length
	) {
		const targets = [
			svgForSerialization,
			...svgForSerialization.querySelectorAll('*'),
		];
		for (const {index, property, value} of viewportGeometry) {
			const target = targets[index];
			if (target instanceof SVGElement || target instanceof HTMLElement)
				target.style.setProperty(property, value, 'important');
		}

		for (const {index, name, value} of useVariables) {
			const target = targets[index];
			if (target instanceof SVGElement)
				target.style.setProperty(name, value, 'important');
		}

		for (const [index, {name, value}] of templateAliases) {
			const target = targets[index];
			if (target instanceof SVGElement || target instanceof HTMLElement)
				target.style.setProperty(name, value, 'important');
		}

		for (const [i, keyword] of visibilityOverrides) {
			const target = targets[i];
			if (target instanceof SVGElement || target instanceof HTMLElement)
				target.style.setProperty('visibility', keyword, 'important');
		}
	}

	// Chromium culls foreignObject contents under a hidden image root.
	// Keep visibility on the authored SVG so the source and each <use>
	// inherit independently, and give the image its own visible viewport.
	// Firefox also needs an outer root for selectors that depend on the
	// authored SVG being a descendant of the document element.
	const agent = svg.ownerDocument.defaultView?.navigator.userAgent ?? '';

	const outerWidth = box
		? box.width + (margin ? margin.left + margin.right : 0) + 'px'
		: width;
	const outerHeight = box
		? box.height + (margin ? margin.top + margin.bottom : 0) + 'px'
		: height;
	let imageRoot = svgForSerialization;
	if (
		inlineBackground ||
		(visibilityOverrides.has(0) &&
			svg.querySelector('foreignObject') &&
			(/Chrome\/|Chromium\//.test(agent) ||
				(/Firefox\//.test(agent) &&
					styles.some((style) => /:root\b/i.test(style.textContent ?? '')))))
	) {
		imageRoot = svg.ownerDocument.createElementNS(
			'http://www.w3.org/2000/svg',
			'svg',
		);
		imageRoot.setAttribute('width', outerWidth);
		imageRoot.setAttribute('height', outerHeight);
		// Carried svg selectors must not paint or transform the viewport.
		imageRoot.style.setProperty('all', 'initial', 'important');
		// rem lengths resolve against the new image root, even when the
		// authored SVG or its descendants have a different font size.
		imageRoot.style.setProperty(
			'font-size',
			getComputedStyle(svg.ownerDocument.documentElement).fontSize,
			'important',
		);
		imageRoot.style.setProperty('width', outerWidth, 'important');
		imageRoot.style.setProperty('height', outerHeight, 'important');
		// Percentages were already resolved against the composition.
		svgForSerialization.setAttribute('width', width);
		svgForSerialization.setAttribute('height', height);
		svgForSerialization.style.setProperty('width', width, 'important');
		svgForSerialization.style.setProperty('height', height, 'important');
		// x/y only take effect once the original outer SVG becomes nested.
		for (const axis of ['x', 'y']) {
			svgForSerialization.style.setProperty(axis, '0px', 'important');
			if (svgForSerialization.hasAttribute(axis))
				svgForSerialization.setAttribute(axis, '0');
		}

		if (inlineBackground) {
			// Width and height already reflect constraints in the original layout.
			// Resolving percentages again against the smaller wrapper can shrink
			// the SVG a second time, including when a logical size was specified.
			for (const axis of ['width', 'height', 'inline-size', 'block-size']) {
				svgForSerialization.style.setProperty(
					'max-' + axis,
					'none',
					'important',
				);
				svgForSerialization.style.setProperty(
					'min-' + axis,
					'0px',
					'important',
				);
			}

			// A standalone SVG's document background sits outside the child blend
			// group in Chromium. Preserve the inline SVG formatting context instead.
			const viewport = svg.ownerDocument.createElementNS(
				'http://www.w3.org/2000/svg',
				'foreignObject',
			);
			viewport.setAttribute('width', outerWidth);
			viewport.setAttribute('height', outerHeight);
			// Rules inside the SVG can also target the synthetic viewport.
			viewport.style.setProperty('all', 'initial', 'important');
			viewport.style.setProperty('display', 'block', 'important');
			viewport.style.setProperty('width', outerWidth, 'important');
			viewport.style.setProperty('height', outerHeight, 'important');
			svgForSerialization.style.display = 'block';
			if (!inlineFilter) {
				svgForSerialization.style.setProperty(
					'box-shadow',
					insetShadows,
					'important',
				);
			}

			for (const [property, value] of resolvedPaint) {
				svgForSerialization.style.setProperty(property, value, 'important');
			}

			if (embeddedBackground !== null)
				svgForSerialization.style.setProperty(
					'background-image',
					embeddedBackground.image,
					'important',
				);
			if (inlineFilter)
				svgForSerialization.style.setProperty(
					'filter',
					inlineFilter,
					'important',
				);
			if (margin)
				svgForSerialization.style.setProperty(
					'margin',
					[margin.top, margin.right, margin.bottom, margin.left]
						.map((value) => value + 'px')
						.join(' '),
					'important',
				);
			viewport.appendChild(
				inlineFilter && margin && box && shadows.length
					? wrapShadowedSvg({
							svg: svgForSerialization,
							filter: inlineFilter,
							margin,
							box,
							shadows,
						})
					: svgForSerialization,
			);
			imageRoot.appendChild(viewport);
		} else imageRoot.appendChild(svgForSerialization);
	}

	const authoredStyles =
		elementStylesBeforeSerialization ??
		(hasRepairedStyles ? cornerStylesBeforeSerialization : null);
	if (authoredStyles || authoredMedia || authoredEmpty)
		preserveSvgAttributeSelectors({
			svg: svgForSerialization,
			authoredGeometry:
				imageRoot === svgForSerialization
					? null
					: {
							width: originalWidth,
							height: originalHeight,
							x: svg.getAttribute('x'),
							y: svg.getAttribute('y'),
						},
			authoredStyles,
			authoredMedia,
			authoredEmpty,
			authoredWidths,
			authoredHeights,
			preserveMediaQueries:
				Boolean(resizedWithoutViewBox) || changesViewport || carryLiveRules,
		});
	if (properties.length) {
		// Reuse a live sheet so structural selectors such as use:last-child
		// still match, without populating a previously empty style element.
		const index = styles.findLastIndex(
			(style) =>
				style.sheet &&
				!style.sheet.disabled &&
				(!style.sheet.media.mediaText ||
					svg.ownerDocument.defaultView!.matchMedia(style.sheet.media.mediaText)
						.matches) &&
				!style.matches(':empty'),
		);
		const carrier = svgForSerialization.querySelectorAll('style')[index];
		if (carrier) {
			carrier.append('\n' + properties.join('\n'));
		} else {
			const style = svg.ownerDocument.createElementNS(
				'http://www.w3.org/2000/svg',
				'style',
			);
			style.textContent = properties.join('\n');
			imageRoot.appendChild(style);
		}
	}

	const serializedSvg = serializeSvg(imageRoot);

	for (const child of childOpacities) {
		if (child.style === null) {
			child.child.removeAttribute('style');
		} else {
			child.child.setAttribute('style', child.style);
		}
	}

	if (originalStyle === null) {
		svg.removeAttribute('style');
	} else {
		svg.setAttribute('style', originalStyle);
	}

	if (needsExplicitDimensions) {
		if (originalWidth === null) {
			svg.removeAttribute('width');
		} else {
			svg.setAttribute('width', originalWidth);
		}

		if (originalHeight === null) {
			svg.removeAttribute('height');
		} else {
			svg.setAttribute('height', originalHeight);
		}
	}

	const carrierMedia = embeddedFontStyle
		? fontCarriers.map((index) => {
				const media = styles[index]?.getAttribute('media');
				return (
					!media || svg.ownerDocument.defaultView!.matchMedia(media).matches
				);
			})
		: null;
	const fontStyleKey = embeddedFontStyle
		? JSON.stringify([
				embeddedFontStyle.cacheKey,
				fontStyleIndex,
				fontCarriers,
				carrierMedia,
			])
		: null;
	// At CSS zoom, WebKit drops the inset paint inside a foreignObject.
	const standaloneInset =
		inlineBackground &&
		!inlineFilter &&
		insetShadows !== 'none' &&
		isWebKit(agent) &&
		(svg.currentCSSZoom ?? 1) !== 1 &&
		!svg.querySelector('foreignObject') &&
		box !== null &&
		fitsGradientSurface(box.width, box.height);
	const cached = drawableBySvg.get(svg);
	if (
		cached?.serializedSvg === serializedSvg &&
		cached.standaloneInset === standaloneInset &&
		cached.fontStyleKey === fontStyleKey
	) {
		return cached.drawable;
	}

	const drawable = (async () => {
		let markup = serializedSvg;
		if (embeddedFontStyle) {
			const css = await embeddedFontStyle.css;
			if (usesStylesheetSets && fontCarriers.length) {
				for (const index of fontCarriers)
					insertFontStyleInSvg(svgForSerialization, css, index);
			} else {
				insertFontStyleInSvg(
					svgForSerialization,
					css,
					usesStylesheetSets ? -1 : fontStyleIndex,
				);
			}

			markup = serializeSvg(imageRoot);
		}

		return new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new Image();
			if (margin) svgFilterMargins.set(image, margin);
			const blob = new Blob([markup], {
				type: 'image/svg+xml;charset=utf-8',
			});
			// Chromium taints canvases drawn from blob SVGs containing foreignObject.
			const hasForeignObject = Boolean(svg.querySelector('foreignObject'));
			let bandRoot = imageRoot;
			let insetImage: SVGImageElement | null = null;
			let url =
				inlineBackground || hasForeignObject ? null : URL.createObjectURL(blob);

			image.onload = function () {
				if (url !== null) URL.revokeObjectURL(url);
				const bands = svgBoxFallbacks.has(image)
					? loadBackgroundBands(bandRoot, image, insetImage)
					: null;
				if (
					url &&
					inlineBackground &&
					inlineFilter &&
					shadows.length &&
					margin &&
					box
				) {
					Promise.all([
						bands,
						loadFallbackShadow({
							drawable: image,
							box,
							margin,
							filter: inlineFilter,
							shadows,
						}),
					]).then(() => resolve(image), reject);
					return;
				}

				if (bands) bands.then(() => resolve(image), reject);
				else resolve(image);
			};

			const standalone = async () => {
				// Keep the outer SVG because selectors already exclude the
				// synthetic root. Remove only its foreignObject viewport.
				imageRoot
					.querySelector('foreignObject')!
					.replaceWith(svgForSerialization);
				const borderInImage =
					inlineFilter &&
					restoreFallbackFilter(
						box,
						imageRoot,
						svgForSerialization.style,
						inlineFilter,
					);
				// A nested SVG has no CSS margin. Restore the original destination
				// when the browser only allows the unpadded blob fallback.
				if (margin) {
					svgFilterMargins.delete(image);
					svgForSerialization.style.removeProperty('margin');
					const fallbackWidth = box ? box.width + 'px' : width;
					const fallbackHeight = box ? box.height + 'px' : height;
					imageRoot.setAttribute('width', fallbackWidth);
					imageRoot.setAttribute('height', fallbackHeight);
					imageRoot.style.setProperty('width', fallbackWidth, 'important');
					imageRoot.style.setProperty('height', fallbackHeight, 'important');
				}

				// The nested SVG no longer participates in CSS box layout.
				// Restore clipping separately from the already filtered border.
				svgBoxFallbacks.set(image, {borderInImage: Boolean(borderInImage)});
				const {style} = svgForSerialization;
				imageRoot.style.setProperty(
					'image-rendering',
					style.imageRendering,
					'important',
				);
				for (const property of backgroundProperties(style))
					imageRoot.style.setProperty(
						property,
						style.getPropertyValue(property),
						'important',
					);
				imageRoot.style.setProperty(
					'background-blend-mode',
					style.backgroundBlendMode,
					'important',
				);
				const insetSource =
					box && insetShadows !== 'none'
						? await restoreInset(svgForSerialization, box)
						: null;
				// restoreSvgBox removes the border after recording its geometry.
				const hasBorder = [
					style.borderTopWidth,
					style.borderRightWidth,
					style.borderBottomWidth,
					style.borderLeftWidth,
				].some((side) => parseFloat(side) > 0);
				// The nested SVG already occupies the content box. Clip neighboring
				// tiles to the requested background area before the blur spreads them.
				const clipBox =
					box && !hasBorder && style.backgroundClip === 'content-box'
						? getContentBox(new DOMRect(0, 0, box.width, box.height), style, 1)
						: null;
				const fractionalRound =
					box &&
					restoreSvgBox(imageRoot, svgForSerialization, box, {
						imageElement: borderInImage ? null : image,
						rasterSizes: embeddedBackground?.rasterSizes,
					});

				// Chromium isolates the image background from blending children.
				// Keep fractional round tiling on the root to avoid resampling fractional edges.
				if (
					box &&
					!inlineFilter &&
					!fractionalRound &&
					/Chrome\/|Chromium\//.test(agent)
				) {
					const back = svg.ownerDocument.createElementNS(
						'http://www.w3.org/2000/svg',
						'image',
					);
					const copy = imageRoot.cloneNode(false) as SVGSVGElement;
					bandRoot = copy;
					back.setAttribute('preserveAspectRatio', 'none');
					// This image is a paint layer, not authored content. Keep it in
					// the same viewport for blending while excluding document styles.
					back.style.setProperty('all', 'initial', 'important');
					back.style.setProperty('image-rendering', 'pixelated', 'important');
					back.style.setProperty('width', '100%', 'important');
					back.style.setProperty('height', '100%', 'important');
					back.setAttribute(
						'href',
						'data:image/svg+xml;charset=utf-8,' +
							encodeURIComponent(serializeSvg(copy)),
					);
					imageRoot.insertBefore(back, svgForSerialization);
					imageRoot.style.setProperty('background', 'transparent', 'important');
				}

				if (insetSource && box) {
					const shadow = svg.ownerDocument.createElementNS(
						'http://www.w3.org/2000/svg',
						'image',
					);
					const offset = svgFilterMargins.get(image);
					shadow.setAttribute('x', String(offset?.left ?? 0));
					shadow.setAttribute('y', String(offset?.top ?? 0));
					shadow.setAttribute('width', String(box.width));
					shadow.setAttribute('height', String(box.height));
					shadow.setAttribute('href', insetSource);
					shadow.style.imageRendering = 'pixelated';
					insetImage = shadow;
					imageRoot.insertBefore(shadow, svgForSerialization);
				}

				// Firefox clips the background at the inside of opaque borders.
				// Otherwise the gradient leaks through antialiased diagonal joins.
				if (
					agent.includes('Firefox') &&
					borderInImage &&
					typeof borderInImage === 'string' &&
					box
				) {
					const back = imageRoot.ownerDocument.createElementNS(
						'http://www.w3.org/2000/svg',
						'image',
					);
					back.setAttribute('width', String(box.width));
					back.setAttribute('height', String(box.height));
					back.setAttribute(
						'href',
						'data:image/svg+xml;charset=utf-8,' +
							encodeURIComponent(
								serializeSvg(imageRoot.cloneNode(false) as SVGSVGElement),
							),
					);
					back.style.clipPath = borderInImage;
					imageRoot.style.setProperty('background', 'none', 'important');
					imageRoot.insertBefore(back, svgForSerialization);
				}

				// Isolate the original SVG so replay images neither change sibling
				// selectors nor pick up authored image rules.
				if (
					styles.length &&
					typeof borderInImage === 'string' &&
					borderInImage &&
					box
				) {
					const content = imageRoot.cloneNode(false) as SVGSVGElement;
					content.style.setProperty('background', 'none', 'important');
					content.style.setProperty('filter', 'none', 'important');
					const foreground = imageRoot.ownerDocument.createElementNS(
						'http://www.w3.org/2000/svg',
						'image',
					);
					foreground.setAttribute('width', String(box.width));
					foreground.setAttribute('height', String(box.height));
					svgForSerialization.replaceWith(foreground);
					content.appendChild(svgForSerialization);
					foreground.setAttribute(
						'href',
						'data:image/svg+xml;charset=utf-8,' +
							encodeURIComponent(serializeSvg(content)),
					);
				}

				// Place the standalone image inside the original filter region.
				const canvasFilterAvailable =
					'filter' in OffscreenCanvasRenderingContext2D.prototype;
				if (
					box &&
					inlineFilter &&
					(margin || style.outlineStyle === 'solid') &&
					!shadows.length &&
					(!canvasFilterAvailable ||
						(inlineFilter.includes('blur(') &&
							!style.backgroundClip.includes(',') &&
							!hasBorder &&
							style.outlineStyle === 'none'))
				) {
					const {wrapper, pad} = wrapFilteredRetry({
						clipBox,
						viewport: svgFilterMargins.get(image),
						imageRoot,
						box,
						filter: inlineFilter,
						margin,
						style,
						agent,
					});
					if (margin) svgFilterMargins.set(image, pad);
					// The wrapper already clips the source before filtering. A second
					// clip at draw time would discard the blur and drop-shadow outsets.
					svgBoxFallbacks.delete(image);
					return new Blob([serializeSvg(wrapper)], {type: blob.type});
				}

				return new Blob([serializeSvg(imageRoot)], {type: blob.type});
			};

			let prepared: Blob | null = null;
			const loadBlob = (source: Blob) => {
				url = URL.createObjectURL(source);
				image.src = url;
			};

			image.onerror = () => {
				// A page can allow blob images but deny data images. Retry only
				// when the synthetic wrapper introduced the foreignObject.
				if (inlineBackground && !hasForeignObject && url === null) {
					if (prepared) loadBlob(prepared);
					else standalone().then(loadBlob).catch(reject);
					return;
				}

				if (url !== null) URL.revokeObjectURL(url);
				reject(new Error('Failed to convert SVG to image'));
			};

			if (url !== null) {
				image.src = url;
			} else {
				(standaloneInset
					? standalone().then((source) => {
							prepared = source;
							return source.text();
						})
					: blob.text()
				)
					.then((svgMarkup) => {
						image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
					})
					.catch(reject);
			}
		});
	})();
	drawableBySvg.set(svg, {
		fontStyleKey,
		serializedSvg,
		drawable,
		standaloneInset,
	});
	drawable.catch(() => {
		if (drawableBySvg.get(svg)?.drawable === drawable) {
			drawableBySvg.delete(svg);
		}
	});
	return drawable;
};

export const turnSvgIntoDrawable = (
	svg: SVGSVGElement,
	fontSources: Parameters<typeof getEmbeddedFontStyleForSvg>[1],
	visibility: VisibilitySnapshot | null,
) => turnSvgWithBackgroundIntoDrawable(svg, fontSources, visibility, null);
