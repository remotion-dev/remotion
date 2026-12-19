import type {getEmbeddedFontStyleForSvg} from './embed-registered-fonts-in-svg';
import {
	rewriteSvgStyleHeaders,
	hasExcludedSvgStyleAtRule,
} from './has-excluded-svg-style-at-rule';

// Mark the inner capture of a filter group and preserve paint before any
// temporary mask, clip or transform overrides can affect style selectors.
// Keep the original selector input, including an absent style attribute.
export const svgStylesBeforeFilter = new WeakMap<
	SVGSVGElement,
	{
		attribute: string | null;
		embeddedFontStyle: ReturnType<typeof getEmbeddedFontStyleForSvg>;
		backgroundClip: string;
		backgroundOrigin: string;
		backgroundPosition: string;
		backgroundSize: string;
		backgroundRepeat: string;
		backgroundBlendMode: string;
		backgroundAttachment: string;
		padding: string;
		borderWidth: string;
		borderRadius: string;
		fonts: Map<SVGTextContentElement, string[]>;
		fill: string;
		color: string;
		backgroundImage: string;
		backgroundColor: string;
	}
>();

// Match authored attribute and emptiness predicates, skipping quoted values and escapes.
const attributeSelector =
	/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|\[([\t\n\f\r ]*(?:(?:\*\||\|)[\t\n\f\r ]*)?)(style|media|width|height|x|y)(?=[\t\n\f\r \]~^$*=]|\|=)|(:empty)(?![\w-])/g;

