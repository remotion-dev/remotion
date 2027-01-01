import {resolveLengthPercentage} from '../background-image-rect';
import {getWiderRectAndExpand} from '../clamp-rect-to-parent-bounds';
import {getEmbeddedFontStyleForSvg} from '../embed-registered-fonts-in-svg';
import {isReplacedElement} from '../has-transform';
import {hasStackingHintOrAnimation} from '../isolation';
import {getBoxContainment} from '../overflow-clip';
import {serializeSvg, xmlControls} from '../turn-svg-into-drawable';
import {withScaffoldVisible} from '../with-scaffold-visible';
import {hasClampedLines} from './has-clamped-lines';
import {parseTextShadow} from './parse-text-shadow';

const svgNamespace = 'http://www.w3.org/2000/svg';

const textProperties = [
	'color',
	'direction',
	'font-family',
	'font-feature-settings',
	'font-kerning',
	'font-optical-sizing',
	'font-size',
	'font-stretch',
	'font-style',
	'font-synthesis',
	'font-variant',
	'font-weight',
	'font-variation-settings',
	'hyphens',
	'letter-spacing',
	'line-break',
	'line-height',
	'overflow-wrap',
	'paint-order',
	'quotes',
	'ruby-align',
	'ruby-overhang',
	'ruby-position',
	'tab-size',
	'text-align',
	'text-align-last',
	'text-combine-upright',
	'text-decoration-color',
	'text-decoration-line',
	'text-decoration-skip-ink',
	'text-decoration-style',
	'text-decoration-thickness',
	'text-emphasis-color',
	'text-emphasis-position',
	'text-emphasis-style',
	'text-indent',
	'text-orientation',
	'text-rendering',
	'text-transform',
	'text-shadow',
	'text-underline-offset',
	'text-underline-position',
	'unicode-bidi',
	'white-space',
	'text-wrap-style',
	'word-break',
	'word-spacing',
	'writing-mode',
	'-webkit-text-fill-color',
	'-webkit-text-stroke',
] as const;

const copyTypography = (target: HTMLElement, style: CSSStyleDeclaration) => {
	for (const property of textProperties)
		target.style.setProperty(property, style.getPropertyValue(property));
};

const copyText = (target: HTMLElement, text: string) => {
	// XML cannot contain these controls, but a CSS escape can preserve
	// their advance without putting an illegal code unit in the markup.
	let start = 0;

	for (const match of text.matchAll(xmlControls)) {
		target.append(text.slice(start, match.index));
		const run = target.ownerDocument.createElement('span');
		run.className = 'xml-control';
		run.style.setProperty(
			'--control',
			'"\\' + match[0].charCodeAt(0).toString(16) + '"',
		);
		target.append(run);
		start = match.index + 1;
	}

	target.append(text.slice(start));
};

// A clipped fill is part of the inline formatting context. Keep the
// original box and its fragments together so the browser lays out glyphs,
// ellipses and the background against exactly the same line boxes.
const copyTextBackground = (
	target: HTMLElement,
	style: CSSStyleDeclaration,
) => {
	if (style.backgroundClip !== 'text') return false;
	if (
		style.backgroundImage !== 'none' &&
		(!/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(
			style.backgroundImage,
		) ||
			style.backgroundImage.includes('url('))
	)
		return false;
	for (const property of [
		'background-color',
		'background-image',
		'background-size',
		'background-position',
		'background-repeat',
		'background-origin',
		'background-clip',
		'background-blend-mode',
	]) {
		target.style.setProperty(property, style.getPropertyValue(property));
	}

	return true;
};

// Line breaks, quotations and ruby annotations affect the layout of adjacent runs.
const semanticRuns = new Set(['br', 'wbr', 'q', 'ruby', 'rt', 'rp']);

