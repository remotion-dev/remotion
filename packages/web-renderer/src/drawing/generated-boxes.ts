import type {InternalState} from '../internal-state';
import {
	resolveLengthPercentage,
	splitAtTopLevel,
} from './background-image-rect';
import {drawPerspectiveFill} from './draw-perspective-fill';
import {supportsProjectedGroups} from './has-hard-image-edges';
import {isFlexOrGridContainer, preserves3d} from './isolation';
import {makeDOMMatrix} from './make-dom-matrix';
import {isPlainBox} from './opacity';
import {establishesFixedContainingBlock} from './overflow-clip';
import {drawPaddedDecorations, type DecorationFace} from './padded-decorations';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';
import {withScaffoldVisible} from './with-scaffold-visible';

// Only copy self-contained images into the isolated SVG. A mixed stack
// with a URL still needs external resource loading.
const hasSupportedBackground = (style: CSSStyleDeclaration) =>
	style.backgroundImage === 'none' ||
	(splitAtTopLevel(style.backgroundImage, ',').every(
		(layer) =>
			layer === 'none' ||
			/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/.test(layer),
	) &&
		!style.backgroundAttachment.includes('fixed'));

// Resolved content sizes exclude classic gutters and clamp at zero.
// Removing scrollbars to measure also changes intrinsic sizes. Instead,
// read the border-box corner without changing layout or creating a transform.
const scrollBoxSize = (element: HTMLElement, selector: string) => {
	const animation = element.animate(
		[{perspectiveOrigin: '-1px -1px'}, {perspectiveOrigin: '100% 100%'}],
		{pseudoElement: selector, duration: 1, fill: 'both'},
	);
	try {
		animation.pause();
		animation.currentTime = 0;
		const style = getComputedStyle(element, selector);
		if (style.perspectiveOrigin !== '-1px -1px') return null;
		animation.currentTime = 1;
		const corner = getComputedStyle(element, selector).perspectiveOrigin.split(
			' ',
		);
		if (!corner.every((v) => v.endsWith('px') && parseFloat(v) >= 0))
			return null;
		const [width, height] = corner.map(parseFloat);
		return {
			width: Math.max(
				0,
				width -
					parseFloat(style.paddingLeft) -
					parseFloat(style.paddingRight) -
					parseFloat(style.borderLeftWidth) -
					parseFloat(style.borderRightWidth),
			),
			height: Math.max(
				0,
				height -
					parseFloat(style.paddingTop) -
					parseFloat(style.paddingBottom) -
					parseFloat(style.borderTopWidth) -
					parseFloat(style.borderBottomWidth),
			),
		};
	} finally {
		animation.cancel();
	}
};

// Pseudo-elements do not expose clientWidth. Measure an empty scroll box
// in the source document because an SVG image can use classic scrollbars
// even when the document uses overlay scrollbars.
const copyScrollGeometry = (
	box: HTMLElement,
	pseudo: CSSStyleDeclaration,
	element: HTMLElement,
	selector: string,
) => {
	box.style.direction = pseudo.direction;
	box.style.writingMode = pseudo.writingMode;
	box.style.overflow = pseudo.overflow;
	box.style.scrollbarGutter = pseudo.scrollbarGutter;
	box.style.scrollbarWidth = pseudo.scrollbarWidth;
	if (
		pseudo.scrollbarWidth === 'none' ||
		(!/auto|scroll/.test(pseudo.overflow) &&
			!pseudo.scrollbarGutter.includes('stable'))
	)
		return;
	const probe = box.ownerDocument.createElement('div');
	probe.style.cssText =
		'all:initial;display:block;visibility:hidden;position:fixed;contain:strict;width:100px;height:100px';
	probe.style.direction = pseudo.direction;
	probe.style.writingMode = pseudo.writingMode;
	probe.style.overflow = pseudo.overflow;
	probe.style.scrollbarGutter = pseudo.scrollbarGutter;
	probe.style.scrollbarWidth = pseudo.scrollbarWidth;
	// Global ::-webkit-scrollbar rules style real elements but not the
	// generated box. Keep them off the measurement element, too.
	const host = box.ownerDocument.createElement('div');
	host.style.cssText =
		'all:initial;display:block;position:fixed;visibility:hidden;contain:strict;width:0;height:0';
	host.attachShadow({mode: 'closed'}).appendChild(probe);
	box.ownerDocument.body.appendChild(host);
	try {
		if (
			probe.clientWidth === probe.offsetWidth &&
			probe.clientHeight === probe.offsetHeight
		) {
			box.style.scrollbarWidth = 'none';
			return;
		}

		if (pseudo.boxSizing !== 'content-box') return false;
		const size = scrollBoxSize(element, selector);
		if (!size) return false;
		box.style.width = size.width + 'px';
		box.style.height = size.height + 'px';
		return true;
	} finally {
		host.remove();
	}
};

