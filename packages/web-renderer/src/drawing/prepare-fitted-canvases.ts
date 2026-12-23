import {Internals} from 'remotion';
import {calculateObjectFit, parseObjectFit} from './calculate-object-fit';
import {
	calculateTransforms,
	type TransformStyleCache,
} from './calculate-transforms';
import {createsStackingContext} from './isolation';

// Out-of-flow boxes do not participate as grid or flex items.
const paintOrder = (style: CSSStyleDeclaration) =>
	style.position === 'absolute' || style.position === 'fixed'
		? 0
		: Number(style.order);

// Giving a static canvas a transform can lift it above a positioned
// pseudo-element. Reserve level 1 for displaced overlays and move positive
// levels up together so an authored z-index: 1 still paints above them.
const preserveGeneratedOverlays = (
	source: HTMLCanvasElement,
	root: HTMLElement,
	positioned: Animation[],
) => {
	const overlays: {parent: Element; pseudoElement: string; level: number}[] =
		[];
	let inFlow = true;
	let displaced = false;
	let item: Element = source;
	for (let node: Element = source; node !== root && node.parentElement; ) {
		const parent: Element = node.parentElement;
		const parentStyle = getComputedStyle(parent);
		for (const pseudoElement of ['::before', '::after']) {
			const style = getComputedStyle(parent, pseudoElement);
			if (style.content === 'none' || style.display === 'none') continue;
			// Plain generated text is absent from the DOM traversal. Keep it
			// in the native paint, including when it has no box of its own.
			const boxless = style.display === 'contents';
			// Flex and grid paint equal stacking levels in order-modified
			// tree order. Even ::after can precede the translated canvas.
			// A display: contents wrapper contributes neither a layout
			// container nor an item. Use the nearest boxes on both sides.
			let container = parent;
			while (
				getComputedStyle(container).display === 'contents' &&
				container.parentElement
			) {
				container = container.parentElement;
			}

			const flexOrGrid = /^(inline-)?(grid|flex)$/.test(
				getComputedStyle(container).display,
			);
			const orderDelta = flexOrGrid
				? (boxless ? 0 : paintOrder(style)) - paintOrder(getComputedStyle(item))
				: 0;
			const precedes =
				orderDelta < 0 || (orderDelta === 0 && pseudoElement === '::before');
			const isStatic = style.position === 'static';
			const zIndex = isStatic && !flexOrGrid ? 'auto' : style.zIndex;
			// Static stacking contexts paint alongside positioned overlays.
			// Falling back to DOM traversal would lose their generated content.
			const stacks =
				zIndex !== 'auto' ||
				style.opacity !== '1' ||
				style.filter !== 'none' ||
				(style.display !== 'inline' &&
					(style.transform !== 'none' ||
						style.translate !== 'none' ||
						style.rotate !== 'none' ||
						style.scale !== 'none'));
			if (boxless || (isStatic && !stacks)) {
				if (!inFlow || precedes) continue;
				// The canvas translation would cover a following in-flow label.
				// Give it a positioned inline box without activating authored
				// offsets, padding or backgrounds on a display:contents node.
				const frame: Keyframe = {
					position: 'relative',
					inset: 'auto',
					zIndex: 'auto',
				};
				if (boxless)
					Object.assign(frame, {
						display: 'inline',
						verticalAlign: 'baseline',
						cssFloat: 'none',
						backdropFilter: 'none',
						// Preserve anonymous flex/grid item sizing. A display:contents
						// label previously ignored every authored box constraint.
						width: 'auto',
						height: 'auto',
						minWidth: 'auto',
						minHeight: 'auto',
						maxWidth: 'none',
						maxHeight: 'none',
						aspectRatio: 'auto',
						flex: '0 1 auto',
						alignSelf: 'auto',
						justifySelf: 'auto',
						gridArea: 'auto',
						overflow: 'visible',
						padding: '0px',
						margin: '0px',
						border: 'none',
						background: 'none',
						boxShadow: 'none',
						outline: 'none',
						translate: 'none',
						rotate: 'none',
						scale: 'none',
						order: 0,
						filter: 'none',
						clipPath: 'none',
						mask: 'none',
						mixBlendMode: 'normal',
						transform: 'none',
						opacity: 1,
					});
				positioned.push(
					parent.animate([frame, frame], {duration: Infinity, pseudoElement}),
				);
				if (style.display === 'contents' || style.position === 'static')
					throw new Error('Cannot position generated canvas label');
				// Leave the label at level zero, after the canvas. Authored
				// positioned overlays must still paint above both of them.
				displaced = true;
				continue;
			}

			const level = zIndex === 'auto' ? 0 : Number(zIndex);
			if (level < 0) continue;
			if (level === 0 && precedes) {
				if (!inFlow) continue;
				displaced = true;
			}

			overlays.push({parent, pseudoElement, level});
		}

		// A positioned ancestor with auto z-index still shares this stacking
		// context. Its ::after must stay above any displaced inner overlay.
		if (createsStackingContext(parent)) break;
		// A display: contents wrapper has no positioned box of its own.
		if (parentStyle.display !== 'contents' && parentStyle.position !== 'static')
			inFlow = false;
		if (!inFlow && !displaced) return;
		if (parentStyle.display !== 'contents') item = parent;
		node = parent;
	}

	if (!displaced) return;
	for (const {parent, pseudoElement, level} of overlays) {
		const next = String(level + 1);
		const style = getComputedStyle(parent, pseudoElement);
		const frame: Keyframe = {zIndex: next};
		// A static block needs positioning for z-index to apply. Keep
		// previously inactive offsets from moving it.
		if (style.position === 'static') {
			frame.position = 'relative';
			frame.inset = 'auto';
		}

		positioned.push(
			parent.animate([frame, frame], {pseudoElement, duration: Infinity}),
		);
		if (style.position === 'static' || style.zIndex !== next)
			throw new Error('Cannot preserve a generated canvas overlay');
	}
};