// Keep inline runs in one formatting context. Build new inert elements and
// leave replaced content, positioned descendants and effects to the walker.
const copyRuns = (
	source: HTMLElement,
	target: HTMLElement,
	horizontal: boolean,
): boolean => {
	for (const child of source.childNodes) {
		if (child instanceof Text) {
			copyText(target, child.data);
			continue;
		}

		if (child instanceof Comment) continue;
		if (!(child instanceof Element)) return false;
		const style = getComputedStyle(child);
		if (style.display === 'none') continue;
		const item =
			child instanceof HTMLLIElement &&
			(target instanceof HTMLUListElement ||
				target instanceof HTMLOListElement) &&
			style.display === 'list-item';
		// Preserve the live walker for custom counters, images and independently positioned items.
		if (
			item &&
			(getComputedStyle(child, '::marker').content !== 'normal' ||
				style.contentVisibility !== 'visible' ||
				style.offsetPath !== 'none' ||
				style.listStyleImage !== 'none' ||
				style.counterIncrement !== 'none' ||
				style.counterReset !== 'none' ||
				style.counterSet !== 'none' ||
				style.overflow !== 'visible' ||
				style.float !== 'none' ||
				style.transform !== 'none' ||
				style.translate !== 'none' ||
				style.rotate !== 'none' ||
				style.scale !== 'none')
		)
			return false;
		if (!(child instanceof HTMLElement) || isReplacedElement(child))
			return false;
		if (
			(!item &&
				style.display !== 'inline' &&
				!(child.localName === 'ruby' && style.display === 'ruby') &&
				!(child.localName === 'rt' && style.display === 'ruby-text')) ||
			style.position !== 'static' ||
			(style.backgroundImage !== 'none' && style.backgroundClip !== 'text') ||
			style.filter !== 'none' ||
			// Vertical runs rely on this capture even when an inline effect
			// cannot be reproduced. The word painter only handles horizontal text.
			(horizontal && style.backdropFilter && style.backdropFilter !== 'none') ||
			// The SVG clone drops view-transition names and their stacking contexts.
			(horizontal &&
				style.viewTransitionName &&
				style.viewTransitionName !== 'none') ||
			(horizontal && hasStackingHintOrAnimation(child, style)) ||
			style.mixBlendMode !== 'normal' ||
			style.maskImage !== 'none' ||
			style.clipPath !== 'none' ||
			style.boxShadow !== 'none'
		)
			return false;
		let tag =
			item || semanticRuns.has(child.localName) ? child.localName : 'span';
		if (tag === 'q') {
			const before = getComputedStyle(child, '::before').content;
			const after = getComputedStyle(child, '::after').content;
			if (before === 'none' && after === 'none') tag = 'span';
			else if (before !== 'open-quote' || after !== 'close-quote') return false;
		}

		const run = target.ownerDocument.createElement(tag);
		copyTypography(run, style);
		if (style.backgroundClip === 'text' && !copyTextBackground(run, style))
			return false;
		if (item && run instanceof HTMLLIElement) {
			run.style.alignContent = style.alignContent;
			run.style.listStyleType = style.listStyleType;
			run.style.listStylePosition = style.listStylePosition;
			run.style.boxSizing = style.boxSizing;
			run.style.width = style.width;
			run.style.height = style.height;
			if (child.hasAttribute('value')) run.value = child.value;
		}

		if (semanticRuns.has(child.localName)) run.style.display = style.display;
		if (child.localName === 'rt' || child.localName === 'ruby') {
			for (const property of [
				'transform',
				'transform-origin',
				'transform-box',
				'translate',
				'rotate',
				'scale',
			]) {
				run.style.setProperty(property, style.getPropertyValue(property));
			}
		}

		for (const property of [
			'vertical-align',
			'background-color',
			'background-clip',
			'box-decoration-break',
			'border-top',
			'border-right',
			'border-bottom',
			'border-left',
			'border-radius',
			'corner-shape',
			'isolation',
			'outline',
			'outline-offset',
			'margin',
			'padding',
			'opacity',
			'visibility',
		])
			run.style.setProperty(property, style.getPropertyValue(property));
		// An absolutely positioned clone cannot collapse its first margin.
		// The live list's measured origin already includes a collapsed margin.
		if (
			item &&
			!target.firstElementChild &&
			style.marginTop !== '0px' &&
			child.getBoundingClientRect().top === source.getBoundingClientRect().top
		)
			run.style.marginTop = '0';
		if (child.hasAttribute('lang')) run.lang = child.lang;
		if (!copyRuns(child, run, horizontal)) return false;
		target.append(run);
	}

	return true;
};

const getTextPadding = (style: CSSStyleDeclaration) => {
	let bleed = 0;
	for (const shadow of parseTextShadow(style.textShadow)) {
		bleed = Math.max(
			bleed,
			Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY)) +
				2 * shadow.blurRadius,
		);
	}

	const fontSize = parseFloat(style.fontSize);
	const length = (value: string) =>
		value.includes('(') || value.includes('%')
			? Math.abs(resolveLengthPercentage({value, percentageBasis: fontSize}))
			: Math.abs(parseFloat(value) || 0);
	const decoration =
		style.textDecorationLine === 'none'
			? 0
			: length(style.textUnderlineOffset) +
				3 * length(style.textDecorationThickness);
	return Math.ceil(
		fontSize * 2 +
			decoration +
			bleed +
			parseFloat(style.webkitTextStrokeWidth || '0'),
	);
};