const cache = new WeakMap<Element, {key: string; image: HTMLImageElement}>();

// CSS applies the individual rotate and scale before the transform list.
// Leave translate separate so percentage offsets keep their reference box.
export const decorationTransform = ({
	rotate,
	scale,
	transform,
}: CSSStyleDeclaration) => {
	const matrix = new DOMMatrix();
	if (rotate && rotate !== 'none')
		matrix.multiplySelf(makeDOMMatrix(`rotate(${rotate})`));
	if (scale && scale !== 'none')
		matrix.multiplySelf(makeDOMMatrix(`scale(${scale})`));
	if (transform !== 'none') matrix.multiplySelf(makeDOMMatrix(transform));
	return matrix;
};

// SVG image rasterization projects the boxes but can paint them in CSS
// stacking order even when they occupy different planes. Only reorder
// parallel planes with constant depth. Intersecting planes need splitting.
const planeDepth = (box: HTMLElement) => {
	const {translate} = box.style;
	const matrix = decorationTransform(box.style);
	if (
		matrix.m13 ||
		matrix.m23 ||
		matrix.m14 ||
		matrix.m24 ||
		matrix.m34 ||
		matrix.m44 !== 1 ||
		matrix.m33 === 0
	)
		return null;
	const z = splitAtTopLevel(translate, ' ')[2];
	const [, , originZ = 0] = box.style.transformOrigin
		.split(' ')
		.map(parseFloat);
	return matrix.m43 + (z ? parseFloat(z) : 0) + originZ * (1 - matrix.m33);
};

const hasDefiniteFlexHeight = (
	element: HTMLElement,
	style: CSSStyleDeclaration,
): boolean => {
	const values = element.computedStyleMap?.();
	if (!values) {
		// CSSOM only exposes the used height. A content-sized column grows
		// with its gap, unlike an equally tall definite column.
		// A minimum or maximum can hide the change in intrinsic height.
		const limits = {minHeight: '0px', maxHeight: 'none'};
		const unclamp =
			style.maxHeight !== 'none' || !['auto', '0px'].includes(style.minHeight)
				? element.animate([limits, limits], {duration: Infinity})
				: null;
		try {
			const {height} = style;
			const rowGap = 'calc(' + style.rowGap + ' + 1px)';
			const probe = element.animate([{rowGap}, {rowGap}], {duration: Infinity});
			try {
				return style.height === height;
			} finally {
				probe.cancel();
			}
		} finally {
			unclamp?.cancel();
		}
	}

	const computedHeight = values.get('height')?.toString();
	// Intrinsic keywords depend on the content even when both insets are set.
	if (
		computedHeight &&
		/^(min-content|max-content|fit-content)$/.test(computedHeight)
	)
		return false;
	if (computedHeight !== 'auto') return true;
	if (style.position === 'absolute' || style.position === 'fixed')
		return (
			values.get('top')?.toString() !== 'auto' &&
			values.get('bottom')?.toString() !== 'auto'
		);
	let container = element.parentElement;
	while (container && getComputedStyle(container).display === 'contents')
		container = container.parentElement;
	if (!container) return false;
	const parent = getComputedStyle(container);
	if (
		parent.display.includes('flex') &&
		parent.flexDirection.startsWith('column')
	) {
		// Flex growth alone does not supply a definite main size when the
		// containing column is itself sized by its contents.
		return (
			style.flexBasis.endsWith('px') || hasDefiniteFlexHeight(container, parent)
		);
	}

	const alignment =
		style.alignSelf === 'auto' ? parent.alignItems : style.alignSelf;
	return (
		/flex|grid/.test(parent.display) &&
		(alignment === 'normal' || alignment === 'stretch')
	);
};