// Object fitting and pixel snapping happen in layout coordinates. The
// replacement canvas inherits CSS transforms and applies them once at paint.
const getLayoutBox = (source: HTMLCanvasElement, root: HTMLElement) => {
	const transformStyleCache: TransformStyleCache = new WeakMap();
	using measurement = calculateTransforms({
		layoutTranslation: null,
		filterHandled: null,
		textMeasurement: null,
		element: source,
		rootElement: root,
		transformStyleCache,
		isolated: false,
	});
	// calculateTransforms keeps the X/Y translate longhand in the measured
	// rectangle. It affects paint, but must not shift the rounded crop.
	const restore: (() => void)[] = [];
	try {
		for (
			let node: HTMLElement | null = source;
			node;
			node = node.parentElement
		) {
			const translate = transformStyleCache.get(node)?.translate;
			if (translate && translate !== 'none') {
				const {style} = node;
				const value = style.translate;
				const priority = style.getPropertyPriority('translate');
				restore.push(() => style.setProperty('translate', value, priority));
				style.setProperty('translate', '0px', 'important');
			}

			if (node === root) break;
		}

		return {
			box: restore.length
				? source.getBoundingClientRect()
				: measurement.dimensions,
			matrix: measurement.totalMatrix,
		};
	} finally {
		for (const reset of restore) reset();
	}
};

const getGridTracks = (layout: CSSStyleDeclaration) =>
	layout.gridTemplateColumns + ' / ' + layout.gridTemplateRows;

const fitsCaptureLimit = (width: number, height: number) =>
	width > 0 &&
	height > 0 &&
	width <= 16384 &&
	height <= 16384 &&
	width * height <= 16 * 1024 ** 2;