const images = new WeakMap<
	HTMLElement,
	{markup: string; fontStyleKey: string | null; image: HTMLImageElement}
>();

// Reuse the result for earlier siblings within this composition pass.
// A new frame can change both float styles and sibling order.
const hasFloatingSiblingBefore = (
	node: Element,
	precedingFloats: WeakMap<Element, boolean>,
) => {
	for (
		let sibling = node.previousElementSibling;
		sibling;
		sibling = sibling.previousElementSibling
	) {
		if (getComputedStyle(sibling).float !== 'none') return true;
		for (const descendant of sibling.querySelectorAll('*')) {
			if (getComputedStyle(descendant).float !== 'none') return true;
		}

		const earlier = precedingFloats.get(sibling);
		if (earlier !== undefined) return earlier;
	}

	return false;
};

// A preceding float can shorten just the first few lines of a block.
// The isolated SVG has no such exclusion. Keep measuring the live text
// until we reach a formatting context that isolates it from outer floats.
const hasPrecedingFloat = (
	block: HTMLElement,
	root: Element,
	precedingFloats: WeakMap<Element, boolean>,
) => {
	for (
		let node: Element | null = block;
		node && node !== root;
		node = node.parentElement
	) {
		const style = getComputedStyle(node);
		if (
			style.display === 'flow-root' ||
			style.display.startsWith('inline-') ||
			style.position === 'absolute' ||
			style.position === 'fixed' ||
			style.float !== 'none'
		)
			break;
		const parent = node.parentElement;
		if (!parent) break;
		if (
			['flex', 'inline-flex', 'grid', 'inline-grid'].includes(
				getComputedStyle(parent).display,
			)
		)
			break;

		const found =
			precedingFloats.get(node) ??
			hasFloatingSiblingBefore(node, precedingFloats);
		precedingFloats.set(node, found);
		if (found) return true;
	}

	return false;
};

function* decoratingAncestors(block: HTMLElement, style: CSSStyleDeclaration) {
	let current = block;
	let currentStyle = style;
	while (current.parentElement) {
		if (
			['absolute', 'fixed'].includes(currentStyle.position) ||
			currentStyle.float !== 'none' ||
			['inline-block', 'inline-flex', 'inline-grid', 'inline-table'].includes(
				currentStyle.display,
			)
		)
			break;
		current = current.parentElement;
		currentStyle = getComputedStyle(current);
		if (currentStyle.textDecorationLine !== 'none') yield currentStyle;
	}
}

// Only inspect inline runs that copyRuns can reproduce. Block descendants
// decide independently when the walker reaches them.
export const hasTextAnnotations = (
	block: HTMLElement,
	style: CSSStyleDeclaration,
) => {
	if (style.textEmphasisStyle && style.textEmphasisStyle !== 'none')
		return true;
	for (const child of block.children) {
		if (
			child.localName === 'ruby' &&
			getComputedStyle(child).display !== 'none'
		)
			return true;
		if (!(child instanceof HTMLElement) || isReplacedElement(child)) continue;
		const childStyle = getComputedStyle(child);
		if (
			childStyle.display === 'inline' &&
			(childStyle.backgroundClip === 'text' ||
				hasTextAnnotations(child, childStyle))
		)
			return true;
	}

	return false;
};

// A rule can have a computed width even when the style suppresses it.
export const hasVisibleColumnRule = (style: CSSStyleDeclaration) =>
	style.columnRuleStyle !== 'none' &&
	style.columnRuleStyle !== 'hidden' &&
	parseFloat(style.columnRuleWidth) > 0;

export const hasUnderlineGaps = (
	block: HTMLElement,
	style: CSSStyleDeclaration,
) => {
	if (style.textDecorationSkipInk === 'none') return false;
	if (style.textDecorationLine.includes('underline')) return true;
	for (const ancestor of decoratingAncestors(block, style)) {
		if (ancestor.textDecorationLine.includes('underline')) return true;
	}

	return false;
};

