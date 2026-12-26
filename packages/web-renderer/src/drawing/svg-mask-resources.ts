import {getFragmentTarget, getLocalSvgFragmentId} from './local-svg-fragment';
import {parseUrlFunction} from './mask-image';
import {appendResourceDefs} from './native-mask-svg';
import {preserveSvgAttributeSelectors} from './preserve-svg-style-selectors';
import {
	getSvgImageDataUrl,
	type RasterImageLoaderState,
} from './raster-image-loader';
import {
	getActiveScopedIdMap,
	rewriteScopedCssText,
} from './scope-colliding-ids';
import {
	captureSvgTemplateStyle,
	sourceRelativeLength,
	svgVariablePattern,
	type SvgTemplateStyle,
} from './svg-template-css';
import {withScaffoldVisible} from './with-scaffold-visible';

const computedStyleUrlPattern =
	/url\((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)\\])*)\)/gi;

// Preserve quoted text, URLs and identifiers while converting CSS dimensions.
const variableTokens = new RegExp(
	[
		computedStyleUrlPattern.source,
		/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\//.source,
		sourceRelativeLength.source,
		/(?:--|#|-?[a-z_\u0080-\uFFFF]|\\.)(?:[\w\u0080-\uFFFF-]|\\.)*/.source,
	].join('|'),
	'gi',
);

// Unregistered custom properties retain their CSS tokens. Measure page-relative
// units beside the mounted instance, leaving em and percentages for the template.
const resolveUseVariableLengths = (use: SVGUseElement, value: string) => {
	if (!sourceRelativeLength.test(value)) return null;
	const probe = use.ownerDocument.createElementNS(
		'http://www.w3.org/2000/svg',
		'rect',
	);
	probe.style.cssText = 'all:initial!important;display:none!important';
	const scales = new Map<string, number>();
	try {
		const resolved = value.replace(
			variableTokens,
			(token, amount: string | undefined, unit: string | undefined) => {
				if (!unit || !amount || !CSS.supports('width', `100${unit}`))
					return token;
				if (!probe.parentNode) use.parentNode!.appendChild(probe);
				let scale = scales.get(unit);
				if (scale === undefined) {
					probe.style.setProperty('width', `100${unit}`, 'important');
					const {width} = getComputedStyle(probe);
					if (!width.endsWith('px')) return token;
					scale = parseFloat(width) / 100;
					scales.set(unit, scale);
				}

				return `${Number(amount) * scale}px`;
			},
		);
		return resolved === value ? null : resolved;
	} finally {
		probe.remove();
	}
};

// Compatibility path for stylesheets that cannot be replayed in the SVG.
// A template referenced by <use> inherits from the instance. Perturbing its
// original parent's inherited values distinguishes a locally styled node
// from one that merely has the same computed color as its original parent.
const alternatePaint = {
	color: 'magenta',
	fill: 'lime',
	'fill-opacity': '0.37',
	'fill-rule': 'evenodd',
	stroke: 'cyan',
	'marker-end': 'url(#remotion-marker-probe)',
	'marker-mid': 'url(#remotion-marker-probe)',
	'marker-start': 'url(#remotion-marker-probe)',
	'stroke-width': '7px',
	'stroke-opacity': '0.37',
	'stroke-linecap': 'round',
	'stroke-linejoin': 'round',
	'stroke-miterlimit': '7',
	'stroke-dasharray': '3px',
	'stroke-dashoffset': '5px',
	'clip-rule': 'evenodd',
	'text-anchor': 'middle',
	'dominant-baseline': 'central',
	'font-family': 'monospace',
	'font-size': '31px',
	'font-style': 'italic',
	'font-weight': '900',
	'font-stretch': 'condensed',
	'letter-spacing': '3px',
	'word-spacing': '3px',
	'color-interpolation': 'linearRGB',
	'color-interpolation-filters': 'sRGB',
	visibility: 'hidden',
	'shape-rendering': 'crispEdges',
	'paint-order': 'stroke fill markers',
};
const inheritedPaint = Object.keys(
	alternatePaint,
) as (keyof typeof alternatePaint)[];
const geometryProperties = [
	'd',
	'x',
	'y',
	'width',
	'height',
	'cx',
	'cy',
	'r',
	'rx',
	'ry',
];
const templateProperties = new Set<string>([
	...inheritedPaint,
	...geometryProperties,
	'marker',
]);
const getFixedTemplatePaint = (source: SVGElement, elements: Element[]) => {
	const parent = source.parentElement;
	if (!(parent instanceof SVGElement || parent instanceof HTMLElement))
		return null;
	const originalStyle = parent.getAttribute('style');
	const read = (node: Element) => {
		const style = getComputedStyle(node);
		return inheritedPaint.map((property) => style.getPropertyValue(property));
	};

	const original = elements.map(read);
	const originalParentFontSizes = elements.map((el) =>
		parseFloat(getComputedStyle(el.parentElement!).fontSize),
	);
	const parentValues = read(parent);
	try {
		for (const property of inheritedPaint)
			parent.style.setProperty(property, alternatePaint[property], 'important');
		const changed = read(parent);
		for (const [index, property] of inheritedPaint.entries()) {
			if (changed[index] === parentValues[index])
				parent.style.setProperty(property, 'initial', 'important');
		}

		const perturbed = elements.map(read);
		parent.style.setProperty('font-size', '43px', 'important');
		const resized = elements.map(read);
		parent.style.setProperty(
			'font-size',
			changed[inheritedPaint.indexOf('font-size')],
			'important',
		);
		parent.style.setProperty('color', 'rgb(1, 2, 3)', 'important');
		return elements.map((element, index) => {
			const next = read(element);
			const declarations = new Map<string, string>();
			for (const [i, property] of inheritedPaint.entries()) {
				if (
					(property === 'fill' || property === 'stroke') &&
					next[i] !== perturbed[index][i]
				) {
					declarations.set(property, 'currentColor');
				} else if (
					property !== 'font-size' &&
					resized[index][i] !== perturbed[index][i] &&
					/^[-.\d]+px$/.test(resized[index][i]) &&
					/^[-.\d]+px$/.test(perturbed[index][i])
				) {
					const font = inheritedPaint.indexOf('font-size');
					const before = parseFloat(perturbed[index][font]);
					const after = parseFloat(resized[index][font]);
					if (after !== before) {
						const size = parseFloat(perturbed[index][i]);
						const em =
							(parseFloat(resized[index][i]) - size) / (after - before);
						declarations.set(
							property,
							`calc(${em}em + ${size - em * before}px)`,
						);
					}
				} else if (
					property === 'font-size' &&
					perturbed[index][i] !== original[index][i]
				) {
					const before = originalParentFontSizes[index];
					const after = parseFloat(
						getComputedStyle(element.parentElement!).fontSize,
					);
					if (before !== after) {
						const size = parseFloat(original[index][i]);
						const em =
							(parseFloat(perturbed[index][i]) - size) / (after - before);
						const px = size - em * before;
						if (Math.abs(em - 1) > 0.00001 || Math.abs(px) > 0.00001)
							declarations.set(property, `calc(${em}em + ${px}px)`);
					}
				} else if (perturbed[index][i] === original[index][i]) {
					declarations.set(property, original[index][i]);
				}
			}

			return declarations;
		});
	} finally {
		if (originalStyle === null) parent.removeAttribute('style');
		else parent.setAttribute('style', originalStyle);
	}
};

const collectReference = (
	url: string,
	element: Element,
	resources: Set<SVGElement> | null,
) => {
	const id = getLocalSvgFragmentId(url, element);
	if (id === null) return url;
	if (resources) {
		const resource = getFragmentTarget(element, id);
		if (resource instanceof SVGElement) resources.add(resource);
	}

	return '#' + encodeURIComponent(id);
};

const rebaseUrls = (
	value: string,
	element: Element,
	resources: Set<SVGElement> | null,
	baseUrl: string | null,
) =>
	value.replace(computedStyleUrlPattern, (token) => {
		let url = parseUrlFunction(token);
		if (url === null) return token;
		if (baseUrl && !url.startsWith('#')) {
			try {
				url = new URL(url, baseUrl).href;
			} catch {
				return token;
			}
		}

		return `url("${collectReference(url, element, resources)}")`;
	});

const snapshotMaskStylesheet = (element: SVGStyleElement, copy: SVGElement) => {
	const {sheet} = element;
	if (!sheet) return;
	const view = element.ownerDocument.defaultView!;
	const media = sheet.media.mediaText;
	if (media || copy.hasAttribute('media'))
		copy.setAttribute(
			'media',
			!media || view.matchMedia(media).matches ? 'all' : 'not all',
		);
	const serialize = (rules: CSSRuleList) =>
		Array.from(rules, (rule) => rule.cssText).join('\n');
	let css = sheet.disabled ? '' : serialize(sheet.cssRules);
	if (css.includes('@media')) {
		// Edit a separate CSSOM so nested rules keep their selectors, layers and order.
		const document = element.ownerDocument.implementation.createHTMLDocument();
		const style = document.createElement('style');
		style.textContent = css;
		document.head.appendChild(style);
		const freezeMedia = (rules: CSSRuleList) => {
			for (const rule of rules) {
				if (rule instanceof view.CSSMediaRule) {
					rule.media.mediaText = view.matchMedia(rule.conditionText).matches
						? 'all'
						: 'not all';
				}

				if ('cssRules' in rule) freezeMedia(rule.cssRules as CSSRuleList);
			}
		};

		freezeMedia(style.sheet!.cssRules);
		css = serialize(style.sheet!.cssRules);
	}

	const scopedIdMap = getActiveScopedIdMap(element);
	if (scopedIdMap && css) {
		css = rewriteScopedCssText(css, element, scopedIdMap);
	}

	const text = element.textContent;
	copy.textContent = css || (text?.trim() ? '/* Empty stylesheet. */' : text);
};

// Snapshot SVG presentation from the mounted tree: the serialized mask has neither its
// surrounding SVG ancestors nor the page stylesheets that supplied these values.
const cloneMaskResource = ({
	source,
	resources,
	nodes,
	customProperties,
	templateStyles,
}: {
	source: SVGElement;
	resources: Set<SVGElement>;
	nodes: Map<SVGElement, SVGElement>;
	customProperties: Set<string>;
	templateStyles: Map<SVGElement, SvgTemplateStyle | null>;
}) =>
	withScaffoldVisible(source, () => {
		const clone = source.cloneNode(true) as SVGElement;
		const standaloneResource =
			source instanceof SVGMaskElement ||
			source instanceof SVGPatternElement ||
			source instanceof SVGMarkerElement ||
			source instanceof SVGFilterElement ||
			source instanceof SVGClipPathElement ||
			source instanceof SVGGradientElement;
		const originals = [source, ...source.querySelectorAll('*')];
		const copies = [clone, ...clone.querySelectorAll('*')];
		const templateStyle = standaloneResource
			? null
			: captureSvgTemplateStyle({
					source,
					originals,
					copies,
					properties: templateProperties,
					resources,
					customProperties,
					rebaseUrls: (value, references, baseUrl) =>
						rebaseUrls(value, source, references, baseUrl),
				});
		if (!standaloneResource) templateStyles.set(source, templateStyle);
		const fixedPaint =
			standaloneResource || templateStyle
				? null
				: getFixedTemplatePaint(source, originals);
		for (let index = 0; index < originals.length; index++) {
			const element = originals[index];
			if (!(element instanceof SVGElement)) continue;
			const paint = getComputedStyle(element);
			const copy = copies[index] as SVGElement;
			if (element instanceof SVGStyleElement)
				snapshotMaskStylesheet(element, copy);

			nodes.set(element, copy);
			const href =
				element.getAttribute('href') ??
				element.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
			if (href) {
				const reference = collectReference(href, element, resources);
				const isImage =
					element instanceof SVGImageElement ||
					element instanceof SVGFEImageElement;
				copy.setAttribute(
					'href',
					isImage && !reference.startsWith('#')
						? new URL(reference, element.baseURI).href
						: reference,
				);
			}

			const snapshotProperty = (property: string, value: string) => {
				const priority = element.style.getPropertyPriority(property);
				const authored =
					element.style.getPropertyValue(property) ||
					element.getAttribute(property);
				// A <use> instance supplies its own custom properties to its shadow tree.
				// Keep authored substitutions live in the isolated image document.
				const snapshot =
					fixedPaint && authored?.includes('var(') ? authored : value;
				if (snapshot === authored) {
					for (const match of snapshot.matchAll(svgVariablePattern))
						customProperties.add(match[1]);
				}

				copy.style.setProperty(
					property,
					rebaseUrls(snapshot, element, resources, null),
					priority,
				);
			};

			if (!templateStyle) {
				for (const property of inheritedPaint) {
					const value = fixedPaint
						? fixedPaint[index].get(property)
						: paint.getPropertyValue(property);
					if (value === undefined) continue;
					snapshotProperty(property, value);
				}
			}

			for (const property of [
				'opacity',
				'mix-blend-mode',
				'isolation',
				'stop-color',
				'stop-opacity',
				'flood-color',
				'flood-opacity',
				'mask-type',
				'filter',
				'clip-path',
				'mask-image',
				'mask-mode',
				'mask-composite',
				'mask-size',
				'mask-repeat',
				'mask-position',
				'mask-origin',
				'mask-clip',
				'transform',
				'transform-origin',
				'transform-box',
				'translate',
				'rotate',
				'scale',
				...(templateStyle ? [] : geometryProperties),
				'vector-effect',
				'display',
			]) {
				snapshotProperty(property, paint.getPropertyValue(property));
			}
		}

		return clone;
	});
const hasLocalVariable = (element: Element, name: string, value: string) => {
	const parent = element.parentElement;
	if (!(parent instanceof SVGElement || parent instanceof HTMLElement))
		return false;
	const original = parent.getAttribute('style');
	try {
		parent.style.setProperty(name, 'initial', 'important');
		return getComputedStyle(element).getPropertyValue(name) === value;
	} finally {
		if (original === null) parent.removeAttribute('style');
		else parent.setAttribute('style', original);
	}
};

export const appendMaskResources = async (
	svg: SVGSVGElement,
	resources: Set<SVGElement>,
	state: RasterImageLoaderState,
) => {
	if (!resources.size) return;
	// Clone each referenced root separately, including <use> templates nested
	// inside another resource, since their paint inherits from the instance.
	const copies = new Map<SVGElement, SVGElement>();
	const customProperties = new Set<string>();
	const templateStyles = new Map<SVGElement, SvgTemplateStyle | null>();
	const trees = new Map<SVGElement, Map<SVGElement, SVGElement>>();
	// A custom property on a <use> can reference another resource, whose
	// templates in turn can depend on more custom properties.
	do {
		for (const resource of resources) {
			if (copies.has(resource)) continue;
			const nodes = new Map<SVGElement, SVGElement>();
			copies.set(
				resource,
				cloneMaskResource({
					source: resource,
					resources,
					nodes,
					customProperties,
					templateStyles,
				}),
			);
			trees.set(resource, nodes);
		}

		for (const property of customProperties) {
			for (const [root, nodes] of trees) {
				const template = templateStyles.get(root);
				if (template) {
					for (const value of template.variables.get(property) ?? []) {
						rebaseUrls(value, root, resources, null);
						for (const match of value.matchAll(svgVariablePattern))
							customProperties.add(match[1]);
					}

					continue;
				}

				for (const [source, copy] of nodes) {
					const resolved =
						!templateStyles.has(root) && source instanceof SVGUseElement
							? resolveUseVariableLengths(
									source,
									getComputedStyle(source).getPropertyValue(property),
								)
							: null;
					let value = resolved ?? source.style.getPropertyValue(property);
					if (value) {
						for (const match of value.matchAll(svgVariablePattern))
							customProperties.add(match[1]);
					} else {
						value = getComputedStyle(source).getPropertyValue(property);
						if (!value) continue;
						const parent = source.parentElement;
						if (
							!(source === root && !templateStyles.has(root)) &&
							parent &&
							value === getComputedStyle(parent).getPropertyValue(property) &&
							!(
								templateStyles.has(root) &&
								hasLocalVariable(source, property, value)
							)
						)
							continue;
					}

					copy.style.setProperty(
						property,
						rebaseUrls(value, source, resources, null),
						source.style.getPropertyPriority(property),
					);
				}
			}
		}
	} while (copies.size < resources.size);

	const defsByViewport = new Map<SVGSVGElement | null, SVGDefsElement>();
	const orderedCopies = Array.from(copies).sort(([a], [b]) =>
		a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
	);
	for (const [resource, copy] of orderedCopies) {
		let ancestor = resource.parentElement;
		while (
			ancestor &&
			!(ancestor instanceof SVGElement && copies.has(ancestor))
		)
			ancestor = ancestor.parentElement;
		if (ancestor instanceof SVGElement) {
			trees.get(ancestor)!.get(resource)!.replaceWith(copy);
			continue;
		}

		const owner = resource.ownerSVGElement;
		let defs = defsByViewport.get(owner);
		if (!defs) {
			defs = svg.ownerDocument.createElementNS(
				'http://www.w3.org/2000/svg',
				'defs',
			);
			defsByViewport.set(owner, defs);
			appendResourceDefs(svg, defs, owner);
		}

		defs.append(copy);
	}

	for (const template of templateStyles.values()) {
		if (!template?.css) continue;
		const style = svg.ownerDocument.createElementNS(
			'http://www.w3.org/2000/svg',
			'style',
		);
		style.textContent = template.css;
		svg.appendChild(style);
	}

	if (svg.querySelector('style')) {
		const originals = new Map<SVGElement, Element>();
		for (const tree of trees.values()) {
			for (const [source, copy] of tree) originals.set(copy, source);
		}

		const elements = [svg, ...svg.querySelectorAll<SVGElement>('*')];
		preserveSvgAttributeSelectors({
			authoredGeometry: null,
			svg,
			authoredStyles: elements.map((el) =>
				(originals.get(el) ?? el).getAttribute('style'),
			),
			authoredMedia: elements.map((el) =>
				(originals.get(el) ?? el).getAttribute('media'),
			),
			authoredEmpty: null,
			authoredWidths: null,
			authoredHeights: null,
			preserveMediaQueries: false,
		});
	}

	const embed = (src: string) =>
		getSvgImageDataUrl({src, state, sourceProperty: 'mask-image'});
	const external = (src: string | null): src is string =>
		Boolean(src && !src.startsWith('#') && !src.startsWith('data:'));
	const pending: Promise<void>[] = [];
	for (const element of svg.querySelectorAll<SVGElement>('defs *')) {
		if (
			element instanceof SVGImageElement ||
			element instanceof SVGFEImageElement
		) {
			const src = element.getAttribute('href');
			if (external(src))
				pending.push(
					embed(src).then((url) => {
						element.setAttribute('href', url);
					}),
				);
		}

		const mask = element.style?.maskImage;
		if (!mask || mask === 'none') continue;
		const urls = new Map<string, Promise<string>>();
		for (const [token] of mask.matchAll(computedStyleUrlPattern)) {
			const src = parseUrlFunction(token);
			if (external(src) && !urls.has(token)) urls.set(token, embed(src));
		}

		if (urls.size)
			pending.push(
				Promise.all(
					Array.from(urls, async ([token, url]) => [token, await url] as const),
				).then((entries) => {
					const embedded = new Map(entries);
					element.style.setProperty(
						'mask-image',
						mask.replace(computedStyleUrlPattern, (token) =>
							embedded.has(token)
								? 'url("' + embedded.get(token) + '")'
								: token,
						),
						element.style.getPropertyPriority('mask-image'),
					);
				}),
			);
	}

	await Promise.all(pending);
};