// Chromium 158/159 can record the unfitted bitmap at the layer origin
// instead of the CSS object rectangle in drawElementImage(). Fit the pixels
// once at output resolution and give the leaf its own paint transform.
export const prepareFittedCanvases = (
	element: HTMLElement,
	scale: number,
	mode: 'all' | 'video',
) => {
	const originals = new Map<HTMLCanvasElement, HTMLCanvasElement>();
	const flexContainers: HTMLElement[] = [];
	const bounds = new Map<Element, DOMRect>();
	const gridTracks = new Map<Element, string>();
	const outer = element.closest('canvas');
	const positioned: Animation[] = [];
	const retained = new Map<HTMLCanvasElement, () => void>();
	const restore = () => {
		for (const animation of positioned) animation.cancel();
		positioned.length = 0;
		for (const reset of retained.values()) reset();
		retained.clear();
		for (const [proxy, source] of originals) {
			if (proxy.parentNode && !source.parentNode) proxy.replaceWith(source);
			else proxy.remove();
			proxy.width = 0;
			proxy.height = 0;
		}

		originals.clear();
	};

	try {
		const selector =
			mode === 'all'
				? 'canvas'
				: 'canvas.' + Internals.OBJECTFIT_CONTAIN_CLASS_NAME;
		for (const source of element.querySelectorAll<HTMLCanvasElement>(
			selector,
		)) {
			if (
				!source.width ||
				!source.height ||
				(source as HTMLCanvasElement & {layoutSubtree?: boolean})
					.layoutSubtree ||
				source.getAttribute('content') === 'drawable' ||
				source.hasChildNodes() ||
				source.parentElement?.closest('canvas') !== outer
			)
				continue;
			const style = getComputedStyle(source);
			const objectFit = parseObjectFit(style.objectFit);
			// @remotion/media draws decoded frames into 2D canvases. Avoid
			// probing arbitrary canvases with getContext(), which can lock
			// an uninitialized canvas into the wrong rendering mode.
			const video = source.classList.contains(
				Internals.OBJECTFIT_CONTAIN_CLASS_NAME,
			);
			// CSS zoom affects the painted size outside the transform matrix.
			const outputScale = scale * (video ? (source.currentCSSZoom ?? 1) : 1);
			const frameSize = Internals.videoCanvasFrameSizes.get(source) ?? null;
			const preserveBitmap = objectFit === 'fill' || objectFit === 'none';
			if (
				(preserveBitmap && !video && style.translate !== 'none') ||
				style.display === 'none'
			)
				continue;
			// Position-only correction never resamples the bitmap. Reading the
			// painted bounds is enough and avoids cancelling CSS transitions
			// when the layout measurement temporarily resets ancestor transforms.
			const {box, matrix} =
				preserveBitmap &&
				(!video ||
					(objectFit === 'none' && frameSize === null && outputScale >= 1))
					? {box: source.getBoundingClientRect(), matrix: null}
					: getLayoutBox(source, element);
			const borderX =
				parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
			const borderY =
				parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
			const insetX =
				borderX +
				parseFloat(style.borderRightWidth) +
				parseFloat(style.paddingRight);
			const insetY =
				borderY +
				parseFloat(style.borderBottomWidth) +
				parseFloat(style.paddingBottom);
			const borderBox = style.boxSizing === 'border-box';
			const width = parseFloat(style.width) - (borderBox ? insetX : 0);
			const height = parseFloat(style.height) - (borderBox ? insetY : 0);
			if (!(width > 0 && height > 0 && box.width > 0 && box.height > 0))
				continue;
			const left = box.left + borderX;
			const top = box.top + borderY;
			const fit = calculateObjectFit({
				visibleOverflow: null,
				quantizePosition: null,
				objectFit,
				objectPosition: style.objectPosition,
				containerSize: {left, top, width, height},
				intrinsicSize: source,
				snapOrigin: {left, top},
				zoom: 1,
				contentOffset: null,
			});
			const w = Math.round(left + width) - Math.round(left);
			const h = Math.round(top + height) - Math.round(top);
			if (w <= 0 || h <= 0) continue;
			// Preserve source detail through cumulative CSS scale and rotation.
			// Bound the extra resolution by the source pixels in the fitted crop.
			const densityX = fit.destWidth ? fit.sourceWidth / fit.destWidth : 1;
			const densityY = fit.destHeight ? fit.sourceHeight / fit.destHeight : 1;
			const scaleX = Math.max(
				outputScale,
				Math.min(
					densityX,
					outputScale * (matrix ? Math.hypot(matrix.a, matrix.b) : 1),
				),
			);
			const scaleY = Math.max(
				outputScale,
				Math.min(
					densityY,
					outputScale * (matrix ? Math.hypot(matrix.c, matrix.d) : 1),
				),
			);
			const pixelWidth = Math.ceil(w * scaleX);
			const pixelHeight = Math.ceil(h * scaleY);
			// drawElementImage may sample a reduced video directly without
			// the filtering used by normal page paint, even on integer edges.
			// Even an enlarged canvas needs a proxy when rounding the video
			// dimensions changed its aspect ratio. Native object-fit sees only
			// the rounded canvas dimensions.
			const nativeRatio =
				mode === 'video' &&
				frameSize !== null &&
				(objectFit === 'contain' || objectFit === 'cover') &&
				frameSize.width * source.height === frameSize.height * source.width &&
				fit.pixelAligned &&
				frameSize.width <= fit.bitmap.width * scaleX &&
				frameSize.height <= fit.bitmap.height * scaleY;
			const correctRatio =
				frameSize !== null && objectFit !== 'fill' && !nativeRatio;
			const fitVideo =
				video && (correctRatio || densityX > scaleX || densityY > scaleY);
			if (mode === 'video' && !fitVideo) continue;
			const positionOnly = preserveBitmap && !fitVideo;
			if (
				positionOnly &&
				(style.translate !== 'none' ||
					(left === 0 && top === 0) ||
					// Even a zero translate changes fixed background positioning
					// from viewport-relative to local on a transformed canvas.
					(style.backgroundImage !== 'none' &&
						style.backgroundAttachment
							.split(',')
							.some((attachment) => attachment.trim() === 'fixed')))
			)
				continue;
			// A clone loses Web Animations, including paused effects. Leave the
			// aligned canvas in place or let the DOM composer handle the crop.
			const animatedVideo = fitVideo && source.getAnimations().length > 0;
			if (animatedVideo && (correctRatio || !fit.pixelAligned)) {
				throw new Error('Cannot replace an animated video canvas');
			}

			// A fitted bitmap at the layer origin needs no paint transform.
			// Adding one would lift static video above a positioned sibling.
			// Older Chromium needs the translate off-origin. In video-only mode
			// a capped proxy can stay in flow without changing sibling paint order.
			const keepInFlow =
				fitVideo &&
				style.position === 'static' &&
				((left === 0 && top === 0) || (mode === 'video' && frameSize !== null));
			// A new transform can lift an in-flow canvas above earlier positioned siblings
			// or later in-flow siblings.
			// Leave those scenes to the DOM composer instead of changing paint order.
			if (
				!keepInFlow &&
				style.position === 'static' &&
				!createsStackingContext(source)
			) {
				let slotted = false;
				for (
					let node: Node | null = source;
					node && node !== element;
					node = node.parentNode
				) {
					// The light DOM cannot tell us which shadow siblings paint
					// above a slot. Leave its bitmap in the native paint order.
					if (positionOnly && node instanceof Element && node.assignedSlot) {
						slotted = true;
						break;
					}

					if (node.previousSibling || node.nextSibling)
						throw new Error(
							'Fitting an in-flow canvas could change paint order',
						);
				}

				if (slotted) continue;
				if (positionOnly)
					preserveGeneratedOverlays(source, element, positioned);
			}

			// Chrome 158/159 may paint an unfitted canvas at the origin. Keep the
			// original bitmap and avoid changing CSS selectors such as [style].
			if (positionOnly) {
				const frame: Keyframe = {translate: '0px'};
				// Native canvas sampling uses snapped content edges. A fractional
				// flex item otherwise leaves a partially transparent last row or column.
				if (
					objectFit === 'fill' &&
					(width !== w || height !== h) &&
					Number.isInteger(left) &&
					Number.isInteger(top) &&
					insetX === 0 &&
					insetY === 0 &&
					style.transform === 'none' &&
					style.scale === 'none' &&
					style.rotate === 'none' &&
					style.offsetPath === 'none' &&
					style.borderRadius === '0px' &&
					style.backgroundImage === 'none' &&
					style.boxShadow === 'none' &&
					// Scaling the element also scales filter lengths and offsets.
					style.filter === 'none' &&
					style.backdropFilter === 'none' &&
					style.clipPath === 'none' &&
					style.maskImage === 'none' &&
					style.outlineStyle === 'none' &&
					Math.abs(box.width - width) < 1 / 64 &&
					Math.abs(box.height - height) < 1 / 64
				) {
					// The content still fits its box. Avoid scaling the browser's
					// already rounded overflow clip a second time.
					frame.overflow = 'visible';
					frame.scale = w / width + ' ' + h / height;
					frame.transformOrigin = '0px 0px';
				}

				const animation = source.animate([frame, frame], {duration: Infinity});
				positioned.push(animation);
				if (style.translate !== '0px')
					throw new Error('Cannot position a fill canvas for capture');
				continue;
			}

			// At fractional output scales, prepainting the letterbox into the
			// proxy rounds partially covered edge pixels twice. When the decoded
			// frame would be enlarged and its fitted size is exact, keep the
			// original CSS placement and let the browser paint those edges once.
			// A large CSS box can enlarge the decoded frame even below 1×.
			// Match the uncapped canvas dimensions only when they fit inside
			// the scaled CSS box. Software Chrome also uses the bitmap
			// dimensions when deciding how to sample the edges.
			// An oversized contain or cover box can still use a bounded proxy
			// with the original aspect ratio. Keep native overlay painting.
			const oversized = !fitsCaptureLimit(pixelWidth, pixelHeight);
			const nativeFit =
				frameSize !== null &&
				((objectFit === 'contain' &&
					(!Number.isInteger(outputScale) || oversized)) ||
					(objectFit === 'cover' && oversized)) &&
				fit.pixelAligned &&
				frameSize.width <= fit.bitmap.width * outputScale &&
				frameSize.height <= fit.bitmap.height * outputScale &&
				frameSize.width <= pixelWidth &&
				frameSize.height <= pixelHeight
					? frameSize
					: null;
			const proxyWidth = nativeFit?.width ?? pixelWidth;
			const proxyHeight = nativeFit?.height ?? pixelHeight;
			// A context can exist even if Chromium silently fails to allocate its pixels.
			// Use the DOM composer's scratch limits before creating a proxy.
			if (!fitsCaptureLimit(proxyWidth, proxyHeight)) {
				throw new Error('Fitted canvas exceeds the capture size limit');
			}

			const centeredBitmap =
				fit.destX - Math.round(left) === (w - source.width) / 2 &&
				fit.destY - Math.round(top) === (h - source.height) / 2 &&
				fit.sourceWidth === source.width &&
				fit.sourceHeight === source.height &&
				fit.destWidth === source.width &&
				fit.destHeight === source.height;
			// A WebGL canvas may still be presented after its drawing buffer has
			// cleared. Preserve the paint record for aligned images. Chromium can
			// smooth enlarged pixel art even with image-rendering: pixelated.
			if (
				animatedVideo ||
				(!fitVideo &&
					(centeredBitmap ||
						(fit.pixelAligned &&
							(style.imageRendering !== 'pixelated' ||
								(fit.sourceWidth === fit.destWidth &&
									fit.sourceHeight === fit.destHeight)))))
			) {
				if (!keepInFlow && style.translate === 'none') {
					const {style: inline} = source;
					const {translate} = inline;
					const priority = inline.getPropertyPriority('translate');
					const hadStyle = source.hasAttribute('style');
					retained.set(source, () => {
						if (
							inline.translate !== '0px' ||
							inline.getPropertyPriority('translate') !== 'important'
						)
							return;
						inline.setProperty('translate', translate, priority);
						if (!hadStyle && !inline.length) source.removeAttribute('style');
					});
				}

				continue;
			}

			const proxy = source.cloneNode(false) as HTMLCanvasElement;
			originals.set(proxy, source);
			proxy.width = proxyWidth;
			proxy.height = proxyHeight;
			proxy.style.setProperty('width', style.width, 'important');
			proxy.style.setProperty('height', style.height, 'important');
			// With a definite basis a capped video can keep its flex allocation.
			// Freezing it redistributes space if grow factors total less than one.
			const keepFlex =
				keepInFlow &&
				mode === 'video' &&
				frameSize !== null &&
				style.flexBasis !== 'auto' &&
				style.flexBasis !== 'content';
			if (!keepFlex) proxy.style.setProperty('flex', 'none', 'important');

			proxy.style.setProperty(
				'object-fit',
				nativeFit ? objectFit : 'fill',
				'important',
			);
			proxy.style.setProperty(
				'object-position',
				nativeFit ? style.objectPosition : '50% 50%',
				'important',
			);

			if (!keepInFlow && style.translate === 'none')
				proxy.style.setProperty('translate', '0px', 'important');
			// A percentage-sized canvas can contribute its intrinsic width to
			// shrink-to-fit ancestors even when its own used width stays unchanged.
			bounds.set(proxy, source.getBoundingClientRect());
			for (
				let ancestor: HTMLElement | null = source.parentElement;
				ancestor && !bounds.has(ancestor);
				ancestor = ancestor.parentElement
			) {
				bounds.set(ancestor, ancestor.getBoundingClientRect());
				const layout = getComputedStyle(ancestor);
				// Freezing a flex item can redistribute free space among its
				// siblings without changing the item or its container.
				if (layout.display === 'flex' || layout.display === 'inline-flex') {
					flexContainers.push(ancestor);
				}

				// Freezing a stretched item's width can redistribute auto tracks
				// without moving the canvas or resizing the grid itself.
				if (layout.display === 'grid' || layout.display === 'inline-grid') {
					gridTracks.set(ancestor, getGridTracks(layout));
				}

				if (ancestor === element) break;
			}

			const context = proxy.getContext('2d');
			if (!context) throw new Error('Cannot create a fitted canvas');
			context.imageSmoothingEnabled = style.imageRendering !== 'pixelated';
			if (nativeFit) {
				context.drawImage(source, 0, 0, proxy.width, proxy.height);
				continue;
			}

			context.scale(proxy.width / w, proxy.height / h);
			if (fit.destWidth && fit.destHeight)
				context.drawImage(
					source,
					fit.sourceX,
					fit.sourceY,
					fit.sourceWidth,
					fit.sourceHeight,
					fit.destX - Math.round(left),
					fit.destY - Math.round(top),
					fit.destWidth,
					fit.destHeight,
				);
		}

		// Finish all measurements before changing the live layout.
		for (const container of flexContainers) {
			// Boxless wrappers contribute their children directly to flex layout.
			const items = Array.from(container.children);
			for (const child of items) {
				if (getComputedStyle(child).display === 'contents') {
					for (const nested of child.children) items.push(nested);
					continue;
				}

				bounds.set(child, child.getBoundingClientRect());
			}
		}

		for (const canvas of retained.keys())
			canvas.style.setProperty('translate', '0px', 'important');
		for (const [proxy, source] of originals) {
			// Replaced flex children are already measured through their proxies.
			bounds.delete(source);
			source.replaceWith(proxy);
		}

		for (const [grid, tracks] of gridTracks) {
			const layout = getComputedStyle(grid);
			if (getGridTracks(layout) !== tracks)
				throw new Error('Fitting a canvas changed the capture grid');
		}

		for (const [node, before] of bounds) {
			const after = node.getBoundingClientRect();
			if (
				before.x !== after.x ||
				before.y !== after.y ||
				before.width !== after.width ||
				before.height !== after.height
			)
				throw new Error('Fitting a canvas changed the capture layout');
		}

		return {[Symbol.dispose]: restore};
	} catch (error) {
		restore();
		throw error;
	}
};
