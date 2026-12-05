import {getFragmentTarget, getLocalSvgFragmentId} from './local-svg-fragment';
import {parseUrlFunction} from './mask-image';
import {withScaffoldVisible} from './with-scaffold-visible';

const computedStyleUrlPattern =
	/url\((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)\\])*)\)/gi;

// A template referenced by <use> inherits from the instance. Perturbing its
// original parent's inherited values distinguishes a locally styled node
// from one that merely has the same computed color as its original parent.
const alternatePaint = {
	color: 'magenta',
	fill: 'magenta',
	'fill-opacity': '0.37',
	'fill-rule': 'evenodd',
	stroke: 'magenta',
	'stroke-width': '7px',
	'stroke-opacity': '0.37',
	'stroke-linecap': 'round',
	'stroke-linejoin': 'round',
	'stroke-miterlimit': '7',
	'stroke-dasharray': '3px',
	'stroke-dashoffset': '5px',
	'clip-rule': 'evenodd',
	'text-anchor': 'middle',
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
	const parentValues = read(parent);
	try {
		for (const property of inheritedPaint)
			parent.style.setProperty(property, alternatePaint[property], 'important');
		const changed = read(parent);
		for (const [index, property] of inheritedPaint.entries()) {
			if (changed[index] === parentValues[index])
				parent.style.setProperty(property, 'initial', 'important');
		}

		return elements.map((element, index) => {
			const perturbed = read(element);
			return new Set(
				inheritedPaint.filter((_, i) => perturbed[i] === original[index][i]),
			);
		});
	} finally {
		if (originalStyle === null) parent.removeAttribute('style');
		else parent.setAttribute('style', originalStyle);
	}
};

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
		const fixedPaint = standaloneResource
			? null
			: getFixedTemplatePaint(source, originals);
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
			for (const property of inheritedPaint) {
				if (fixedPaint && !fixedPaint[index].has(property)) continue;
				copy.style.setProperty(
					property,
					rebaseUrls(paint.getPropertyValue(property)),
				);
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
				'mask-mode',
				'mask-composite',
				'mask-size',
				'mask-repeat',
				'mask-position',
				'mask-origin',
				'mask-clip',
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

			// Percentage bounds in user space resolve against the original SVG viewport.
			if (
				element instanceof SVGMaskElement &&
				element.maskUnits.animVal === SVGUnitTypes.SVG_UNIT_TYPE_USERSPACEONUSE
			) {
				for (const name of ['x', 'y', 'width', 'height'] as const) {
					const length = element[name].animVal;
					if (length.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE)
						copy.setAttribute(name, String(length.value));
				}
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