const allowsMarginCollapse = (style: CSSStyleDeclaration) =>
	style.display === 'block' &&
	style.paddingTop === '0px' &&
	style.borderTopWidth === '0px' &&
	['visible', 'clip'].includes(style.overflowY) &&
	!/(layout|paint|strict|content)/.test(style.contain) &&
	style.containerType === 'normal' &&
	style.contentVisibility === 'visible' &&
	style.columnCount === 'auto' &&
	style.columnWidth === 'auto';
const collapsesTopMargin = (
	element: HTMLElement,
	style: CSSStyleDeclaration,
	pseudo: CSSStyleDeclaration,
) =>
	['block', 'flow-root', 'flex', 'grid'].includes(pseudo.display) &&
	allowsMarginCollapse(style) &&
	style.position !== 'absolute' &&
	style.position !== 'fixed' &&
	style.float === 'none' &&
	!isFlexOrGridContainer(element.parentElement);

// Only synthesize empty decorations. Never insert measurement nodes into
// the authored tree, where they could change :empty or sibling selectors.
export const hasGeneratedBoxes = (element: Element): boolean =>
	element instanceof HTMLDivElement &&
	!element.hasChildNodes() &&
	(getComputedStyle(element, '::before').content === '""' ||
		getComputedStyle(element, '::after').content === '""') &&
	getComputedStyle(element).contentVisibility !== 'hidden';

// Computed pseudo styles expose a rounded matrix, with no Typed OM.
// Avoid accumulating serialization error when projecting a pure X/Y rotation.
const perspectiveTransform = (style: CSSStyleDeclaration) => {
	const matrix = decorationTransform(style);
	if (
		matrix.m14 ||
		matrix.m24 ||
		matrix.m34 ||
		matrix.m44 !== 1 ||
		matrix.m12 ||
		matrix.m21 ||
		matrix.m43 ||
		style.scale !== 'none'
	)
		return matrix;
	const horizontal =
		matrix.m22 === 1 &&
		matrix.m11 === matrix.m33 &&
		matrix.m13 === -matrix.m31 &&
		!matrix.m23 &&
		!matrix.m32;
	const vertical =
		matrix.m11 === 1 &&
		matrix.m22 === matrix.m33 &&
		matrix.m23 === -matrix.m32 &&
		!matrix.m13 &&
		!matrix.m31;
	if (!horizontal && !vertical) return matrix;
	const sine = horizontal ? -matrix.m13 : matrix.m23;
	const cosine = matrix.m33;
	// Recover a whole-degree rotation only when both coefficients
	// round back to precisely the computed CSS matrix.
	const angle = Math.round((Math.atan2(sine, cosine) * 180) / Math.PI);
	const rotation = new DOMMatrix().rotate(
		horizontal ? 0 : angle,
		horizontal ? angle : 0,
		0,
	);
	if (
		Number(rotation.m33.toPrecision(6)) !== cosine ||
		Number((horizontal ? -rotation.m13 : rotation.m23).toPrecision(6)) !== sine
	)
		return matrix;
	rotation.e = matrix.e;
	rotation.f = matrix.f;
	return rotation;
};

