import {hasExcludedSvgStyleAtRule} from './has-excluded-svg-style-at-rule';

// Match authored attribute and emptiness predicates, skipping quoted values and escapes.
const attributeSelector =
	/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|\[([\t\n\f\r ]*(?:(?:\*\||\|)[\t\n\f\r ]*)?)(style|media|width|height|x|y)(?=[\t\n\f\r \]~^$*=]|\|=)|(:empty)(?![\w-])/g;

export const preserveSvgAttributeSelectors = ({
	svg,
	authoredGeometry,
	authoredStyles,
	authoredEmpty,
	authoredMedia,
}: {
	svg: SVGSVGElement;
	authoredGeometry: Record<
		'width' | 'height' | 'x' | 'y',
		string | null
	> | null;
	authoredStyles: (string | null)[] | null;
	authoredEmpty: boolean[] | null;
	authoredMedia: (string | null)[] | null;
}) => {
	const ownerWindow = svg.ownerDocument.defaultView ?? window;
	if (typeof ownerWindow.CSSStyleSheet.prototype.replaceSync !== 'function')
		return;
	// A synthetic viewport must not count as an authored SVG ancestor.
	const wrapped = authoredGeometry !== null;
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
	const aliasFor = (name: string) => {
		let alias = 'data-remotion-authored-' + name;
		while (
			Array.from(svg.attributes).some(
				(original) => original.localName === alias,
			) ||
			svg.querySelector(`[*|${alias}]`) ||
			stylesheetText.includes(alias)
		)
			alias += '-';
		return alias;
	};

	const emptyAttribute = aliasFor('style-empty');
	const attributes = new Map<
		string,
		{alias: string; values: (string | null)[]}
	>();
	if (authoredStyles)
		attributes.set('style', {alias: aliasFor('style'), values: authoredStyles});
	if (authoredMedia)
		attributes.set('media', {alias: aliasFor('media'), values: authoredMedia});
	if (authoredGeometry) {
		const children = Array.from(svg.querySelectorAll('*'));
		for (const [name, value] of Object.entries(authoredGeometry)) {
			attributes.set(name, {
				alias: aliasFor(name),
				values: [value, ...children.map((child) => child.getAttribute(name))],
			});
		}
	}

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
				!text.includes('[') &&
				!text.includes('\\') &&
				!/:empty/i.test(text))
		)
			continue;
		// Constructed sheets discard @import and do not expose writable @scope selectors.
		if (hasExcludedSvgStyleAtRule(text)) continue;
		const sheet = new ownerWindow.CSSStyleSheet();
		sheet.replaceSync(text);
		let rewritten = false;
		const visit = (rules: CSSRuleList) => {
			for (const rule of rules) {
				if (rule instanceof ownerWindow.CSSStyleRule) {
					let selector = rule.selectorText.replace(
						attributeSelector,
						(
							match,
							prefix: string | undefined,
							name: string | undefined,
							empty: string | undefined,
						) => {
							if (empty && authoredEmpty) return `[${emptyAttribute}]`;
							const entry = name && attributes.get(name);
							return prefix !== undefined && entry
								? `[${prefix}${entry.alias}`
								: match;
						},
					);
					if (wrapped) {
						// Restrict SVG type selectors without adding specificity. Skip
						// attribute values, escaped characters and class or ID names.
						selector = selector.replace(
							/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|(^|[\s>+~,(])svg(?![\w-])/g,
							(match, prefix: string | undefined) =>
								prefix === undefined ? match : match + ':where(:not(:root))',
						);
					}

					if (selector !== rule.selectorText) {
						rule.selectorText = selector;
						rewritten = true;
					}
				}

				if ('cssRules' in rule) visit(rule.cssRules as CSSRuleList);
			}
		};

		visit(sheet.cssRules);
		if (rewritten) {
			style.textContent = Array.from(
				sheet.cssRules,
				(rule) => rule.cssText,
			).join('');
			changed = true;
		}
	}

	if (!changed) return;
	[svg, ...svg.querySelectorAll('*')].forEach((element, index) => {
		if (authoredEmpty?.[index]) element.setAttribute(emptyAttribute, '');
		for (const [name, {alias, values}] of attributes) {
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
