import {splitAtTopLevel} from './background-image-rect';
import {preserves3d} from './isolation';
import {makeDOMMatrix} from './make-dom-matrix';
import {establishesFixedContainingBlock} from './overflow-clip';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';
import {withScaffoldVisible} from './with-scaffold-visible';

const cache = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// SVG image rasterization projects the boxes but can paint them in CSS
// stacking order even when they occupy different planes. Only reorder
// parallel planes with constant depth. Intersecting planes need splitting.
const planeDepth = (box: HTMLElement) => {
	const {transform, rotate, translate} = box.style;
	if (rotate && rotate !== 'none') return null;
	const matrix =
		transform === 'none' ? new DOMMatrix() : makeDOMMatrix(transform);
	if (
		matrix.m13 ||
		matrix.m23 ||
		matrix.m14 ||
		matrix.m24 ||
		matrix.m34 ||
		matrix.m44 !== 1 ||
		matrix.m33 !== 1
	)
		return null;
	const z = splitAtTopLevel(translate, ' ')[2];
	return matrix.m43 + (z ? parseFloat(z) : 0);
};

const collapsesTopMargin = (
	element: HTMLElement,
	style: CSSStyleDeclaration,
	pseudo: CSSStyleDeclaration,
) =>
	pseudo.display === 'block' &&
	style.display === 'block' &&
	style.position !== 'absolute' &&
	style.position !== 'fixed' &&
	style.float === 'none' &&
	style.paddingTop === '0px' &&
	style.borderTopWidth === '0px' &&
	['visible', 'clip'].includes(style.overflowY) &&
	!/(layout|paint|strict|content)/.test(style.contain) &&
	style.containerType === 'normal' &&
	style.contentVisibility === 'visible' &&
	style.columnCount === 'auto' &&
	style.columnWidth === 'auto' &&
	!/flex|grid/.test(
		element.parentElement
			? getComputedStyle(element.parentElement).display
			: '',
	);

// Only synthesize empty decorations. Never insert measurement nodes into
// the authored tree, where they could change :empty or sibling selectors.
export const hasGeneratedBoxes = (element: Element): boolean =>
	element instanceof HTMLDivElement &&
	!element.hasChildNodes() &&
	(getComputedStyle(element, '::before').content === '""' ||
		getComputedStyle(element, '::after').content === '""') &&
	getComputedStyle(element).contentVisibility !== 'hidden';

