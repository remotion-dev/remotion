import {splitAtTopLevel} from './background-image-rect';

export const svgVariablePattern = /var\(\s*(--[\w-]+)/g;
export type SvgTemplateStyle = {
	css: string;
	variables: Map<string, Set<string>>;
};

// Root-font, viewport and container units would resolve against the capture SVG.
export const sourceRelativeLength =
	/([+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?)(r(?:em|ex|ch|cap|ic|lh)|[sld]?v(?:w|h|min|max|i|b)|cq(?:w|h|i|b|min|max))(?![\w-])/i;

const templateStyleNames = (
	style: CSSStyleDeclaration,
	properties: ReadonlySet<string>,
) => {
	const names = Array.from(style).filter(
		(name) => properties.has(name) || name.startsWith('--'),
	);
	// CSSOM exposes empty longhands for marker: var(...). The shorthand still
	// contains the authored expression and must participate in URL discovery.
	if (style.getPropertyValue('marker').includes('var('))
		return [
			'marker',
			...names.filter(
				(name) =>
					name !== 'marker' &&
					(!name.startsWith('marker-') || style.getPropertyValue(name)),
			),
		];
	return names;
};

// The SVG image can cascade authored declarations on each <use> instance.
// Return null when copying a sheet would lose its source selector context.
export const captureSvgTemplateStyle = ({
	source,
	originals,
	copies,
	properties,
	rebaseUrls,
	resources,
	customProperties,
}: {
	source: SVGElement;
	originals: Element[];
	copies: Element[];
	properties: ReadonlySet<string>;
	rebaseUrls: (
		value: string,
		references: Set<SVGElement> | null,
		baseUrl: string | null,
	) => string;
	resources: Set<SVGElement>;
	customProperties: Set<string>;
}): SvgTemplateStyle | null => {
	const root = source.getRootNode();
	const view = source.ownerDocument.defaultView!;
	if (!(root instanceof Document || root instanceof ShadowRoot)) return null;

	for (const element of originals) {
		if (element.getAnimations().length) return null;
		for (const {name, value} of element.attributes)
			if (
				(name === 'style' || properties.has(name)) &&
				sourceRelativeLength.test(value)
			)
				return null;
	}

	const registered = new Set<string>();
	const references = new Set<SVGElement>();
	const variables = new Set<string>();
	const variableValues = new Map<string, Set<string>>();
	const snapshotValue = (
		property: string,
		value: string,
		baseUrl: string | null,
	) => {
		if (property.startsWith('--')) {
			// Only follow dependencies of a custom property once a template uses it.
			const rebased = rebaseUrls(value, null, baseUrl);
			const values = variableValues.get(property) ?? new Set<string>();
			values.add(rebased);
			variableValues.set(property, values);
			return rebased;
		}

		for (const match of value.matchAll(svgVariablePattern))
			variables.add(match[1]);
		return rebaseUrls(value, references, baseUrl);
	};

	const id = view.CSS.escape(source.id);
	const paths = new Map<Element, string>([[source, `#${id}`]]);
	for (const element of originals) {
		const path = paths.get(element)!;
		for (const [index, child] of Array.from(element.children).entries())
			paths.set(child, `${path} > :nth-child(${index + 1})`);
	}

	const declarations = source.ownerDocument.createElement('span').style;
	const readRules = (rules: CSSRuleList): string | null => {
		let css = '';
		for (const rule of rules) {
			if (rule instanceof CSSStyleRule) {
				// Nested selectors can match outside their parent's subject.
				if (rule.cssRules?.length) return null;
				const names = templateStyleNames(rule.style, properties);
				const reset = rule.style.getPropertyValue('all');
				if (!names.length && !reset) continue;
				const selectors: string[] = [];
				for (const selector of splitAtTopLevel(rule.selectorText, ',')) {
					if (root instanceof ShadowRoot && /:host|::slotted/.test(selector))
						return null;
					const subjects: string[] = [];
					for (const [i, original] of originals.entries()) {
						const matches = original.matches(selector);
						if (matches !== copies[i].matches(selector)) return null;
						if (matches) subjects.push(paths.get(original)!);
					}

					if (!subjects.length) continue;
					// :where targets the captured nodes, and :is retains the original
					// specificity even if the capture adds siblings or style attributes.
					const targets =
						subjects.length === originals.length
							? `#${id}, #${id} *`
							: subjects.join(',');
					selectors.push(`:is(*,${selector}):where(${targets})`);
				}

				if (!selectors.length) continue;
				if (reset) return null;
				declarations.cssText = '';
				for (const name of names) {
					const value = rule.style.getPropertyValue(name);
					if (!value || sourceRelativeLength.test(value)) return null;
					declarations.setProperty(
						name,
						snapshotValue(name, value, rule.parentStyleSheet?.href ?? null),
						rule.style.getPropertyPriority(name),
					);
				}

				css += `${selectors.join(',')}{${declarations.cssText}}\n`;
			} else if (
				rule instanceof CSSMediaRule ||
				rule instanceof CSSSupportsRule
			) {
				const active =
					rule instanceof CSSMediaRule
						? view.matchMedia(rule.conditionText).matches
						: view.CSS.supports(rule.conditionText);
				if (!active) continue;
				const nested = readRules(rule.cssRules);
				if (nested === null) return null;
				css += nested;
			} else if (
				view.CSSLayerBlockRule &&
				rule instanceof view.CSSLayerBlockRule
			) {
				const nested = readRules(rule.cssRules);
				if (nested === null) return null;
				css += `@layer ${rule.name}{${nested}}\n`;
			} else if (
				view.CSSLayerStatementRule &&
				rule instanceof view.CSSLayerStatementRule
			) {
				css += rule.cssText;
			} else if (view.CSSPropertyRule && rule instanceof view.CSSPropertyRule) {
				registered.add(rule.name);
			} else if (
				rule instanceof CSSImportRule ||
				('cssRules' in rule &&
					!(rule instanceof CSSKeyframesRule) &&
					!(rule instanceof CSSPageRule)) ||
				rule instanceof CSSNamespaceRule
			) {
				return null;
			}
		}

		return css;
	};

	let stylesheet = '';
	try {
		for (const sheet of [...root.styleSheets, ...root.adoptedStyleSheets]) {
			if (
				sheet.disabled ||
				(sheet.media.mediaText &&
					!view.matchMedia(sheet.media.mediaText).matches)
			)
				continue;
			const rules = readRules(sheet.cssRules);
			if (rules === null) return null;
			stylesheet += rules;
		}
	} catch (error) {
		// CSSOM access to a cross-origin stylesheet can be denied.
		if (
			error instanceof DOMException &&
			(error.name === 'SecurityError' || error.name === 'SyntaxError')
		)
			return null;
		throw error;
	}

	// Keep the template's markup and stylesheet expressions intact for each instance.
	for (const [index, element] of originals.entries()) {
		if (!(element instanceof SVGElement)) continue;
		const copy = copies[index] as SVGElement;
		for (const {name, value} of element.attributes) {
			if (!properties.has(name)) continue;
			const rebased = snapshotValue(name, value, null);
			if (rebased !== value) copy.setAttribute(name, rebased);
		}

		for (const name of templateStyleNames(element.style, properties)) {
			const value = element.style.getPropertyValue(name);
			const rebased = snapshotValue(name, value, null);
			if (rebased !== value)
				copy.style.setProperty(
					name,
					rebased,
					element.style.getPropertyPriority(name),
				);
		}
	}

	// Registered properties may have a typed initial value or disable inheritance.
	// Keep the mounted snapshot when a template actually consumes one.
	for (const variable of variables) {
		if (registered.has(variable)) return null;
		for (const value of variableValues.get(variable) ?? []) {
			for (const match of value.matchAll(svgVariablePattern))
				variables.add(match[1]);
		}
	}

	for (const reference of references) resources.add(reference);
	for (const variable of variables) customProperties.add(variable);
	return {css: stylesheet, variables: variableValues};
};
