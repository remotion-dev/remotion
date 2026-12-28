import {selectorFor} from '../get-element-selector';
import type {VisibilitySnapshot} from '../internal-state';
import {
	getEmbeddedFontStyleForSvg,
	insertFontStyleInSvg,
} from './embed-registered-fonts-in-svg';
import {hasExcludedSvgStyleAtRule} from './has-excluded-svg-style-at-rule';
import {preserveSvgAttributeSelectors} from './preserve-svg-style-selectors';
import {
	getActiveScopedIdMap,
	rewriteScopedCssText,
} from './scope-colliding-ids';
import {setSvgStyle} from './set-svg-style';
import {svgInheritedEffects} from './svg-inherited-effects';
import {instanceInput} from './svg-instance-input';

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

const getReferencedTemplates = (svg: SVGSVGElement) => {
	const documentUrl = new URL(svg.ownerDocument.URL);
	documentUrl.hash = '';
	const templates = new Map<Element, SVGUseElement[]>();
	for (const use of svg.querySelectorAll('use')) {
		try {
			const url = new URL(use.href.baseVal, use.baseURI);
			const id = decodeURIComponent(url.hash.slice(1));
			url.hash = '';
			if (url.href !== documentUrl.href) continue;
			const template = svg.getElementById(id);
			if (template) {
				const instances = templates.get(template) ?? [];
				instances.push(use);
				templates.set(template, instances);
			}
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
		drawable: Promise<HTMLImageElement>;
	}
>();

type VisibilityRule = Pick<
	CSSStyleRule,
	'parentRule' | 'selectorText' | 'style'
>;

type CascadeLayer = {children: Map<string, CascadeLayer>; order: number[]};
const childLayer = (parent: CascadeLayer, name: string): CascadeLayer => {
	return name.split('.').reduce((layer, part) => {
		const child = part && layer.children.get(part);
		if (child) return child;
		const index = layer.children.size;
		const next = {children: new Map(), order: [...layer.order, index]};
		layer.children.set(part || String(index), next);
		return next;
	}, parent);
};

// Later siblings win. A layer's own rules outrank all of its sublayers.
const winsLayer = (next: number[], previous: number[]) => {
	for (let i = 0; i < next.length; i++) {
		if (previous[i] === undefined) return false;
		if (next[i] !== previous[i]) return next[i] > previous[i];
	}

	return true;
};

type NamedFrames = Map<string, {rule: CSSKeyframesRule; order: number[]}>;

// Mixed longhand priorities leave the animation shorthand empty.
// A use can still select a different point on the timeline via var().
const animationExpressions = (style: CSSStyleDeclaration) =>
	[
		style.animation,
		...Array.from(style)
			.filter((name) => name.startsWith('animation-'))
			.map((name) => style.getPropertyValue(name)),
	].filter((value) => value.includes('var('));

const collectVisibilitySelectors = (
	source: CSSRuleList | CSSStyleSheet,
	element: Element,
	selectors: {
		visibility: VisibilityRule[];
		aliases: VisibilityRule[];
		external: VisibilityRule[];
		registrations: Map<string, string>;
		keyframes: NamedFrames;
		layer: CascadeLayer;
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
					{
						...selectors,
						visibility: selectors.external,
						layer:
							rule.layerName === null || rule.layerName === undefined
								? selectors.layer
								: childLayer(selectors.layer, rule.layerName),
					},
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
		if (rule instanceof view.CSSKeyframesRule) {
			const {order} = selectors.layer;
			const previous = selectors.keyframes.get(rule.name);
			if (!previous || winsLayer(order, previous.order))
				selectors.keyframes.set(rule.name, {rule, order});
			continue;
		}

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
				style.display.includes('var(') ||
				style.animation.includes('var(') ||
				Array.from(style).some(
					(name) =>
						name.startsWith('--') ||
						(name.startsWith('animation-') &&
							style.getPropertyValue(name).includes('var(')),
				)
			)
				selectors.aliases.push(declaration);
		}

		if (
			view.CSSLayerStatementRule &&
			rule instanceof view.CSSLayerStatementRule
		) {
			for (const name of rule.nameList) childLayer(selectors.layer, name);
			continue;
		}

		if ('cssRules' in rule)
			collectVisibilitySelectors(
				(rule as CSSGroupingRule).cssRules,
				element,
				view.CSSLayerBlockRule && rule instanceof view.CSSLayerBlockRule
					? {...selectors, layer: childLayer(selectors.layer, rule.name)}
					: selectors,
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
	onUnknown: boolean | (() => boolean),
) => {
	try {
		return matchesVisibilityConditions(element, rule, isReferenced);
	} catch (error) {
		// Namespace prefixes in a stylesheet are unavailable to matches().
		if (!(error instanceof DOMException && error.name === 'SyntaxError'))
			throw error;
		return typeof onUnknown === 'function' ? onUnknown() : onUnknown;
	}
};

// Let the original stylesheet resolve namespace prefixes that
// Element.matches() cannot parse. Restore the sheet even if layout fails.
const matchesNamespacedRule = (
	element: Element,
	style: CSSStyleDeclaration,
) => {
	const computed = getComputedStyle(element);
	let marker = '--remotion-namespace-probe';
	while (
		Array.from(style).includes(marker) ||
		computed.getPropertyValue(marker)
	)
		marker += '-';
	// A marker set on a group would otherwise inherit into every use below
	// it. Reset it on each element in every namespace, at normal priority.
	const sheet = style.parentRule?.parentStyleSheet;
	if (!sheet) return false;
	const reset = sheet.insertRule(
		'*|* {' + marker + ':initial}',
		sheet.cssRules.length,
	);
	try {
		style.setProperty(marker, 'matched', 'important');
		return computed.getPropertyValue(marker).trim() === 'matched';
	} finally {
		style.removeProperty(marker);
		sheet.deleteRule(reset);
	}
};

const matchesVisibility = (
	selectors: VisibilityRule[],
	element: Element,
	onUnknown: boolean | 'probe',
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

		return matchesRule(
			element,
			rule,
			isReferenced,
			onUnknown === 'probe'
				? () => matchesNamespacedRule(element, rule.style)
				: onUnknown,
		);
	});

// CSSOM returns decoded names from computed styles. Parse escaped
// identifiers with the browser so probes and snapshots use the same key.
const visibilityInputs = (expression: string) => {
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

const trackProbeTransitions = (
	source: Element,
	affects: (name: string) => boolean,
) => {
	const authored = new Set(source.getAnimations({subtree: true}));
	return () => {
		for (const animation of source.getAnimations({subtree: true})) {
			if (
				animation instanceof CSSTransition &&
				(animation.transitionProperty === 'visibility' ||
					affects(animation.transitionProperty)) &&
				!authored.has(animation)
			)
				animation.cancel();
		}
	};
};

const normalizedInput = (value: string) => value.trim() || (value ? ' ' : '');
// A selector on the template parent can outrank even an important probe
// rule. Override inputs together when needed and restore the exact
// attribute, including its original absence, on every exit.
const overrideInlineInputs = (
	parent: Element,
	values: Map<string, string>,
	root: Document | ShadowRoot,
) => {
	if (!(parent instanceof SVGElement || parent instanceof HTMLElement))
		return null;
	const original = getRepairedStyle(parent) ?? parent.getAttribute('style');
	const restore = () => setSvgStyle(parent, original);

	const computed = getComputedStyle(parent);
	if (
		[...values].every(
			([name, value]) =>
				normalizedInput(instanceInput(parent, root, computed, name)) ===
				normalizedInput(value),
		)
	)
		return null;

	// Writing a dependency can invalidate an earlier match, e.g. --a: var(--b).
	// Pin the whole set before reading visibility.
	try {
		for (const [name, value] of values) {
			parent.style.setProperty(name, value || 'initial', 'important');
		}
	} catch (error) {
		restore();
		throw error;
	}

	return {[Symbol.dispose]: restore};
};

// Replay the instance's inherited values just outside the template. Let
// the browser resolve local aliases and the winning visibility declaration
// together, including !important rules.
const withInstanceInputs = <T>({
	template,
	read,
	values,
	root,
}: {
	template: Element;
	read: () => T;
	values: Map<string, string>;
	root: Document | ShadowRoot;
}) => {
	const parent = template.parentElement;
	if (!parent) return null;
	const sheet = new template.ownerDocument.defaultView!.CSSStyleSheet();
	sheet.replaceSync(selectorFor(parent, root) + ' {}');
	const {style} = sheet.cssRules[0] as CSSStyleRule;
	for (const [name, value] of values)
		style.setProperty(name, value || 'initial', 'important');
	const previous = [...root.adoptedStyleSheets];
	const cancelTransitions = trackProbeTransitions(parent, (name) =>
		values.has(name),
	);
	root.adoptedStyleSheets = [...previous, sheet];
	try {
		using _inline = overrideInlineInputs(parent, values, root);
		cancelTransitions();
		return read();
	} finally {
		root.adoptedStyleSheets = previous;
		cancelTransitions();
	}
};

const animatedAlias = ({
	selection,
	at,
	property,
	declarations,
	keyframes,
	svg,
	onEmbeddedFrame,
}: {
	at: Element;
	property: string;
	declarations: CSSStyleDeclaration[];
	keyframes: NamedFrames;
	svg: SVGSVGElement;
	onEmbeddedFrame: (expression: string) => void;
	selection: Set<string> | undefined;
}) => {
	// CSS animations outrank normal declarations. Some engines omit
	// custom properties from getKeyframes(), so read the active rule.
	if (
		keyframes.size &&
		!(
			(at instanceof SVGElement || at instanceof HTMLElement) &&
			at.style.getPropertyPriority(property)
		) &&
		!declarations.some((style) => style.getPropertyPriority(property))
	) {
		// Each instance can select a different animation for this custom
		// property. Keep the selector and the keyframe inputs live together.

		if (selection) {
			for (const {rule} of keyframes.values()) {
				if (!svg.contains(rule.parentStyleSheet?.ownerNode ?? null)) continue;
				for (const frame of Array.from(rule.cssRules) as CSSKeyframeRule[]) {
					const expression = frame.style.getPropertyValue(property);
					if (!expression) continue;
					onEmbeddedFrame(expression);
					for (const dependency of selection) onEmbeddedFrame(dependency);
				}
			}
		}

		const animations = at.getAnimations();
		// A hidden definition has no active animation. Let embedded keyframes
		// sample in the painted instance, retaining every variable they read.
		if (!animations.length) {
			for (const animation of getComputedStyle(at).animationName.split(', ')) {
				const rule = keyframes.get(animation)?.rule;
				if (!rule || !svg.contains(rule.parentStyleSheet?.ownerNode ?? null))
					continue;
				for (const frame of Array.from(rule.cssRules) as CSSKeyframeRule[]) {
					const expression = frame.style.getPropertyValue(property);
					if (!expression) continue;
					onEmbeddedFrame(expression);
				}
			}
		}

		for (const animation of animations.reverse()) {
			const {effect} = animation;
			if (
				!(animation instanceof CSSAnimation) ||
				!(effect instanceof KeyframeEffect) ||
				effect.target !== at ||
				effect.pseudoElement ||
				effect.getComputedTiming().progress === null
			)
				continue;
			const rule = keyframes.get(animation.animationName)?.rule;
			if (!rule) continue;
			const samples = new Map<number, string>();
			for (const frame of Array.from(rule.cssRules) as CSSKeyframeRule[]) {
				const value = frame.style.getPropertyValue(property).trim();
				if (!value) continue;
				for (const key of frame.keyText.split(',')) {
					const offset = parseFloat(key) / 100;
					if (Number.isFinite(offset)) samples.set(offset, value);
				}
			}

			if (!samples.size) continue;
			const progress = effect.getComputedTiming().progress!;
			const offsets = Array.from(new Set([0, ...samples.keys(), 1])).sort(
				(a, b) => a - b,
			);
			const end = offsets.findIndex((offset) => offset > progress);
			if (end < 1) {
				const endpoint = samples.get(end === 0 ? 0 : 1);
				if (endpoint !== undefined) return endpoint;
				continue;
			}

			const start = offsets[end - 1];
			const next = offsets[end];
			const from = samples.get(start);
			const to = samples.get(next);
			if (from !== undefined && from === to) return from;
			// Visibility tokens are discrete. Let the browser apply the segment's
			// easing before selecting the declaration so var() resolves per use.
			const easing =
				effect.getKeyframes().find((frame) => frame.computedOffset === start)
					?.easing || 'linear';
			const fraction = (progress - start) / (next - start);
			const timing = new KeyframeEffect(null, [], {
				duration: 1000,
				fill: 'both',
				easing,
			});
			const probe = new Animation(timing, null);
			probe.currentTime = fraction * 1000;
			const sample =
				(timing.getComputedTiming().progress ?? fraction) < 0.5 ? from : to;
			// An implicit endpoint uses the next animation in the stack.
			if (sample !== undefined) return sample;
		}
	}

	return null;
};

// Ask the browser to choose between competing rules. A temporary property
// on each rule retains its original specificity, layer, scope and source order.
const winningAlias = (
	owner: Element,
	name: string,
	rules: CSSStyleDeclaration[],
) => {
	const inline =
		owner instanceof SVGElement || owner instanceof HTMLElement
			? owner.style
			: null;
	const rollback = /^revert(?:-layer)?$/i;
	// Never put the marker on the live element. Even removing it would
	// reserialize the style attribute and could change selector matching.
	const inlineValue = inline?.getPropertyValue(name).trim();
	const fallback =
		inlineValue && !rollback.test(inlineValue) ? inlineValue : '';
	if (fallback && inline?.getPropertyPriority(name) === 'important')
		return fallback;
	const candidates = [...new Set(rules)].filter(
		(style) => !fallback || style.getPropertyPriority(name) === 'important',
	);
	if (!candidates.length) return fallback;
	if (
		candidates.length === 1 &&
		!rollback.test(candidates[0].getPropertyValue(name).trim())
	)
		return candidates[0].getPropertyValue(name).trim();
	let marker = '--remotion-alias-probe';
	while (
		candidates.some((style) => Array.from(style).includes(marker)) ||
		getComputedStyle(owner).getPropertyValue(marker)
	)
		marker += '-';
	try {
		candidates.forEach((style, ordinal) => {
			// Rollback must expose the lower layer on the probe as well.
			const value = style.getPropertyValue(name).trim();
			style.setProperty(
				marker,
				rollback.test(value) ? value : String(ordinal),
				style.getPropertyPriority(name),
			);
		});
		const index = parseInt(
			getComputedStyle(owner).getPropertyValue(marker),
			10,
		);
		return candidates[index]?.getPropertyValue(name).trim() ?? fallback;
	} finally {
		for (const style of candidates) style.removeProperty(marker);
	}
};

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
	let sentinel = 'remotion-inherited';
	const original = getComputedStyle(source).getPropertyValue(variable);
	while (original.includes(sentinel)) sentinel += '-';
	const probe = (marker: string) =>
		withInstanceInputs({
			template,
			root,
			values: new Map([[input, marker]]),
			read: () => {
				if (getComputedStyle(parent).getPropertyValue(input).trim() !== marker)
					return null;
				const result = getComputedStyle(source)
					.getPropertyValue(variable)
					.trim();
				// A concatenated alias can contain the inherited input alongside
				// another token or fallback, before that token resolves at the use.
				return variable === input || marker !== sentinel
					? result === marker
					: result.includes(marker);
			},
		});
	const inherited = probe(sentinel);
	if (inherited !== null) return inherited;
	// A registered visibility input can reject arbitrary tokens. Require both
	// endpoints to track the parent so a constant cannot look inherited.
	const visible = probe('visible');
	const hidden = probe('hidden');
	if (visible === null || hidden === null) return null;
	return visible && hidden;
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
	const cancelProbeTransitions = trackProbeTransitions(
		source,
		(name) => name === property,
	);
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

// A page stylesheet is unavailable to the detached image. Snapshot paint
// on geometry, not on templates whose inheritance depends on each <use>.
export const svgShapeSelector =
	'path, rect, circle, ellipse, polygon, polyline, line, g, use, stop';
// Dense illustrations often supply all paint as SVG attributes. Only skip
// copying computed styles when the page cannot contribute paint. Bound
// stylesheet inspection so large applications take the regular path.
const mayHavePagePaint = (svg: SVGSVGElement) => {
	if (svg.getRootNode() !== svg.ownerDocument || svg.assignedSlot) return true;
	const doc = svg.ownerDocument;
	if (doc.adoptedStyleSheets.length || doc.styleSheets.length > 16) return true;
	try {
		let remaining = 64;
		for (const sheet of doc.styleSheets) {
			const rules = sheet.cssRules;
			remaining -= rules.length;
			if (remaining < 0) return true;
			for (const rule of rules) {
				if (!(rule instanceof CSSStyleRule) || rule.cssRules?.length)
					return true;
				for (const name of rule.style) {
					if (
						!/^(?:box-sizing|object-fit|(?:min-|max-)?(?:width|height)|(?:padding|margin)(?:-.+)?)$/.test(
							name,
						)
					)
						return true;
				}
			}
		}
	} catch {
		return true;
	}

	for (let parent = svg.parentElement; parent; parent = parent.parentElement) {
		if (parent.assignedSlot || parent.getAnimations().length) return true;
		for (const name of parent.style) {
			if (/^(?:--|stroke|fill|paint-order|font)/.test(name)) return true;
		}
	}

	return (
		svg.querySelector('style, [style], use, animate, animateTransform, set') !==
			null || svg.getAnimations({subtree: true}).length > 0
	);
};

const shapePaint = (
	svg: SVGSVGElement,
	isReferenced: (element: Element) => boolean,
) => {
	if (!svg.isConnected) return null;
	// preserveSvgAttributeSelectors cannot rewrite selectors inside @scope
	// or @import. Adding inline paint could activate a [style] rule there.
	for (const carrier of svg.querySelectorAll('style')) {
		if (hasExcludedSvgStyleAtRule(carrier.textContent ?? '')) return null;
		// insertRule() leaves textContent unchanged. A local <use> or font
		// carrier can serialize these live rules into the image instead.
		if (carrier.sheet && !carrier.sheet.disabled) {
			for (const rule of carrier.sheet.cssRules) {
				if (hasExcludedSvgStyleAtRule(rule.cssText)) return null;
			}
		}
	}

	const shapes = svg.querySelectorAll<SVGElement>(svgShapeSelector);
	// Recheck on every frame. Page rules can change without a DOM mutation.
	if (shapes.length >= 64 && !mayHavePagePaint(svg)) return null;
	const paints = new Map<number, [string, string][]>();
	shapes.forEach((node, index) => {
		if (node instanceof SVGStopElement) {
			if (!isReferenced(node) && !node.closest('symbol, foreignObject')) {
				const stopStyle = getComputedStyle(node);
				paints.set(index, [
					['stop-color', stopStyle.stopColor],
					['stop-opacity', stopStyle.stopOpacity],
				]);
			}

			return;
		}

		if (
			!(
				node instanceof SVGGeometryElement ||
				node instanceof SVGGElement ||
				node instanceof SVGUseElement
			) ||
			node.closest(
				'defs, symbol, pattern, marker, clipPath, mask, foreignObject',
			) ||
			isReferenced(node)
		)
			return;
		const style = getComputedStyle(node);
		const entries: [string, string][] = [];
		const add = (property: string) => {
			const value = style.getPropertyValue(property);
			if (value && !/url\((?!"#)/.test(value)) entries.push([property, value]);
		};

		if (style.transform !== 'none') {
			add('transform');
			add('transform-origin');
			add('transform-box');
		}

		if (style.clipPath !== 'none') add('clip-path');
		if (style.filter !== 'none') add('filter');
		if (style.display === 'none') entries.push(['display', 'none']);
		if (style.opacity !== '1') entries.push(['opacity', style.opacity]);
		if (node instanceof SVGGeometryElement || node instanceof SVGUseElement) {
			add('fill');
			add('fill-opacity');
			add('fill-rule');
			add('stroke');
			if (style.stroke !== 'none') {
				for (const property of [
					'stroke-width',
					'stroke-opacity',
					'stroke-linecap',
					'stroke-linejoin',
					'stroke-miterlimit',
					'stroke-dasharray',
					'stroke-dashoffset',
					'paint-order',
				])
					add(property);
			}
		}

		if (entries.length) paints.set(index, entries);
	});
	return paints.size ? paints : null;
};

export const captureSvgVisibility = (
	svg: SVGSVGElement,
	visibility: VisibilitySnapshot | null,
) => {
	const textElements = getSvgTextElements(svg);
	const referencedTemplates = svg.querySelector('use')
		? getReferencedTemplates(svg)
		: new Map<Element, SVGUseElement[]>();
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

	// Preserve visibility changes where external rules disappear from the image.
	const visibilityOverrides = new Map<number, string>();
	const visibilityVariables = new Set<string>();
	const root = svg.getRootNode();
	const aliases: VisibilityRule[] = [];
	const templates = new Map<Element, Set<Element>>();
	const animatedVisibility = new Set<Element>();

	const recordExpression = (element: Element, expression: string) => {
		const inputs = visibilityInputs(expression);
		for (const name of inputs) visibilityVariables.add(name);
		if (
			!expression ||
			!visibility?.visibleInstances ||
			'filter' in CanvasRenderingContext2D.prototype
		)
			return;
		const template = getTemplateRoot(element);
		if (!template) return;
		let outermost = template;
		// A shape can be referenced on its own and through a containing group.
		for (
			let owner: Element | null = template;
			owner;
			owner = owner.parentElement ? getTemplateRoot(owner.parentElement) : null
		) {
			outermost = owner;
			const sources = templates.get(owner) ?? new Set<Element>();
			sources.add(element);
			templates.set(owner, sources);
		}

		// An alias may depend on an outer instance variable that never appears
		// in the visibility expression itself.
		const dependencies = new Set(inputs);
		for (let node: Element | null = element; node; node = node.parentElement) {
			const source = node;
			const declarations = aliases
				.filter((rule) => matchesRule(source, rule, isReferenced, false))
				.map((rule) => rule.style);
			if (node instanceof SVGElement || node instanceof HTMLElement)
				declarations.push(node.style);
			// Replay display inputs at each instance boundary just like visibility.
			// Keep them out of unrelated SVGs that never need a WebKit probe.
			for (const displayValue of [
				node.getAttribute('display'),
				...declarations.map((style) => style.display),
			]) {
				for (const input of visibilityInputs(displayValue ?? '')) {
					dependencies.add(input);
					visibilityVariables.add(input);
				}
			}

			for (const name of dependencies) {
				for (const style of declarations) {
					for (const input of visibilityInputs(style.getPropertyValue(name))) {
						dependencies.add(input);
						visibilityVariables.add(input);
					}
				}
			}

			if (node === outermost) break;
		}
	};

	const templateAliases: {
		index: number;
		name: string;
		value: string;
		underAnimation: boolean | null;
	}[] = [];
	// A visibility declaration carried by the template can depend on custom
	// properties inherited from each <use>. Keep those declarations intact,
	// but capture visibility changes from the surrounding document.
	const registrations = new Map<string, string>();
	const keyframes: NamedFrames = new Map();
	const instanceAnimations = new Map<Element, Set<string>>();
	const layer: CascadeLayer = {children: new Map(), order: []};
	const carried: VisibilityRule[] = [];
	const external: VisibilityRule[] = [];

	// External rules disappear when the SVG is serialized. An explicit
	// declaration can match <defs> yet differ from the inheriting <use>.
	// When a sheet cannot be read, probe inheritance through the parent.
	// A declaration on the template itself could override a layered author rule.
	let unknown = false;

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
					keyframes,
					layer,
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
		const carriedVisibility = carried.filter(({style}) =>
			Boolean(style.visibility || style.all),
		);
		const variableRules = [...external, ...carriedVisibility].filter(
			({style}) => style.visibility.includes('var('),
		);
		[svg, ...svg.querySelectorAll('*')].forEach((element, i) => {
			const keyword = visibility.get(element);
			if (keyword === undefined) return;
			const template = referencedTemplates.size > 0 && isReferenced(element);
			// A matching embedded rule can lose the cascade to a rule that
			// disappears on serialization. In that case use the captured result.
			const externalMatch =
				template && matchesVisibility(external, element, false, isReferenced);
			if (template && keyframes.size) {
				// An animation chosen through var() can select different keyframes
				// in every instance, even when the definition has no active animation.
				// Only the embedded and inline animation selectors survive cloning.
				// Keep the sampled value for an animation selected by a document rule.
				const declarations = aliases
					.filter((rule) =>
						svg.contains(
							rule.style.parentRule?.parentStyleSheet?.ownerNode ?? null,
						),
					)
					.filter(
						(rule) =>
							animationExpressions(rule.style).length &&
							matchesRule(element, rule, isReferenced, false),
					)
					.map((rule) => rule.style);
				if (element instanceof SVGElement || element instanceof HTMLElement)
					declarations.push(element.style);
				const expressions = new Set(declarations.flatMap(animationExpressions));
				if (expressions.size) instanceAnimations.set(element, expressions);
				const selected = expressions.size
					? keyframes.keys()
					: getComputedStyle(element).animationName.split(', ');
				for (const name of selected) {
					const frames = keyframes.get(name)?.rule;
					if (!frames) continue;
					for (const frame of Array.from(
						frames.cssRules,
					) as CSSKeyframeRule[]) {
						if (!frame.style.visibility) continue;
						if (!animatedVisibility.has(element)) {
							for (const expression of expressions)
								recordExpression(element, expression);
							animatedVisibility.add(element);
						}

						recordExpression(element, frame.style.visibility);
					}
				}
			}

			if (template && !externalMatch) {
				const attribute = element.getAttribute('visibility');
				if (attribute) recordExpression(element, attribute);
				if (element instanceof SVGElement || element instanceof HTMLElement) {
					recordExpression(
						element,
						element.style.visibility || element.style.all,
					);
				}

				for (const rule of carriedVisibility) {
					if (matchesVisibility([rule], element, 'probe', isReferenced)) {
						recordExpression(element, rule.style.visibility || rule.style.all);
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
						? visibilityInputs(expression)[0]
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
							const [dependency] = visibilityInputs(alias);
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
								recordExpression(element, alias);
								templateAliases.push({
									index: i,
									name: variable,
									value: alias,
									underAnimation: null,
								});
								visibilityOverrides.set(i, expression);
							} else {
								if (keyword === 'visible') recordExpression(element, keyword);
								visibilityOverrides.set(i, keyword);
							}

							return;
						}

						recordExpression(element, expression);
						visibilityOverrides.set(i, expression);
						return;
					}
				}
			}

			// The external rule is absent from the serialized image. A visible
			// template in hidden defs still activates a filtered use instance.
			if (externalMatch && keyword === 'visible')
				recordExpression(element, keyword);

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
		Boolean(svg.querySelector('style')) &&
		Boolean(visibility?.has(svg));
	const authoredElements =
		textElements.length > 0 ||
		visibilityOverrides.size > 0 ||
		visibilityVariables.size > 0 ||
		templates.size > 0 ||
		carryLiveRules
			? [svg, ...svg.querySelectorAll('*')]
			: null;
	// Snapshot before adding any [style] attribute to the mounted SVG.
	const useVariables: {
		index: number;
		sourceIndex: number;
		name: string;
		value: string;
	}[] = [];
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
				let targetIndex = index;
				let preserveDeclaration = false;
				let value =
					visibility?.useVariables.get(source)?.get(name) ?? 'initial';
				// A nested use may also be referenced independently. Follow
				// inherited inputs through each enclosing instance until we find
				// the declaration that must be replayed on its owner.
				const nearest = getTemplateRoot(source);
				let boundary = nearest;
				while (
					boundary &&
					inheritsVariable({source, template: boundary}, root, name, name) !==
						false
				) {
					boundary = boundary.parentElement
						? getTemplateRoot(boundary.parentElement)
						: null;
				}

				if (nearest && !boundary) continue;
				const template = boundary;
				if (template) {
					// An alias is resolved where it is declared. A nested use may
					// override its inputs without changing the inherited result.
					const declarationOwner = (node: Element, property: string) => {
						let candidate = node;
						while (
							candidate !== template &&
							candidate.parentElement &&
							inheritsVariable(
								{source: node, template: candidate},
								root,
								property,
								property,
							)
						)
							candidate = candidate.parentElement;
						return candidate;
					};

					const owner = declarationOwner(source, name);
					if (nearest !== template)
						targetIndex = authoredElements!.indexOf(owner);
					let animated = false;
					let carryBase = false;
					const localAlias = (at: Element, property: string) => {
						const onEmbeddedFrame = (expression: string) => {
							if (property === name) preserveDeclaration = true;
							for (const input of visibilityInputs(expression))
								visibilityVariables.add(input);
						};

						const declarations = aliases
							.filter(
								(rule) =>
									rule.style.getPropertyValue(property) &&
									matchesRule(at, rule, isReferenced, () =>
										matchesNamespacedRule(at, rule.style),
									),
							)
							.map((rule) => rule.style);
						const sampled = animatedAlias({
							selection: instanceAnimations.get(at),
							at,
							property,
							declarations,
							keyframes,
							svg,
							onEmbeddedFrame,
						});
						// An instance can select no animation even when its definition
						// currently animates. Carry the underlying document declaration at
						// normal priority so a selected keyframe can still override it.
						if (
							property === name &&
							preserveDeclaration &&
							declarations.some(
								(style) =>
									!svg.contains(
										style.parentRule?.parentStyleSheet?.ownerNode ?? null,
									),
							)
						) {
							const base = winningAlias(at, property, declarations);
							if (base) {
								templateAliases.push({
									index: authoredElements!.indexOf(at),
									name: property,
									value: base,
									underAnimation: true,
								});
								carryBase = true;
								return base;
							}
						}

						if (sampled !== null) {
							animated = true;
							return sampled;
						}

						const winner = winningAlias(at, property, declarations);
						// WebKit may sample a definition's animation even when the
						// instance uses an important visibility constant instead.
						if (
							property === name &&
							instanceAnimations.has(at) &&
							/^(visible|hidden|collapse)$/.test(winner) &&
							declarations.some(
								(style) => style.getPropertyPriority(property) === 'important',
							)
						)
							value = winner;
						return winner;
					};

					const alias = localAlias(owner, name);
					// Resolve each link at its own declaration. An alias inherited from
					// a group can depend on a different value than the nested use sees.
					const inputs = new Set<string>();
					const visited = new Map<Element, Set<string>>();
					const pending = [{at: owner, expression: alias, property: name}];
					for (const {at, expression} of pending) {
						for (const input of visibilityInputs(expression)) {
							inputs.add(input);
							const next = declarationOwner(at, input);
							const seen = visited.get(next) ?? new Set<string>();
							if (seen.has(input)) continue;
							seen.add(input);
							visited.set(next, seen);
							const dependency = localAlias(next, input);
							if (dependency)
								pending.push({
									at: next,
									expression: dependency,
									property: input,
								});
						}
					}

					if (
						carryBase ||
						// The animation can retain its previous sample during a synchronous probe.
						(animated && inputs.size > 0) ||
						Array.from(inputs).some(
							(input) =>
								// A typed input may reject the sentinel. Keep its authored
								// dependency in that case so each instance can resolve it.
								inheritsVariable({source, template}, root, name, input) !==
								false,
						)
					) {
						// An external stylesheet disappears from the image. Carry each link
						// at its owner even when the inner use shadows the input.
						for (const {at, property, expression} of pending) {
							if (
								at !== source &&
								property !== name &&
								(carryBase || declarationOwner(source, property) !== at)
							)
								templateAliases.push({
									index: authoredElements!.indexOf(at),
									name: property,
									value: expression,
									underAnimation: carryBase ? true : null,
								});
						}

						value = alias;
						if (owner !== source)
							targetIndex = authoredElements!.indexOf(owner);
						for (const input of inputs) visibilityVariables.add(input);
					}
				}

				if (preserveDeclaration) continue;
				useVariables.push({
					sourceIndex: index,
					index: targetIndex,
					name,
					value,
				});
			}
		}
	}

	// A nested <use> inherits from its instance chain, not the original
	// <defs>. The serializer above already separated local overrides from
	// inherited inputs. Walk out to the painted instance, keeping inner values.
	if (
		visibility?.visibleInstances &&
		templates.size &&
		authoredElements &&
		(root instanceof Document || root instanceof ShadowRoot)
	) {
		const {visibleInstances} = visibility;
		const locals = new Map<Element, Map<string, string>>();
		const inheritedOwners = new Map<Element, Map<string, Element>>();
		for (const {sourceIndex, index, name, value} of useVariables) {
			const use = authoredElements[sourceIndex];
			if (sourceIndex !== index) {
				const owners = inheritedOwners.get(use) ?? new Map<string, Element>();
				owners.set(name, authoredElements[index]);
				inheritedOwners.set(use, owners);
			}

			const values = locals.get(use) ?? new Map<string, string>();
			values.set(name, value === 'initial' ? '' : value);
			locals.set(use, values);
		}

		// CSS resolves aliases at the declaring instance. Freeze those computed
		// values before a deeper <use> can override their inputs.
		const applyInstanceOverrides = (
			nested: Element,
			owner: Element,
			values: Map<string, string>,
		) => {
			const local = locals.get(nested);
			if (!local) return;
			// A use painted directly does not inherit from a group that only
			// contains its definition. Replay declarations inside this instance.
			const owners = inheritedOwners.get(nested);
			const overrides = owners
				? new Map(
						Array.from(local).filter(([key]) =>
							owner.contains(owners.get(key) ?? nested),
						),
					)
				: local;

			if (
				Array.from(overrides.values()).some(
					(value) => visibilityInputs(value).length,
				)
			) {
				withInstanceInputs({
					template: owner,
					values: new Map(values),
					root,
					read: () => {
						const computed = getComputedStyle(nested);
						// Measurement may temporarily activate [style] selectors.
						// Only aliases need reevaluation against the instance.
						for (const [key, value] of overrides)
							values.set(
								key,
								visibilityInputs(value).length
									? instanceInput(nested, root, computed, key)
									: value,
							);
					},
				});
			} else {
				for (const [key, value] of overrides) values.set(key, value);
			}
		};

		for (const [template, elements] of templates) {
			const visiting = new Set<Element>();
			const visit = (
				current: Element,
				inner: {nested: Element; owner: Element}[],
			) => {
				if (visiting.has(current)) return;
				visiting.add(current);
				for (const use of referencedTemplates.get(current) ?? []) {
					const parent = getTemplateRoot(use);
					if (parent) {
						// A referenced use can also paint as part of an enclosing group.
						for (
							let owner: Element | null = parent;
							owner;
							owner = owner.parentElement
								? getTemplateRoot(owner.parentElement)
								: null
						) {
							visit(owner, [{nested: use, owner}, ...inner]);
						}

						// A directly painted instance can itself be a reference target.
						if (use.closest('defs, symbol') || !use.checkVisibility()) continue;
					}

					// WebKit still paints feFlood for a use inside a display:none group,
					// but suppresses it when display:none is on the use itself.
					if (getComputedStyle(use).display === 'none') continue;
					const values = new Map(locals.get(use));
					values.set(
						'visibility',
						visibility.get(use) ?? getComputedStyle(use).visibility,
					);
					for (const {nested, owner} of inner)
						applyInstanceOverrides(nested, owner, values);

					// A defs element never paints. Let WebKit sample its animation
					// during the existing reversible instance probe, even under display:none.
					if (
						template.parentElement?.localName === 'defs' &&
						Array.from(elements).some((element) =>
							animatedVisibility.has(element),
						) &&
						getComputedStyle(template.parentElement).display === 'none'
					)
						values.set('display', 'block');
					if (
						withInstanceInputs({
							template,
							values,
							root,
							read: () =>
								Array.from(elements).some(
									(element) =>
										getComputedStyle(element).display !== 'none' &&
										getComputedStyle(element).visibility === 'visible',
								),
						})
					)
						visibleInstances.add(use);
				}

				visiting.delete(current);
			};

			visit(template, []);
		}
	}

	return {
		paints: shapePaint(svg, isReferenced),
		visibilityOverrides,
		visibilityVariables,
		registrations,
		carryLiveRules,
		authoredElements,
		useVariables,
		templateAliases,
		isReferenced,
		textElements,
	};
};

export const turnSvgIntoDrawable = (
	svg: SVGSVGElement,
	fontSources: Parameters<typeof getEmbeddedFontStyleForSvg>[1],
	visibility: VisibilitySnapshot | null,
) => {
	const {fill, color, width, height, opacity} = getComputedStyle(svg);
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

	const {
		paints,
		visibilityOverrides,
		visibilityVariables,
		registrations,
		carryLiveRules,
		authoredElements: capturedElements,
		useVariables,
		templateAliases,
		isReferenced,
		textElements,
	} = visibility?.svgInstances?.get(svg) ??
	captureSvgVisibility(svg, visibility);

	const inherited = svgInheritedEffects.get(svg);
	const authoredElements =
		capturedElements ??
		(inherited ||
		(paints && svg.querySelector('style')) ||
		needsExplicitDimensions
			? [svg, ...svg.querySelectorAll('*')]
			: null);
	const textStyles = textElements.map((element) => {
		if (element.closest('defs, symbol') || isReferenced(element)) return null;
		const style = getComputedStyle(element);
		return textFontProperties.map((property) =>
			style.getPropertyValue(property),
		);
	});

	const embeddedFontStyle = getEmbeddedFontStyleForSvg(svg, fontSources, null);
	// Non-CSS style elements do not parse carried font rules. Clone sheets are detached.
	const styles = Array.from(svg.querySelectorAll('style'));
	let fontStyleIndex = styles
		.map((style) => Boolean(style.sheet))
		.lastIndexOf(true);

	const elementStylesBeforeSerialization =
		authoredElements?.map((element) =>
			element === svg && inherited
				? inherited.rootStyle
				: element.getAttribute('style'),
		) ?? null;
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
	const scopedIdMap = getActiveScopedIdMap(svg);
	const hasScopedStyles = Boolean(scopedIdMap && styles.length > 0);
	const svgForSerialization =
		!paints &&
		!inherited &&
		properties.length === 0 &&
		textStyles.length === 0 &&
		embeddedFontStyle === null &&
		!hasDisabledStyles &&
		!hasScopedStyles &&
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
			...svgForSerialization.querySelectorAll<SVGElement | HTMLElement>(
				'[style]',
			),
		].forEach((element, index) => {
			const style = repairedStyles[index];
			if (style !== null) setSvgStyle(element, style);
		});
	}

	if (inherited) {
		for (const {index, property, value} of inherited.children) {
			const child = svgForSerialization.children[index];
			if (child instanceof SVGElement)
				child.style.setProperty(property, value, 'important');
		}
	}

	if (paints) {
		const shapes =
			svgForSerialization.querySelectorAll<SVGElement>(svgShapeSelector);
		for (const [index, entries] of paints)
			for (const [key, value] of entries)
				shapes[index].style.setProperty(key, value, 'important');
	}

	if (foreignObjectSizes) {
		const children =
			svgForSerialization.querySelectorAll<HTMLElement>('foreignObject > *');
		foreignObjectSizes.forEach((size, index) => {
			if (size === null) return;
			const child = children[index];
			let declarations =
				getRepairedStyle(child) ?? child.getAttribute('style') ?? '';
			for (const property of ['width', 'height'] as const) {
				if (size[property].endsWith('px')) {
					declarations += `;${property}:${size[property]} !important;`;
				}
			}

			setSvgStyle(child, declarations);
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

	if (hasScopedStyles && scopedIdMap) {
		for (const style of svgForSerialization.querySelectorAll('style')) {
			const type = style.getAttribute('type')?.trim().toLowerCase();
			if ((type && type !== 'text/css') || !style.textContent) continue;
			const rewritten = rewriteScopedCssText(
				style.textContent,
				svg,
				scopedIdMap,
			);
			if (rewritten !== style.textContent) {
				style.textContent = rewritten;
			}
		}
	}

	// Chrome paints a standalone SVG image's document background even when
	// the outer SVG is hidden. Only the clone should lose this box paint.
	if (visibilityOverrides.has(0)) {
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

	if (visibilityOverrides.size || visibilityVariables.size) {
		const targets = [
			svgForSerialization,
			...svgForSerialization.querySelectorAll('*'),
		];
		for (const {index, name, value} of useVariables) {
			const target = targets[index];
			if (target instanceof SVGElement || target instanceof HTMLElement)
				target.style.setProperty(name, value, 'important');
		}

		for (const {index, name, value, underAnimation} of templateAliases) {
			const target = targets[index];
			if (target instanceof SVGElement || target instanceof HTMLElement)
				target.style.setProperty(
					name,
					value,
					underAnimation ? '' : 'important',
				);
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
	let imageRoot = svgForSerialization;
	if (
		visibilityOverrides.has(0) &&
		svg.querySelector('foreignObject') &&
		(/Chrome\/|Chromium\//.test(agent) ||
			(/Firefox\//.test(agent) &&
				styles.some((style) => /:root\b/i.test(style.textContent ?? ''))))
	) {
		imageRoot = svg.ownerDocument.createElementNS(
			'http://www.w3.org/2000/svg',
			'svg',
		);
		imageRoot.setAttribute('width', width);
		imageRoot.setAttribute('height', height);
		// Carried svg selectors must not paint or transform the viewport.
		imageRoot.style.setProperty('all', 'initial', 'important');
		imageRoot.style.setProperty('width', width, 'important');
		imageRoot.style.setProperty('height', height, 'important');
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

		imageRoot.appendChild(svgForSerialization);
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
			preserveMediaQueries: Boolean(resizedWithoutViewBox) || carryLiveRules,
		});
	if (properties.length) {
		// Reuse a live sheet so structural selectors such as use:last-child
		// still match. A style populated through insertRule() can be empty
		// in the document but already contain serialized rules in the clone.
		const clonedStyles = svgForSerialization.querySelectorAll('style');
		const index = styles.findLastIndex(
			(style, i) =>
				style.sheet &&
				!style.sheet.disabled &&
				(!style.sheet.media.mediaText ||
					svg.ownerDocument.defaultView!.matchMedia(style.sheet.media.mediaText)
						.matches) &&
				!clonedStyles[i]?.matches(':empty'),
		);
		const carrier = clonedStyles[index];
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

	const repairs: {element: Element; style: string}[] = [];
	if (
		hasRepairedStyles &&
		svg.ownerDocument.head?.querySelector('[data-remotion-styles]')
	) {
		for (const element of [
			imageRoot,
			...imageRoot.querySelectorAll('[style*="corner"]'),
		]) {
			const style = getRepairedStyle(element);
			if (style === null) continue;
			element.removeAttribute('style');
			repairs.push({element, style});
		}
	}

	const serializeImage = () => {
		if (repairs.length === 0) return serializeSvg(imageRoot);

		// The repair path already owns a detached clone. Retry only if authored
		// markup or embedded font CSS contains the same attribute token.
		let alias = 'data-remotion-repaired-style';
		for (;;) {
			while (repairs.some(({element}) => element.hasAttribute(alias)))
				alias += '-';
			for (const {element, style} of repairs)
				element.setAttribute(alias, style);
			const parts = serializeSvg(imageRoot).split(` ${alias}="`);
			for (const {element} of repairs) element.removeAttribute(alias);
			if (parts.length === repairs.length + 1) return parts.join(' style="');
			alias += '-';
		}
	};

	const serializedSvg = serializeImage();

	for (const child of childOpacities) {
		setSvgStyle(child.child, child.style);
	}

	setSvgStyle(svg, originalStyle);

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
	const cached = drawableBySvg.get(svg);
	if (
		cached?.serializedSvg === serializedSvg &&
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

			markup = serializeImage();
		}

		return new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new Image();
			const blob = new Blob([markup], {
				type: 'image/svg+xml;charset=utf-8',
			});
			// Chromium taints canvases drawn from blob SVGs containing foreignObject.
			const url = svg.querySelector('foreignObject')
				? null
				: URL.createObjectURL(blob);

			image.onload = function () {
				if (url !== null) URL.revokeObjectURL(url);
				resolve(image);
			};

			image.onerror = () => {
				if (url !== null) URL.revokeObjectURL(url);
				reject(new Error('Failed to convert SVG to image'));
			};

			if (url !== null) {
				image.src = url;
			} else {
				blob
					.text()
					.then((svgMarkup) => {
						image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
					})
					.catch(reject);
			}
		});
	})();
	drawableBySvg.set(svg, {fontStyleKey, serializedSvg, drawable});
	drawable.catch(() => {
		if (drawableBySvg.get(svg)?.drawable === drawable) {
			drawableBySvg.delete(svg);
		}
	});
	return drawable;
};
