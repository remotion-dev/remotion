import {getFragmentTarget, getLocalSvgFragmentId} from './local-svg-fragment';
import {parseUrlFunction} from './mask-image';
import {withScaffoldVisible} from './with-scaffold-visible';

const computedStyleUrlPattern =
	/url\((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)\\])*)\)/gi;

// Snapshot SVG presentation from the mounted tree: the serialized mask has neither its
// surrounding SVG ancestors nor the page stylesheets that supplied these values.
const cloneMaskResource = (source: SVGElement, resources: Set<SVGElement>) =>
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
		const inheritedPaint = [
			'color',
			'fill',
			'fill-opacity',
			'fill-rule',
			'stroke',
			'stroke-width',
			'stroke-opacity',
			'stroke-linecap',
			'stroke-linejoin',
			'stroke-miterlimit',
			'stroke-dasharray',
			'stroke-dashoffset',
			'clip-rule',
			'text-anchor',
			'font-family',
			'font-size',
			'font-style',
			'font-weight',
			'letter-spacing',
			'word-spacing',
			'color-interpolation',
			'color-interpolation-filters',
			'visibility',
			'shape-rendering',
			'paint-order',
		];
		for (let index = 0; index < originals.length; index++) {
			const element = originals[index];
			if (!(element instanceof SVGElement)) continue;
			const paint = getComputedStyle(element);
			const copy = copies[index] as SVGElement;
			const collectReference = (url: string) => {
				const id = getLocalSvgFragmentId(url, element);
				if (id === null) return url;
				const resource = getFragmentTarget(element, id);
				if (resource instanceof SVGElement && !source.contains(resource))
					resources.add(resource);
				return '#' + encodeURIComponent(id);
			};

			const rebaseUrls = (value: string) =>
				value.replace(computedStyleUrlPattern, (token) => {
					const url = parseUrlFunction(token);
					return url === null ? token : `url("${collectReference(url)}")`;
				});
			const href =
				element.getAttribute('href') ??
				element.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
			if (href) copy.setAttribute('href', collectReference(href));
			const parentPaint =
				(index === 0 && standaloneResource) || !element.parentElement
					? null
					: getComputedStyle(element.parentElement);
			for (const property of inheritedPaint) {
				const value = paint.getPropertyValue(property);
				// Preserve inheritance for templates whose paint comes from a <use> instance.
				if (
					value !== parentPaint?.getPropertyValue(property) ||
					value.includes('url(')
				)
					copy.style.setProperty(property, rebaseUrls(value));
			}

			for (const property of [
				'opacity',
				'stop-color',
				'stop-opacity',
				'flood-color',
				'flood-opacity',
				'mask-type',
				'filter',
				'clip-path',
				'mask-image',
				'marker-start',
				'marker-mid',
				'marker-end',
				'transform',
				'transform-origin',
				'transform-box',
				'translate',
				'rotate',
				'scale',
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
				'vector-effect',
				'display',
			]) {
				copy.style.setProperty(
					property,
					rebaseUrls(paint.getPropertyValue(property)),
				);
			}
		}

		return clone;
	});
export const appendMaskResources = (
	svg: SVGSVGElement,
	resources: Set<SVGElement>,
) => {
	if (!resources.size) return;
	const defs = svg.ownerDocument.createElementNS(svg.namespaceURI, 'defs');
	// Resolving href and paint URLs adds transitive dependencies to this same set.
	const copies = new Map<Element, SVGElement>();
	for (const resource of resources)
		copies.set(resource, cloneMaskResource(resource, resources));
	for (const [resource, copy] of copies) {
		let ancestor = resource.parentElement;
		while (ancestor && !copies.has(ancestor)) ancestor = ancestor.parentElement;
		if (!ancestor) defs.appendChild(copy);
	}

	svg.prepend(defs);
};