export const drawGeneratedBoxes = ({
	hostMatrix,
	element,
	context,
	style,
	rect,
	scale,
}: {
	hostMatrix: DOMMatrix;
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
	// The measured border box includes ancestor zoom. Recreate the original
	// CSS layout size and let the browser zoom its generated children once.
	const zoom = element.currentCSSZoom ?? 1;
	const host = document.createElement('div');
	Object.assign(host.style, {
		// Anchor the measured host so an in-flow child's margin cannot
		// move the containing block of an absolute sibling.
		position: 'absolute',
		top: 0,
		left: 0,
		zoom,
		boxSizing: 'border-box',
		width: width / zoom + 'px',
		height: height / zoom + 'px',
		display: style.display,
		textAlign: style.textAlign,
		textAlignLast: style.textAlignLast,
		textIndent: style.textIndent,
		lineHeight: style.lineHeight,
		fontSize: style.fontSize,
		fontFamily: style.fontFamily,
		fontWeight: style.fontWeight,
		fontStyle: style.fontStyle,
		fontStretch: style.fontStretch,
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
		columnCount: style.columnCount,
		columnWidth: style.columnWidth,
		columnGap: style.columnGap,
		columnFill: style.columnFill,
		columnRule: style.columnRule,
		overflow: style.overflow,
		contain: style.contain,
		transformStyle: preserves3d(element, style) ? 'preserve-3d' : 'flat',
		perspective: style.perspective,
		perspectiveOrigin: style.perspectiveOrigin,
		borderRadius: style.borderRadius,
		direction: style.direction,
	});
	host.style.setProperty(
		'overflow-clip-margin',
		style.getPropertyValue('overflow-clip-margin'),
	);
	// Read the generated styles synchronously before the renderer hides its
	// scaffold again. A live CSSStyleDeclaration would inherit hidden.
	let needsStrut = false;
	const shown = withScaffoldVisible(element, () => {
		let firstInFlow = true;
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
				(pseudo.position === 'absolute' &&
					style.position === 'static' &&
					!establishesFixedContainingBlock(element, style) &&
					style.transformStyle !== 'preserve-3d' &&
					style.contentVisibility !== 'auto')
			)
				return;
			if (pseudo.display.startsWith('inline') && pseudo.position !== 'absolute')
				needsStrut = true;
			const box = document.createElement('div');
			// Computed width and height already include flex growth and shrinkage.
			box.style.flex = 'none';
			for (const property of [
				'display',
				'zoom',
				'float',
				'clear',
				'column-span',
				'break-before',
				'break-after',
				'break-inside',
				'position',
				'clip',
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
				'outline-style',
				'outline-width',
				'outline-color',
				'outline-offset',
				'opacity',
				'transform',
				'transform-box',
				'transform-origin',
				'backface-visibility',
				'translate',
				'rotate',
				'scale',
				'z-index',
				'order',
				'align-self',
				'font-family',
				'font-size',
				'font-weight',
				'font-style',
				'font-stretch',
				'line-height',
				'vertical-align',
				'visibility',
			]) {
				box.style.setProperty(property, pseudo.getPropertyValue(property));
			}

			// A resolved pixel height already reflects the original constraints.
			// Resolving percentages again against our fixed-height host could turn
			// an indefinite containing block into a definite one.
			if (
				pseudo.height.endsWith('px') &&
				(pseudo.minHeight.includes('%') || pseudo.maxHeight.includes('%'))
			) {
				box.style.minHeight = '0px';
				box.style.maxHeight = 'none';
			}

			// SVG image rasterization can ignore backface-visibility. Keep the
			// hidden box in flow so its sibling still gets the same position.
			if (pseudo.backfaceVisibility === 'hidden') {
				const matrix =
					host.style.transformStyle === 'preserve-3d'
						? DOMMatrix.fromMatrix(hostMatrix)
						: new DOMMatrix();
				// Do not let the isolated SVG cull again using only the local rotation.
				box.style.backfaceVisibility = 'visible';
				if (pseudo.rotate && pseudo.rotate !== 'none')
					matrix.multiplySelf(makeDOMMatrix(`rotate(${pseudo.rotate})`));
				if (pseudo.scale && pseudo.scale !== 'none')
					matrix.multiplySelf(makeDOMMatrix(`scale(${pseudo.scale})`));
				if (pseudo.transform !== 'none')
					matrix.multiplySelf(makeDOMMatrix(pseudo.transform));
				if (matrix.inverse().m33 < 0) box.style.visibility = 'hidden';
			}

			if (pseudo.position !== 'absolute' && pseudo.float === 'none') {
				// A collapsed top margin has already moved the measured host.
				if (
					firstInFlow &&
					pseudo.marginTop !== '0px' &&
					collapsesTopMargin(element, style, pseudo)
				) {
					box.style.marginTop = '0px';
				}

				firstInFlow = false;
			}

			host.appendChild(box);
		}

		return host.hasChildNodes();
	});
	if (!shown) return;
	if (
		host.style.transformStyle === 'preserve-3d' &&
		host.childElementCount === 2 &&
		!/\b(paint|strict|content)\b/.test(style.contain)
	) {
		const [before, after] = Array.from(
			host.children as HTMLCollectionOf<HTMLElement>,
		);
		const a = planeDepth(before);
		const b = planeDepth(after);
		// At a fixed screen position the inverse matrix maps a unit of screen
		// depth to m33 units of local depth. A back-facing host reverses the order.
		const depthAxis = hostMatrix.inverse().m33;
		if (
			a !== null &&
			b !== null &&
			a !== b &&
			Number.isFinite(depthAxis) &&
			depthAxis !== 0
		) {
			for (const box of [before, after]) {
				if (box.style.position === 'static') {
					box.style.inset = 'auto';
					box.style.position = 'relative';
				}
			}

			const beforeInFront = (a - b) * depthAxis > 0;
			before.style.zIndex = beforeInFront ? '1' : '0';
			after.style.zIndex = beforeInFront ? '0' : '1';
		}
	}

	// When the host is rasterized as a texture, express its projected Z
	// displacement in host-local coordinates before flattening. For an
	// orthographic transform this is the inverse XY map times its Z column.
	if (
		host.style.transformStyle === 'preserve-3d' &&
		style.perspective === 'none' &&
		!hostMatrix.is2D &&
		hostMatrix.m14 === 0 &&
		hostMatrix.m24 === 0 &&
		hostMatrix.m34 === 0
	) {
		const {a, b, c, d, m31, m32} = hostMatrix;
		const det = a * d - b * c;
		if (Math.abs(det) > 1e-6 && (m31 || m32)) {
			const shear = new DOMMatrix();
			shear.m31 = (d * m31 - c * m32) / det;
			shear.m32 = (a * m32 - b * m31) / det;
			for (const child of Array.from(
				host.children as HTMLCollectionOf<HTMLElement>,
			)) {
				const {transform, translate} = child.style;
				// Translate precedes rotate, scale and transform. Keep percentage
				// offsets relative to the original transform-box.
				const [x, y, z] = splitAtTopLevel(translate, ' ');
				if (z) {
					const depth = parseFloat(z);
					child.style.translate = `calc(${x} + ${shear.m31 * depth}px) calc(${y} + ${shear.m32 * depth}px) ${z}`;
				}

				if (transform.startsWith('matrix3d('))
					child.style.transform = shear
						.multiply(makeDOMMatrix(transform))
						.toString();
			}
		}
	}

	// Reuse unchanged decorations across frames without caching live styles.
	const key = JSON.stringify([w, h, host.outerHTML]);
	const entry = cache.get(element);
	if (needsStrut || entry?.key !== key) {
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
		return turnSvgIntoDrawable(
			svg,
			needsStrut ? [element] : new Set(),
			null,
		).then((image) => {
			if (!needsStrut) cache.set(element, {key, image});
			context.drawImage(image, rect.left, rect.top, width, height);
		});
	}

	context.drawImage(entry.image, rect.left, rect.top, width, height);
};
