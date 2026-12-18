import {turnSvgIntoDrawable} from './turn-svg-into-drawable';
import {withScaffoldVisible} from './with-scaffold-visible';

const cache = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// Only synthesize empty decorations. Never insert measurement nodes into
// the authored tree, where they could change :empty or sibling selectors.
export const hasGeneratedBoxes = (element: Element): boolean =>
	element instanceof HTMLDivElement &&
	!element.hasChildNodes() &&
	(getComputedStyle(element, '::before').content === '""' ||
		getComputedStyle(element, '::after').content === '""');

export const drawGeneratedBoxes = ({
	element,
	context,
	style,
	rect,
	scale,
}: {
	element: HTMLElement;
	context: OffscreenCanvasRenderingContext2D;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	scale: number;
}) => {
	const {width, height} = rect;
	const w = Math.ceil(width * scale);
	const h = Math.ceil(height * scale);
	if (!(w > 0 && h > 0) || w > 8192 || h > 8192 || w * h > 16777216) return;
	if (
		!['block', 'flex', 'inline-flex', 'inline-block', 'flow-root'].includes(
			style.display,
		) ||
		style.writingMode !== 'horizontal-tb'
	)
		return;
	const host = document.createElement('div');
	Object.assign(host.style, {
		position: 'relative',
		boxSizing: 'border-box',
		width: width + 'px',
		height: height + 'px',
		display: style.display,
		textAlign: style.textAlign,
		textAlignLast: style.textAlignLast,
		textIndent: style.textIndent,
		lineHeight: style.lineHeight,
		fontSize: style.fontSize,
		fontFamily: style.fontFamily,
		padding: style.padding,
		borderWidth: style.borderWidth,
		borderStyle: 'solid',
		borderColor: 'transparent',
		flexDirection: style.flexDirection,
		flexWrap: style.flexWrap,
		justifyContent: style.justifyContent,
		alignItems: style.alignItems,
		alignContent: style.alignContent,
		gap: style.gap,
		overflow: style.overflow,
		borderRadius: style.borderRadius,
		direction: style.direction,
	});
	// Read the generated styles synchronously before the renderer hides its
	// scaffold again. A live CSSStyleDeclaration would inherit hidden.
	const shown = withScaffoldVisible(element, () => {
		for (const selector of ['::before', '::after']) {
			const pseudo = getComputedStyle(element, selector);
			if (
				pseudo.content === 'none' ||
				pseudo.content === 'normal' ||
				pseudo.display === 'none'
			)
				continue;
			if (
				pseudo.content !== '""' ||
				Number(pseudo.zIndex) < 0 ||
				pseudo.backgroundImage !== 'none' ||
				pseudo.position === 'fixed' ||
				pseudo.position === 'sticky' ||
				pseudo.filter !== 'none' ||
				pseudo.clipPath !== 'none' ||
				(pseudo.maskImage && pseudo.maskImage !== 'none') ||
				pseudo.mixBlendMode !== 'normal' ||
				(pseudo.position === 'absolute' && style.position === 'static')
			)
				return;
			const box = document.createElement('div');
			// Computed width and height already include flex growth and shrinkage.
			box.style.flex = 'none';
			for (const property of [
				'display',
				'float',
				'clear',
				'position',
				'top',
				'left',
				'bottom',
				'right',
				'box-sizing',
				'width',
				'height',
				'max-width',
				'max-height',
				'min-width',
				'min-height',
				'aspect-ratio',
				'margin',
				'padding',
				'border-style',
				'border-width',
				'border-color',
				'border-radius',
				'background-color',
				'background-clip',
				'box-shadow',
				'opacity',
				'transform',
				'transform-origin',
				'translate',
				'rotate',
				'scale',
				'z-index',
				'order',
				'align-self',
				'vertical-align',
				'visibility',
			]) {
				box.style.setProperty(property, pseudo.getPropertyValue(property));
			}

			host.appendChild(box);
		}

		return host.hasChildNodes();
	});
	if (!shown) return;
	// Reuse unchanged decorations across frames without caching live styles.
	const key = JSON.stringify([w, h, host.outerHTML]);
	const entry = cache.get(element);
	if (entry?.key !== key) {
		const ns = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(ns, 'svg');
		svg.setAttribute('width', String(w));
		svg.setAttribute('height', String(h));
		svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

		const foreign = document.createElementNS(ns, 'foreignObject');
		foreign.setAttribute('width', String(width));
		foreign.setAttribute('height', String(height));
		foreign.setAttribute('transform', `scale(${w / width} ${h / height})`);
		foreign.appendChild(host);
		svg.appendChild(foreign);
		return turnSvgIntoDrawable(svg, new Set(), null).then((image) => {
			cache.set(element, {key, image});
			context.drawImage(image, rect.left, rect.top, width, height);
		});
	}

	context.drawImage(entry.image, rect.left, rect.top, width, height);
};