const projectedDecoration = (
	style: CSSStyleDeclaration,
	pseudo: CSSStyleDeclaration,
) => {
	if (
		style.perspective === 'none' ||
		pseudo.position !== 'absolute' ||
		pseudo.offsetPath !== 'none'
	)
		return null;
	const [px, py] = style.perspectiveOrigin.split(' ').map(parseFloat);
	const [ox, oy, oz = 0] = pseudo.transformOrigin.split(' ').map(parseFloat);
	const x =
		parseFloat(style.borderLeftWidth) +
		parseFloat(pseudo.left) +
		parseFloat(pseudo.marginLeft) +
		ox;
	const y =
		parseFloat(style.borderTopWidth) +
		parseFloat(pseudo.top) +
		parseFloat(pseudo.marginTop) +
		oy;
	if (![px, py, x, y].every(Number.isFinite)) return null;
	const [tx, ty, tz] = splitAtTopLevel(pseudo.translate, ' ');
	const dx =
		tx === 'none'
			? 0
			: resolveLengthPercentage({
					value: tx,
					percentageBasis: parseFloat(pseudo.width),
				});
	const dy = ty
		? resolveLengthPercentage({
				value: ty,
				percentageBasis: parseFloat(pseudo.height),
			})
		: 0;
	const dz = tz ? parseFloat(tz) : 0;
	return new DOMMatrix()
		.translate(px, py)
		.multiply(makeDOMMatrix(`perspective(${style.perspective})`))
		.translate(x - px + dx, y - py + dy, oz + dz)
		.multiply(perspectiveTransform(pseudo))
		.translate(-ox, -oy, -oz);
};

const hasPaintContainment = (style: CSSStyleDeclaration) =>
	/\b(paint|strict|content)\b/.test(style.contain);

// A max-height can leave in-flow flex items below the measured box.
// The generated image and any enclosing layer must reserve the same ink.
export const getGeneratedOverflow = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	style.display.includes('flex') &&
	style.overflowY === 'visible' &&
	style.maxHeight !== 'none' &&
	!hasPaintContainment(style)
		? Math.max(0, element.scrollHeight - element.clientHeight) *
			(element.currentCSSZoom ?? 1)
		: 0;