export const preserveSvgAttributeSelectors = ({
	svg,
	authoredGeometry,
	authoredStyles,
	authoredEmpty,
	authoredMedia,
	authoredWidths,
	authoredHeights,
	preserveMediaQueries,
}: {
	svg: SVGSVGElement;
	authoredGeometry: Record<
		'width' | 'height' | 'x' | 'y',
		string | null
	> | null;
	authoredStyles: (string | null)[] | null;
	authoredEmpty: boolean[] | null;
	authoredMedia: (string | null)[] | null;
	authoredWidths: (string | null)[] | null;
	authoredHeights: (string | null)[] | null;
	preserveMediaQueries: boolean;
}) => {
	const ownerWindow = svg.ownerDocument.defaultView ?? window;
	if (typeof ownerWindow.CSSStyleSheet.prototype.replaceSync !== 'function')
		return;
	// A synthetic viewport must not count as an authored SVG ancestor.
	const wrapped = authoredGeometry !== null;
	const viewport = wrapped ? svg.closest('foreignObject') : null;
	// Chromium matches lowercase selectors in HTML but the serialized image
	// uses XML matching. Only normalize the name when the host matches it.
	const lowercaseMatches = viewport?.matches('foreignobject');
	const hasViewport = Boolean(viewport);
	// The stylesheet's default namespace may exclude SVG elements.
	const viewportSelector = hasViewport ? '*|*:root > *|foreignObject' : null;
	const scopeExclusion = viewportSelector
		? '*|*:root, ' + viewportSelector
		: '*|*:root';
	const styles = Array.from(svg.querySelectorAll('style'));
	// Authored selectors may spell an attribute name using CSS escapes.
	const stylesheetText = styles
		.map((style) => style.textContent ?? '')
		.join('\n')
		.replace(
			/\\(?:([0-9a-f]{1,6})(?:\r\n|[\t\n\f\r ])?|([^\n\r\f]))/gi,
			(_match, hex: string | undefined, escaped: string | undefined) => {
				if (!hex) return escaped!;
				const codePoint = Number.parseInt(hex, 16);
				return String.fromCodePoint(
					codePoint === 0 ||
						codePoint > 0x10ffff ||
						(codePoint >= 0xd800 && codePoint <= 0xdfff)
						? 0xfffd
						: codePoint,
				);
			},
		);
	const geometry = (name: 'width' | 'height' | 'x' | 'y') =>
		authoredGeometry
			? [
					authoredGeometry[name],
					...Array.from(svg.querySelectorAll('*'), (child) =>
						child.getAttribute(name),
					),
				]
			: null;
	const attributes = [
		['style', authoredStyles],
		['media', authoredMedia],
		['width', authoredWidths ?? geometry('width')],
		['height', authoredHeights ?? geometry('height')],
		['x', geometry('x')],
		['y', geometry('y')],
	] as const;
	const aliases = attributes.map(([name, values]) => {
		let alias = `data-remotion-authored-${name}`;
		while (
			Array.from(svg.attributes).some(
				(original) => original.localName === alias,
			) ||
			svg.querySelector(`[*|${alias}]`) ||
			stylesheetText.includes(alias)
		)
			alias += '-';
		return {name, values, alias};
	});
	const attribute = aliases[0].alias;

	let emptyAttribute = `${attribute}-empty`;
	while (
		Array.from(svg.attributes).some(
			(original) => original.localName === emptyAttribute,
		) ||
		svg.querySelector(`[*|${emptyAttribute}]`) ||
		stylesheetText.includes(emptyAttribute)
	)
		emptyAttribute += '-';

	let changed = false;
	for (const style of styles) {
		const type = style.getAttribute('type')?.trim().toLowerCase();
		if (type && type !== 'text/css') continue;
		const text = style.textContent;
		// CSSOM canonicalizes pseudo-class case and escapes. Inspect potential
		// pseudo-classes before deciding whether the parsed selector needs rewriting.
		if (
			!text ||
			(!wrapped &&
				!preserveMediaQueries &&
				!text.includes('[') &&
				!text.includes('\\') &&
				!/:empty/i.test(text))
		)
			continue;
		// Constructed sheets discard @import and do not expose writable @scope selectors.
		// A synthetic viewport must never become a matching SVG ancestor.
		// Header rewriting keeps the original at-rules and their declarations.
		if (!wrapped && hasExcludedSvgStyleAtRule(text)) continue;
		const sheet = new ownerWindow.CSSStyleSheet();
		sheet.replaceSync(text);

		const media = style.getAttribute('media');
		if (preserveMediaQueries && media) {
			style.setAttribute(
				'media',
				ownerWindow.matchMedia(media).matches ? 'all' : 'not all',
			);
			changed = true;
		}

		const namespaces = Array.from(sheet.cssRules)
			.filter((rule) => rule.type === CSSRule.NAMESPACE_RULE)
			.map((rule) => rule.cssText)
			.join('');
		const headerSheet = new ownerWindow.CSSStyleSheet();
		const rewritten = rewriteSvgStyleHeaders(text, (header) => {
			headerSheet.replaceSync(`${namespaces}${header}{}`);
			let rule = Array.from(headerSheet.cssRules).at(-1);
			// A relative selector such as > text is only valid inside a style rule.
			// Parse it there but retain the authored combinator in the output.
			if (
				!(rule instanceof ownerWindow.CSSStyleRule) &&
				/^\s*[>+~]/.test(header)
			) {
				headerSheet.replaceSync(`${namespaces}*{${header}{}}`);
				const parent = Array.from(headerSheet.cssRules).at(-1);
				if (parent instanceof ownerWindow.CSSStyleRule) {
					rule = parent.cssRules[0];
				}
			}

			if (preserveMediaQueries && rule instanceof ownerWindow.CSSMediaRule) {
				return `@media ${ownerWindow.matchMedia(rule.conditionText).matches ? 'all' : 'not all'} `;
			}

			if (
				wrapped &&
				ownerWindow.CSSScopeRule &&
				rule instanceof ownerWindow.CSSScopeRule &&
				rule.start
			) {
				// The viewport is outside the authored tree, even for a scope
				// whose root matches all SVGs or a list of selectors.
				// The live document root can legitimately start a scope. Keep it
				// eligible while excluding the synthetic foreignObject.
				let exclude = scopeExclusion;
				try {
					if (svg.ownerDocument.documentElement.matches(rule.start)) {
						if (!viewportSelector) return header;
						exclude = viewportSelector;
					}
				} catch {
					// Namespace-qualified selectors cannot be queried with matches().
				}

				// A synthetic foreignObject must not terminate an authored scope.
				const limit =
					rule.end && viewportSelector
						? `:is(${rule.end}):where(:not(${viewportSelector}))`
						: rule.end;
				const end = limit ? ` to (${limit})` : '';
				return `@scope (:is(${rule.start}):where(:not(${exclude})))${end} `;
			}

			if (!(rule instanceof ownerWindow.CSSStyleRule)) return header;
			let selector = rule.selectorText.replace(
				attributeSelector,
				(
					match,
					prefix: string | undefined,
					name: string | undefined,
					empty: string | undefined,
				) => {
					if (empty && authoredEmpty) return `[${emptyAttribute}]`;
					if (prefix === undefined) return match;
					const original = aliases.find((entry) => entry.name === name);
					return original?.values ? `[${prefix}${original.alias}` : match;
				},
			);
			if (wrapped) {
				// Restrict SVG type selectors without adding specificity. Skip
				// attribute values, escaped characters and class or ID names.
				selector = selector.replace(
					/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|(:root)(?=\s*>)|(^|[\s>+~,(|])(svg|foreign[Oo]bject)(?![\w|-])/g,
					(
						match,
						root: string | undefined,
						prefix: string | undefined,
						selectorType: string | undefined,
					) => {
						// A direct child of the synthetic viewport was not a
						// direct child of the document root. Keep inherited :root
						// declarations and descendant combinators intact.
						if (root) return ':root:not(*|*)';
						if (prefix === undefined) return match;
						if (selectorType !== 'svg') {
							const matchedType = lowercaseMatches
								? prefix + 'foreignObject'
								: match;
							return viewportSelector
								? matchedType + ':where(:not(' + viewportSelector + '))'
								: match;
						}

						return match + ':where(:not(*|*:root))';
					},
				);
			}

			if (selector === rule.selectorText) return header;
			return /^\s*[>+~]/.test(header)
				? selector.replace(/^&\s*/, '')
				: selector;
		});
		if (rewritten !== text) {
			style.textContent = rewritten;
			changed = true;
		}
	}

	if (!changed) return;
	[svg, ...svg.querySelectorAll('*')].forEach((element, index) => {
		if (authoredEmpty?.[index]) element.setAttribute(emptyAttribute, '');
		for (const {name, values, alias} of aliases) {
			if (!values) continue;
			const value = values[index];
			if (value !== null) element.setAttribute(alias, value);
			for (const original of Array.from(element.attributes)) {
				if (original.localName !== name || original.namespaceURI === null)
					continue;
				element.setAttributeNS(
					original.namespaceURI,
					original.prefix ? `${original.prefix}:${alias}` : alias,
					original.value,
				);
			}
		}
	});
};
