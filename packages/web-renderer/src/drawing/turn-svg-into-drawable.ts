import {
	getEmbeddedFontStyleForSvg,
	insertFontStyleInSvg,
} from './embed-registered-fonts-in-svg';
import {preserveSvgAttributeSelectors} from './preserve-svg-style-selectors';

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

// WebKit serializes `border-radius` together with `corner-shape` as `corner`
// shorthands, which it cannot parse while `CSSCornersShorthandEnabled` is off.
// Returns the style attribute with the declarations that would get lost
// appended, or `null` if parsing the attribute again loses nothing.
const getRepairedStyle = (element: Element) => {
	const style = element.getAttribute('style');
	if (!style?.includes('corner') || !('style' in element)) return null;
	const declarations = element.style as CSSStyleDeclaration;
	const reparsed = element.ownerDocument.createElement('div').style;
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

const drawableBySvg = new WeakMap<
	SVGSVGElement,
	{
		fontStyleKey: string | null;
		serializedSvg: string;
		drawable: Promise<HTMLImageElement>;
	}
>();

export const turnSvgIntoDrawable = (
	svg: SVGSVGElement,
	fontSources: Parameters<typeof getEmbeddedFontStyleForSvg>[1],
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

	const textElements = getSvgTextElements(svg);
	const referencedTemplates = textElements.length
		? getReferencedTemplates(svg)
		: new Set<Element>();
	const textStyles = textElements.map((element) => {
		// Templates inherit font selection from each <use> instance.
		if (element.closest('defs, symbol')) return null;
		let ancestor: Element = element;
		while (ancestor !== svg) {
			if (referencedTemplates.has(ancestor)) return null;
			ancestor = ancestor.parentElement!;
		}

		const style = getComputedStyle(element);
		return textFontProperties.map((property) =>
			style.getPropertyValue(property),
		);
	});

	const embeddedFontStyle = getEmbeddedFontStyleForSvg(svg, fontSources);
	// Non-CSS style elements do not parse carried font rules. Clone sheets are detached.
	let fontStyleIndex = Array.from(svg.querySelectorAll('style'), (style) =>
		Boolean(style.sheet),
	).lastIndexOf(true);

	const authoredElements =
		textElements.length > 0 || needsExplicitDimensions
			? [svg, ...svg.querySelectorAll('*')]
			: null;
	const elementStylesBeforeSerialization =
		authoredElements?.map((element) => element.getAttribute('style')) ?? null;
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
	const styles = svg.querySelectorAll('style');
	const hasDisabledStyles = Array.from(styles).some(
		(style) => style.sheet?.disabled,
	);
	// External stylesheet rules disappear when the SVG becomes an image.
	// Preserve resolved font selection without mutating mounted text elements.
	const svgForSerialization =
		textStyles.length === 0 &&
		embeddedFontStyle === null &&
		!hasDisabledStyles &&
		!needsExplicitDimensions &&
		!hasRepairedStyles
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

	if (embeddedFontStyle) {
		const clonedStyles = svgForSerialization.querySelectorAll('style');
		for (const index of fontCarriers) {
			const carrier = styles[index];
			if (carrier?.sheet && !carrier.sheet.disabled) {
				clonedStyles[index].textContent =
					Array.from(carrier.sheet.cssRules, (rule) => rule.cssText).join('') ||
					'/* Empty stylesheet rules. */';
			}
		}
	}

	const authoredStyles =
		elementStylesBeforeSerialization ??
		(hasRepairedStyles ? cornerStylesBeforeSerialization : null);
	if (authoredStyles || authoredMedia || authoredEmpty)
		preserveSvgAttributeSelectors({
			svg: svgForSerialization,
			authoredStyles,
			authoredMedia,
			authoredEmpty,
			authoredWidths,
			authoredHeights,
			preserveMediaQueries: Boolean(resizedWithoutViewBox),
		});
	const serializedSvg = serializeSvg(svgForSerialization);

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

			markup = serializeSvg(svgForSerialization);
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