// Canvas fillText lacks vertical shaping and glyph-aware underline gaps.
// Use the browser's CSS layout
// for the text alone, leaving the block background and transforms to the composer.
export const drawTextWithSvg = async ({
	layerOrigin = null,
	precedingFloats,
	rootElement,
	block,
	parentRect,
	contextToDraw,
	overflow,
	snapTranslation,
}: {
	layerOrigin?: {x: number; y: number} | null;
	snapTranslation: {dx: number; dy: number} | null;
	overflow: {
		context: OffscreenCanvasRenderingContext2D;
		left: number;
		top: number;
	} | null;
	block: HTMLElement;
	precedingFloats: WeakMap<Element, boolean>;
	rootElement: Element;
	parentRect: DOMRect;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}): Promise<boolean> => {
	const style = getComputedStyle(block);
	const horizontal = style.writingMode === 'horizontal-tb';
	// A block fragmented by an ancestor's columns has several independent
	// boxes. Laying it out at their union width would paint into the gutter.
	if (
		horizontal &&
		(block.getClientRects().length !== 1 ||
			hasPrecedingFloat(block, rootElement, precedingFloats))
	)
		return false;
	const rect = block.getBoundingClientRect();
	const range = block.ownerDocument.createRange();
	range.selectNodeContents(block);
	let bounds = range.getBoundingClientRect();
	if (!bounds.width || !bounds.height) return false;
	// Include glyph overhangs and shadows. Keep an integer image origin while
	// preserving the fractional position of the text within it.
	let pad = getTextPadding(style);
	// A column rule spans the column box even when the glyphs only
	// occupy a narrow strip around the center of a tall line.
	if (
		(style.columnCount !== 'auto' || style.columnWidth !== 'auto') &&
		hasVisibleColumnRule(style)
	) {
		bounds = getWiderRectAndExpand({firstRect: bounds, secondRect: rect});
		pad = Math.max(pad, Math.ceil(parseFloat(style.columnRuleWidth) / 2));
	}

	for (const run of block.querySelectorAll('*')) {
		const runStyle = getComputedStyle(run);
		if (runStyle.display === 'none') continue;
		const outline =
			parseFloat(runStyle.outlineWidth) + parseFloat(runStyle.outlineOffset);
		pad = Math.max(pad, getTextPadding(runStyle), Math.ceil(outline));
	}

	const doc = block.ownerDocument;
	const list =
		horizontal &&
		style.display === 'block' &&
		(block instanceof HTMLOListElement || block instanceof HTMLUListElement);
	if (
		list &&
		(style.counterReset !== 'none' ||
			style.counterSet !== 'none' ||
			style.counterIncrement !== 'none')
	)
		return false;
	// Buttons center their anonymous content box even when align-content
	// is normal. Preserve that layout, leaving the button paint to the caller.
	const button = block instanceof HTMLButtonElement;
	const textBlock = doc.createElement(list || button ? block.localName : 'div');
	if (button) {
		textBlock.style.appearance = 'none';
		textBlock.style.background = 'none';
	}

	if (list) {
		// Keep native numbering (including reversed lists and value resets).
		// The caller already placed the list at its measured margin offset.
		textBlock.style.margin = '0';
		if (
			block instanceof HTMLOListElement &&
			textBlock instanceof HTMLOListElement
		) {
			if (block.hasAttribute('start')) textBlock.start = block.start;
			textBlock.reversed = block.reversed;
		}

		// A range excludes outside markers. Include the list padding as well.
		bounds = getWiderRectAndExpand({firstRect: bounds, secondRect: rect});
	}

	const lang = block.closest('[lang]')?.getAttribute('lang');
	if (lang !== null && lang !== undefined) textBlock.lang = lang;
	copyTypography(textBlock, style);
	if (
		style.backgroundClip.includes('text') &&
		!copyTextBackground(textBlock, style)
	)
		return false;
	textBlock.style.alignContent = style.alignContent;
	if (hasClampedLines(block, style)) {
		textBlock.style.display = '-webkit-box';
		textBlock.style.webkitBoxOrient = 'vertical';
		textBlock.style.webkitLineClamp = style.webkitLineClamp;
	}

	// Direct text forms a single anonymous flex item. Let the browser place
	// it along the writing mode's axes within the measured content box.
	if (style.display === 'flex' || style.display === 'inline-flex') {
		Object.assign(textBlock.style, {
			display: 'flex',
			flexDirection: style.flexDirection,
			flexWrap: style.flexWrap,
			justifyContent: style.justifyContent,
			alignItems: style.alignItems,
		});
	}

	if (
		!withScaffoldVisible(block, () => {
			textBlock.style.visibility = getComputedStyle(block).visibility;
			return copyRuns(block, textBlock, horizontal);
		})
	)
		return false;
	for (const property of [
		'overflow-x',
		'overflow-y',
		'overflow-clip-margin',
		'text-overflow',
		'column-count',
		'column-width',
		'column-gap',
		'column-fill',
		'column-rule',
	])
		textBlock.style.setProperty(property, style.getPropertyValue(property));
	if (getBoxContainment(block, style) === 'paint')
		textBlock.style.contain = 'paint';

	// Overflow clips at the padding edge. Preserve padding inside the
	// measured box so wrapping and ellipsis still use the content width.
	textBlock.style.boxSizing = 'border-box';
	textBlock.style.padding = style.padding;
	// Resolve percentage radii against the original border box. Transparent
	// borders let the browser derive the inner curve without painting them twice.
	const applyClipGeometry = (target: HTMLElement) => {
		target.style.boxSizing = 'border-box';
		target.style.borderStyle = 'solid';
		target.style.borderColor = 'transparent';
		target.style.borderWidth = style.borderWidth;
		target.style.borderRadius = style.borderRadius;
	};

	applyClipGeometry(textBlock);
	// Decorations propagate through in-flow blocks but are not inherited
	// computed properties. Keep separate wrappers for separate decorating boxes.
	let outer = textBlock;
	for (const ancestor of decoratingAncestors(block, style)) {
		pad = Math.max(pad, getTextPadding(ancestor));
		const wrapper = doc.createElement('div');
		copyTypography(wrapper, ancestor);
		wrapper.append(outer);
		outer = wrapper;
	}

	// Gecko snaps the layer origin before applying the CSS translation.
	// Keep its fractional remainder inside the SVG so the canvas doesn't
	// interpolate an already rasterized glyph a second time.
	const translation = snapTranslation ? contextToDraw.getTransform() : null;
	const dx = translation ? translation.e - Math.round(translation.e) : 0;
	const dy = translation ? translation.f - Math.round(translation.f) : 0;
	// Place the SVG on the layer's layout grid before subtracting the
	// fractional bitmap cutout. Export scaling alone keeps the page grid.
	const matrix =
		layerOrigin && horizontal ? contextToDraw.getTransform() : null;
	const grid =
		matrix &&
		matrix.a === matrix.d &&
		matrix.a > 1 &&
		matrix.b === 0 &&
		matrix.c === 0 &&
		/Chrome\/|Chromium\//.test(navigator.userAgent)
			? layerOrigin
			: null;
	const localLeft = grid
		? Math.floor(bounds.left - grid.x) + grid.x - parentRect.left - pad
		: Math.floor(bounds.left - parentRect.left) - pad - dx;
	const top = grid
		? Math.floor(bounds.top - grid.y) + grid.y - parentRect.top - pad
		: Math.floor(bounds.top - parentRect.top) - pad - dy;
	const width = Math.ceil(bounds.width) + 2 * pad + 1;
	const height = Math.ceil(bounds.height) + 2 * pad + 1;
	const svg = doc.createElementNS(svgNamespace, 'svg');
	// Gecko positions sideways glyphs relative to the opacity group's
	// horizontal origin. Preserve that coordinate in the SVG and crop the
	// transparent prefix when drawing it back into the layer.
	const grouped = snapTranslation !== null && Number(style.opacity) < 1;
	const prefix = grouped
		? Math.max(0, Math.round(parentRect.x + localLeft))
		: 0;
	const inset =
		width + prefix <= 16384 && (width + prefix) * height <= 16_777_216
			? prefix
			: 0;
	const left = localLeft - inset;
	if (grouped) {
		// Blending against transparent black isolates the text without
		// applying the composer's group opacity twice.
		outer.style.mixBlendMode = 'multiply';
	}

	svg.setAttribute('width', String(width + inset));
	svg.setAttribute('height', String(height));
	const carrier = doc.createElementNS(svgNamespace, 'foreignObject');
	carrier.setAttribute('width', '100%');
	carrier.setAttribute('height', '100%');
	// Recover Gecko's 1/60px layout units after subtracting percentage
	// translations from floating-point client rect coordinates.
	const origin = (position: number, offset: number | undefined) =>
		offset === undefined
			? position
			: Math.round(Math.round((position - offset) * 60) / 60) + offset;
	// CSSOM can serialize 32.390625px as 32.3906px, losing a layout unit
	// when the SVG is parsed again. Custom properties keep the original
	// number tokens through serialization, including at a soft wrap.
	const size = (axis: 'width' | 'height') => {
		const value = rect[axis] + 'px';
		if (Number.isInteger(rect[axis])) return value;
		carrier.style.setProperty('--remotion-text-' + axis, value);
		return 'var(--remotion-text-' + axis + ')';
	};

	Object.assign(outer.style, {
		position: 'absolute',
		left: origin(rect.left, snapTranslation?.dx) - parentRect.x - left + 'px',
		top: origin(rect.top, snapTranslation?.dy) - parentRect.y - top + 'px',
		width: size('width'),
		height: size('height'),
	});
	if (outer !== textBlock) {
		textBlock.style.width = outer.style.width;
		textBlock.style.height = outer.style.height;
	}

	if (textBlock.querySelector('.xml-control')) {
		const sheet = doc.createElementNS(svgNamespace, 'style');
		sheet.textContent = '.xml-control::before {content:var(--control)}';
		svg.append(sheet);
	}

	// Scroll offsets are live DOM state and cannot be serialized. Move the
	// content inside a stationary padding-box clip, including negative RTL offsets.
	if (block.scrollLeft || block.scrollTop) {
		const viewport = doc.createElement('div');
		Object.assign(viewport.style, {
			position: 'absolute',
			overflow: 'hidden',
			left: outer.style.left,
			top: outer.style.top,
			width: outer.style.width,
			height: outer.style.height,
		});
		applyClipGeometry(viewport);
		textBlock.style.overflow = 'visible';
		outer.style.left =
			-block.scrollLeft - parseFloat(style.borderLeftWidth) + 'px';
		outer.style.top =
			-block.scrollTop - parseFloat(style.borderTopWidth) + 'px';
		viewport.append(outer);
		outer = viewport;
	}

	carrier.appendChild(outer);
	svg.appendChild(carrier);
	// Horizontal text can still use fillText with a document-only FontFace.
	// Avoid silently substituting another font in the isolated SVG.
	let missingFont = false;
	const fonts = withScaffoldVisible(block, () =>
		getEmbeddedFontStyleForSvg(
			svg,
			[block],
			horizontal
				? () => {
						missingFont = true;
					}
				: null,
		),
	);

	if (horizontal && missingFont) return false;
	const markup = serializeSvg(svg);
	const fontStyleKey = fonts?.cacheKey ?? null;
	const cached = images.get(block);
	let image = cached?.image;
	if (
		!image ||
		cached?.markup !== markup ||
		cached.fontStyleKey !== fontStyleKey
	) {
		if (fonts) {
			const sheet = doc.createElementNS(svgNamespace, 'style');
			const css = await fonts.css;
			if (horizontal && !css) return false;
			sheet.textContent = css;
			svg.prepend(sheet);
		}

		image = new Image();
		// A blob URL with a foreignObject would taint the destination canvas.
		// Slicing through an emoji can leave an isolated surrogate.
		// Blob converts it to the same replacement character as native text.
		const text = await new Blob([fonts ? serializeSvg(svg) : markup]).text();
		image.src = 'data:image/svg+xml,' + encodeURIComponent(text);
		try {
			await image.decode();
		} catch (error) {
			if (horizontal) return false;
			throw error;
		}

		images.set(block, {markup, fontStyleKey, image});
	}

	// The tint surface only covers the panel. Paint the rest of the
	// same text image outside its bounds so overhanging glyphs survive.
	if (overflow) {
		const {context} = overflow;
		// Shadow padding moves the foreground surface, but the text image
		// remains relative to the original panel.
		const {e, f} = contextToDraw.getTransform();
		context.save();
		try {
			context.resetTransform();
			const path = new Path2D();
			path.rect(0, 0, context.canvas.width, context.canvas.height);
			path.rect(
				overflow.left - e,
				overflow.top - f,
				contextToDraw.canvas.width,
				contextToDraw.canvas.height,
			);
			context.clip(path, 'evenodd');
			context.drawImage(image, overflow.left + left, overflow.top + top);
		} finally {
			context.restore();
		}
	}

	contextToDraw.drawImage(image, left, top);
	return true;
};