export const drawGeneratedBoxes = async ({
	paintInsetOutline,
	generatedOpacity,
	projectedFill,
	parentRect,
	hostMatrix,
	element,
	context,
	style,
	rect,
	layoutRect,
	scale,
}: {
	paintInsetOutline: boolean;
	generatedOpacity: InternalState['generatedOpacity'];
	hostMatrix: DOMMatrix;
	projectedFill: InternalState['projectedFill'];
	parentRect: DOMRect;
	element: HTMLElement;
	context: OffscreenCanvasRenderingContext2D;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	layoutRect: DOMRect;
	scale: number;
}) => {
	const {width, height} = rect;
	const w = Math.ceil(width * scale);
	const containsPaint = hasPaintContainment(style);
	const paintHeight = height + getGeneratedOverflow(element, style);
	const h = Math.ceil(paintHeight * scale);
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
		width: layoutRect.width / zoom + 'px',
		height: layoutRect.height / zoom + 'px',
		display: style.display,
		textAlign: style.textAlign,
		textAlignLast: style.textAlignLast,
		textIndent: style.textIndent,
		whiteSpace: style.whiteSpace,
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
		rowGap: style.rowGap,
		columnCount: style.columnCount,
		columnWidth: style.columnWidth,
		columnGap: style.columnGap,
		columnFill: style.columnFill,
		columnRule: style.columnRule,
		overflow: style.overflow,
		scrollbarGutter: style.scrollbarGutter,
		// An SVG image can paint scrollbar tracks even when the source
		// uses overlay scrollbars or has explicitly hidden them.
		scrollbarWidth:
			/auto|scroll/.test(style.overflow) &&
			element.offsetWidth - element.clientWidth ===
				parseFloat(style.borderLeftWidth) +
					parseFloat(style.borderRightWidth) &&
			element.offsetHeight - element.clientHeight ===
				parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)
				? 'none'
				: style.scrollbarWidth,
		contain: style.contain,
		transformStyle: preserves3d(element, style) ? 'preserve-3d' : 'flat',
		perspective: style.perspective,
		perspectiveOrigin: style.perspectiveOrigin,
		borderRadius: style.borderRadius,
		direction: style.direction,
	});
	host.style.setProperty(
		'corner-shape',
		style.getPropertyValue('corner-shape'),
	);
	// A content-sized column flex container resolves a cyclic percentage
	// against zero. Its measured replica has a definite height.
	if (
		style.display.includes('flex') &&
		style.flexDirection.startsWith('column') &&
		style.rowGap.includes('%') &&
		!hasDefiniteFlexHeight(element, style)
	) {
		host.style.rowGap =
			resolveLengthPercentage({value: style.rowGap, percentageBasis: 0}) + 'px';
	}

	host.style.setProperty(
		'overflow-clip-margin',
		style.getPropertyValue('overflow-clip-margin'),
	);
	// Read the generated styles synchronously before the renderer hides its
	// scaffold again. A live CSSStyleDeclaration would inherit hidden.
	let needsStrut = false;
	const faces = new Map<HTMLElement, DecorationFace>();
	const padded =
		style.perspective !== 'none' &&
		/Chrome\//.test(navigator.userAgent) &&
		!supportsProjectedGroups(navigator.userAgent);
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
				!hasSupportedBackground(pseudo) ||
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
				'shape-outside',
				'shape-margin',
				'shape-image-threshold',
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
				'corner-shape',
				'color',
				'background-color',
				'background-image',
				'background-size',
				'background-position',
				'background-repeat',
				'background-origin',
				'background-blend-mode',
				'background-clip',
				'box-shadow',
				'outline-style',
				'outline-width',
				'outline-color',
				'outline-offset',
				'opacity',
				'transform',
				'offset-path',
				'offset-distance',
				'offset-position',
				'offset-anchor',
				'offset-rotate',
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

			// Scrollbars affect the painting area even with the default attachment.
			let classicContentBox = false;
			if (pseudo.backgroundImage !== 'none') {
				if (pseudo.backgroundAttachment.includes('local'))
					box.style.backgroundAttachment = pseudo.backgroundAttachment;
				classicContentBox = Boolean(
					copyScrollGeometry(box, pseudo, element, selector),
				);
			}

			// Flex lines are collected before shrinking. A replacement frozen at
			// its used width can fit on the previous line even though the original
			// item wrapped. Measure the unshrunk size without rewriting selectors.
			if (
				style.display.includes('flex') &&
				style.flexWrap !== 'nowrap' &&
				pseudo.position !== 'absolute' &&
				Number(pseudo.flexShrink) > 0
			) {
				const axis = style.flexDirection.startsWith('column')
					? 'height'
					: 'width';
				const used = parseFloat(box.style[axis]);
				const shrink = pseudo.flexShrink;
				const frame = {
					flexShrink: '0',
					flexGrow: '0',
				};
				const animation = element.animate([frame, frame], {
					pseudoElement: selector,
					duration: Infinity,
				});
				try {
					const size = classicContentBox
						? scrollBoxSize(element, selector)
						: null;
					const basis =
						size?.[axis] ??
						parseFloat(getComputedStyle(element, selector)[axis]);
					if (basis > used) box.style.flex = '0 ' + shrink + ' ' + basis + 'px';
				} finally {
					animation.cancel();
				}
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
			const cull = pseudo.backfaceVisibility === 'hidden';
			if (cull || padded) {
				const matrix =
					host.style.transformStyle === 'preserve-3d'
						? DOMMatrix.fromMatrix(hostMatrix)
						: new DOMMatrix();
				const projection = projectedDecoration(style, pseudo);
				if (projection) {
					// The paint rect is local to the current cutout. Projected faces
					// use composition coordinates until the final layer draw.
					matrix
						.translateSelf(rect.x + parentRect.x, rect.y + parentRect.y)
						.scaleSelf(zoom, zoom, zoom)
						.multiplySelf(projection);
				} else if (cull) matrix.multiplySelf(decorationTransform(pseudo));
				if (cull) {
					box.style.backfaceVisibility = 'visible';
					if (matrix.inverse().m33 < 0) box.style.visibility = 'hidden';
				}

				if (
					projection &&
					hostMatrix.isIdentity &&
					zoom === 1 &&
					pseudo.zoom === '1' &&
					host.style.transformStyle === 'preserve-3d' &&
					style.overflow === 'visible' &&
					pseudo.opacity === '1' &&
					pseudo.clip === 'auto' &&
					pseudo.padding === '0px' &&
					box.style.visibility === 'visible' &&
					pseudo.backgroundColor.startsWith('rgb(') &&
					isPlainBox(element, pseudo) &&
					context.filter === 'none' &&
					/Chrome\//.test(navigator.userAgent) &&
					(!padded || scale === 1)
				) {
					faces.set(box, {
						matrix,
						dimensions: new DOMRect(
							0,
							0,
							parseFloat(pseudo.width),
							parseFloat(pseudo.height),
						),
						color: pseudo.backgroundColor,
					});
				}
			}

			if (pseudo.position !== 'absolute' && pseudo.float === 'none') {
				// The measured host has already moved by the collapsed margins.
				// An empty zero-height block also joins its bottom margin and the
				// following sibling's top margin to that same chain.
				firstInFlow = firstInFlow && collapsesTopMargin(element, style, pseudo);
				if (firstInFlow) {
					box.style.marginTop = '0px';
					firstInFlow =
						allowsMarginCollapse(pseudo) &&
						pseudo.height === '0px' &&
						(pseudo.minHeight === '0px' || pseudo.minHeight === 'auto') &&
						pseudo.paddingBottom === '0px' &&
						pseudo.borderBottomWidth === '0px';
					if (firstInFlow) box.style.marginBottom = '0px';
				}
			}

			host.appendChild(box);
		}

		return host.hasChildNodes();
	});
	if (!shown) return;

	if (!containsPaint && host.childElementCount === 1 && faces.size === 1) {
		const [face] = faces.values();
		const group =
			generatedOpacity?.host === element &&
			isPlainBox(element, style) &&
			style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
			style.opacity === '1' &&
			style.mixBlendMode === 'normal' &&
			style.filter === 'none' &&
			style.maskImage === 'none'
				? generatedOpacity
				: null;
		const paint = (opacity: number) => {
			if (!padded)
				return drawPerspectiveFill({
					panels: null,
					projectedFill,
					context,
					parentRect,
					scale,
					in3DGroup: true,
					...face,
					opacity,
				});
			const previous = context.globalAlpha;
			try {
				context.globalAlpha *= Math.floor(opacity * 255) / 255;
				return drawPaddedDecorations(context, [face], parentRect);
			} finally {
				context.globalAlpha = previous;
			}
		};

		if (group && (await paint(group.value))) {
			group.applied = true;
			return;
		}

		if (await paint(1)) return;
	}

	if (
		host.style.transformStyle === 'preserve-3d' &&
		host.childElementCount === 2 &&
		!containsPaint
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
			const beforeFace = faces.get(before);
			const afterFace = faces.get(after);
			if (
				padded &&
				beforeFace &&
				afterFace &&
				drawPaddedDecorations(
					context,
					beforeInFront ? [afterFace, beforeFace] : [beforeFace, afterFace],
					parentRect,
				)
			)
				return;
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
				const {translate} = child.style;
				// Translate precedes rotate, scale and transform. Keep percentage
				// offsets relative to the original transform-box.
				const [x, y, z] = splitAtTopLevel(translate, ' ');
				if (z) {
					const depth = parseFloat(z);
					child.style.translate = `calc(${x} + ${shear.m31 * depth}px) calc(${y} + ${shear.m32 * depth}px) ${z}`;
				}

				const local = decorationTransform(child.style);
				if (!local.is2D) {
					child.style.rotate = 'none';
					child.style.scale = 'none';
					// CSS reapplies the transform about the authored origin.
					// Include its Z translation before projecting depth into X and Y.
					const [, , originZ = 0] = child.style.transformOrigin
						.split(' ')
						.map(parseFloat);
					const projection = originZ
						? new DOMMatrix()
								.translate(0, 0, -originZ)
								.multiply(shear)
								.translate(0, 0, originZ)
						: shear;
					child.style.transform = projection.multiply(local).toString();
				}
			}
		}
	}

	// Move the whole scrollable contents under a stationary clip. Giving
	// individual children a translate would promote static decorations
	// into the same stacking phase as positioned decorations.
	const {scrollLeft, scrollTop} = element;
	let viewport = host;
	if (scrollLeft || scrollTop) {
		viewport = host.cloneNode(false) as HTMLDivElement;
		viewport.style.perspective = 'none';
		host.style.zoom = '1';
		host.style.overflow = 'visible';
		// Only the stationary viewport should clip scrolled paint.
		host.style.contain =
			style.contain === 'strict'
				? 'size layout style'
				: style.contain === 'content'
					? 'layout style'
					: style.contain.replace(/\bpaint\b/, '').trim() || 'none';
		host.style.left = -scrollLeft - parseFloat(style.borderLeftWidth) + 'px';
		host.style.top = -scrollTop - parseFloat(style.borderTopWidth) + 'px';
		viewport.appendChild(host);
	}

	// Paint an inset outline in the replica so the browser can place it
	// above normal flow and below positioned decorations.
	if (paintInsetOutline) {
		viewport.style.outline = style.outline;
		viewport.style.outlineOffset = style.outlineOffset;
	}

	// A custom scrollbar can reserve space even on overlay-scrollbar systems.
	// Carry its width into the isolated document so flex items see the same gutter.
	if (
		style.getPropertyValue('scrollbar-gutter').includes('stable') &&
		style.scrollbarWidth === 'auto' &&
		CSS.supports('selector(::-webkit-scrollbar)')
	) {
		const scrollbar = getComputedStyle(element, '::-webkit-scrollbar');
		if (/^\d+(?:\.\d+)?px$/.test(scrollbar.width)) {
			viewport.className = 'generated-viewport';
			const sheet = document.createElement('style');
			sheet.textContent =
				'.generated-viewport::-webkit-scrollbar {width: ' +
				scrollbar.width +
				'}';
			viewport.appendChild(sheet);
		}
	}

	// Reuse unchanged decorations across frames without caching live styles.
	const key = JSON.stringify([w, h, viewport.outerHTML]);
	const entry = cache.get(element);
	if (needsStrut || entry?.key !== key) {
		const ns = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(ns, 'svg');
		svg.setAttribute('width', String(w));
		svg.setAttribute('height', String(h));
		svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

		const foreign = document.createElementNS(ns, 'foreignObject');
		foreign.setAttribute('width', String(width));
		foreign.setAttribute('height', String(paintHeight));
		foreign.setAttribute('transform', `scale(${w / width} ${h / paintHeight})`);
		foreign.appendChild(viewport);
		svg.appendChild(foreign);
		return turnSvgIntoDrawable(
			svg,
			needsStrut ? [element] : new Set(),
			null,
		).then((image) => {
			if (!needsStrut) cache.set(element, {key, image});
			context.drawImage(image, rect.left, rect.top, width, paintHeight);
			return paintInsetOutline;
		});
	}

	context.drawImage(entry.image, rect.left, rect.top, width, paintHeight);
	return paintInsetOutline;
};
