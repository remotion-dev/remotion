import {getEmbeddedFontStyleForSpan} from '../embed-registered-fonts-in-svg';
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
	'tab-size',
	'text-align',
	'text-align-last',
	'text-combine-upright',
	'text-decoration-color',
	'text-decoration-line',
	'text-decoration-skip-ink',
	'text-decoration-style',
	'text-decoration-thickness',
	'text-indent',
	'text-orientation',
	'text-rendering',
	'text-transform',
	'text-shadow',
	'text-underline-offset',
	'text-underline-position',
	'unicode-bidi',
	'white-space',
	'word-break',
	'word-spacing',
	'writing-mode',
	'-webkit-text-fill-color',
	'-webkit-text-stroke',
] as const;

const images = new WeakMap<
	HTMLElement,
	{markup: string; image: HTMLImageElement}
>();
// Canvas fillText has no vertical shaping mode. Use the browser's CSS layout
// for the text alone, leaving the block background and transforms to the composer.
export const drawVerticalText = async ({
	block,
	span,
	parentRect,
	contextToDraw,
}: {
	block: HTMLElement;
	span: HTMLSpanElement;
	parentRect: DOMRect;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}): Promise<void> => {
	const style = getComputedStyle(block);
	const rect = block.getBoundingClientRect();
	const range = span.ownerDocument.createRange();
	range.selectNodeContents(span);
	const bounds = range.getBoundingClientRect();
	if (!bounds.width || !bounds.height) return;
	// Include glyph overhangs and shadows. Keep an integer image origin while
	// preserving the fractional position of the text within it.
	let bleed = 0;
	for (const shadow of parseTextShadow(style.textShadow)) {
		bleed = Math.max(
			bleed,
			Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY)) +
				2 * shadow.blurRadius,
		);
	}

	const pad = Math.ceil(
		parseFloat(style.fontSize) * 2 +
			bleed +
			parseFloat(style.webkitTextStrokeWidth || '0'),
	);
	const left = Math.floor(bounds.left - parentRect.left) - pad;
	const top = Math.floor(bounds.top - parentRect.top) - pad;
	const width = Math.ceil(bounds.width) + 2 * pad + 1;
	const height = Math.ceil(bounds.height) + 2 * pad + 1;
	const doc = span.ownerDocument;
	const svg = doc.createElementNS(svgNamespace, 'svg');
	svg.setAttribute('width', String(width));
	svg.setAttribute('height', String(height));
	const carrier = doc.createElementNS(svgNamespace, 'foreignObject');
	carrier.setAttribute('width', '100%');
	carrier.setAttribute('height', '100%');
	const textBlock = doc.createElement('div');
	const lang = block.closest('[lang]')?.getAttribute('lang');
	if (lang) textBlock.lang = lang;
	for (const property of textProperties)
		textBlock.style.setProperty(property, style.getPropertyValue(property));
	const x =
		rect.left +
		parseFloat(style.borderLeftWidth) +
		parseFloat(style.paddingLeft);
	const y =
		rect.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
	Object.assign(textBlock.style, {
		position: 'absolute',
		left: x - parentRect.x - left + 'px',
		top: y - parentRect.y - top + 'px',
		width:
			rect.right -
			x -
			parseFloat(style.borderRightWidth) -
			parseFloat(style.paddingRight) +
			'px',
		height:
			rect.bottom -
			y -
			parseFloat(style.borderBottomWidth) -
			parseFloat(style.paddingBottom) +
			'px',
	});
	textBlock.textContent = span.textContent;
	carrier.appendChild(textBlock);
	svg.appendChild(carrier);
	const fonts = getEmbeddedFontStyleForSpan(span);
	if (fonts) {
		const sheet = doc.createElementNS(svgNamespace, 'style');
		sheet.textContent = await fonts.css;
		svg.prepend(sheet);
	}

	const markup = new XMLSerializer().serializeToString(svg);
	const cached = images.get(block);
	let image = cached?.image;
	if (!image || cached?.markup !== markup) {
		image = new Image();
		// A blob URL with a foreignObject would taint the destination canvas.
		image.src = 'data:image/svg+xml,' + encodeURIComponent(markup);
		await image.decode();
		images.set(block, {markup, image});
	}

	contextToDraw.drawImage(image, left, top);
};
