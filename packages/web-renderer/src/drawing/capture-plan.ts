import {containsLayoutSubtreeCanvas} from '../html-in-canvas';
import {splitAtTopLevel} from './background-image-rect';
import {getBackdropBlurPlan} from './draw-backdrop-filter';
import {createsStackingContext} from './isolation';
import {hasUrlMaskImage, parseUrlFunction} from './mask-image';
import {getOverlayBlur} from './overlay-blur';
import {canRoundBackdrop} from './round-backdrop';

const hasOpaqueStage = (
	root: HTMLElement,
	panel: HTMLElement,
	rect: DOMRect,
) => {
	const stage = panel.parentElement;
	if (
		!stage ||
		stage.parentElement !== root ||
		!(stage instanceof HTMLDivElement)
	)
		return false;
	const style = getComputedStyle(stage);
	if (
		!style.backgroundColor.startsWith('rgb(') ||
		style.backgroundClip !== 'border-box' ||
		style.borderRadius !== '0px' ||
		style.visibility !== 'visible' ||
		style.clip !== 'auto' ||
		style.display === 'contents' ||
		style.isolation !== 'auto'
	)
		return false;
	const bounds = stage.getBoundingClientRect();
	return (
		rect.left >= bounds.left &&
		rect.top >= bounds.top &&
		rect.right <= bounds.right &&
		rect.bottom <= bounds.bottom
	);
};

// Overflow clips at the padding box. The DOM composer uses the
// background clip instead, so only accept matching clip geometry.
const supportsOverflowClip = (node: Element, style: CSSStyleDeclaration) => {
	if (style.overflow === 'visible') return true;
	return (
		style.overflow === 'hidden' &&
		node instanceof HTMLElement &&
		style.borderWidth === '0px' &&
		(style.backgroundClip === 'border-box' ||
			style.backgroundClip === 'padding-box') &&
		// Zero-sized boxes are skipped before the composer installs their clip.
		node.clientWidth > 0 &&
		node.clientHeight > 0 &&
		node.clientWidth === node.offsetWidth &&
		node.clientHeight === node.offsetHeight
	);
};

const supportsBlur = (
	root: HTMLElement,
	panel: Element,
	style: CSSStyleDeclaration,
	scale: number,
	rect: DOMRect,
) => {
	if (
		!(panel instanceof HTMLElement) ||
		(panel.currentCSSZoom ?? 1) !== 1 ||
		style.position === 'fixed' ||
		style.contentVisibility === 'auto' ||
		style.contentVisibility === 'hidden' ||
		/\b(paint|strict|content)\b/.test(style.contain) ||
		style.backgroundImage !== 'none' ||
		style.borderWidth !== '0px' ||
		style.boxShadow !== 'none'
	)
		return false;
	const radius = parseFloat(style.borderRadius) * scale;
	if (
		style.borderRadius !== '0px' &&
		(style.maskImage !== 'none' || !canRoundBackdrop(style, radius, scale))
	)
		return false;
	let seekingContainingBlock = false;
	for (
		let node: Element | null = panel;
		node && node !== root;
		node = node.parentElement
	) {
		const paint = node === panel ? style : getComputedStyle(node);
		// An absolute descendant escapes overflow clips between itself and
		// its containing block. The composer clips every DOM descendant.
		if (
			seekingContainingBlock &&
			paint.overflow !== 'visible' &&
			paint.position === 'static'
		)
			return false;
		if (paint.position !== 'static' && paint.display !== 'contents')
			seekingContainingBlock = paint.position === 'absolute';
		if (
			!supportsOverflowClip(node, paint) ||
			paint.opacity !== '1' ||
			paint.filter !== 'none' ||
			paint.clip !== 'auto' ||
			paint.clipPath !== 'none' ||
			paint.maskImage !== 'none' ||
			paint.mixBlendMode !== 'normal' ||
			paint.transform !== 'none' ||
			paint.rotate !== 'none' ||
			paint.scale !== 'none' ||
			paint.translate !== 'none' ||
			paint.offsetPath !== 'none' ||
			// An ancestor can establish a backdrop root before a filter or
			// opacity animation has changed its computed value.
			(node !== panel && createsStackingContext(node))
		)
			return false;
	}

	const frame = root.getBoundingClientRect();
	if (radius > 0 && !hasOpaqueStage(root, panel, rect)) return false;
	if (radius * 2 > Math.min(rect.width, rect.height) * scale) return false;
	return (
		getBackdropBlurPlan({
			filter: style.backdropFilter,
			scale,
			left: (rect.left - frame.left) * scale,
			top: (rect.top - frame.top) * scale,
			width: rect.width * scale,
			height: rect.height * scale,
			source: {width: frame.width * scale, height: frame.height * scale},
		}) !== null
	);
};

// Chromium's paint record samples backdrop blur differently from the compositor.
// Reuse the URL mask walk and only switch if every panel can use the DOM blur.
export const getCapturePlan = (
	root: HTMLElement,
	scale: number,
	backgrounds: Set<string>,
) => {
	const children = root.querySelectorAll('*');
	let blur = false;
	let unsupported = false;
	for (let i = -1; i < children.length; i++) {
		const node = i === -1 ? root : children[i];
		const style = getComputedStyle(node);
		if (hasUrlMaskImage(style))
			return {
				reason:
					'URL masks are loaded by the built-in DOM composer to guarantee deterministic rendering.',
				overlay: null,
				retryNative: false,
			};
		// Reuse the mask walk. Do not start requests until we know that this
		// frame will actually use native capture.
		const background = style.backgroundImage;
		if (background.includes('url(') && node.getClientRects().length) {
			for (const layer of splitAtTopLevel(background, ',')) {
				const src = parseUrlFunction(layer);
				if (!src || src.startsWith('#') || !URL.canParse(src, node.baseURI))
					continue;
				const url = new URL(src, node.baseURI);
				if (
					url.protocol === 'data:' ||
					url.protocol === 'blob:' ||
					((url.protocol === 'http:' || url.protocol === 'https:') &&
						url.origin === location.origin)
				)
					backgrounds.add(url.href);
			}
		}

		if (unsupported) continue;
		const hasBlur = style.backdropFilter && style.backdropFilter !== 'none';
		const fragments = hasBlur ? node.getClientRects() : null;
		if (fragments && (style.visibility !== 'visible' || !fragments.length))
			continue;
		// A blending descendant can isolate a blur panel on a transparent layer.
		if (
			style.mixBlendMode !== 'normal' ||
			(style.zIndex !== 'auto' && Number(style.zIndex) !== 0)
		) {
			unsupported = true;
			continue;
		}

		if (!fragments) continue;
		blur = true;
		// A union rectangle would also blur the gutter between columns.
		unsupported =
			fragments.length !== 1 ||
			!supportsBlur(root, node, style, scale, fragments[0]);
	}

	if (!blur || unsupported || containsLayoutSubtreeCanvas(root)) return null;
	return {
		reason:
			'The built-in DOM composer is used to match Chromium backdrop blur.',
		overlay: getOverlayBlur(root, scale),
		retryNative: true,
	};
};

// A paint event can precede the first image response. Use the same image
// request as CSS without forcing a full-size bitmap decode for each frame.
export const waitForBackgrounds = async (
	backgrounds: Set<string>,
	signal: AbortSignal | null,
	timeoutInMilliseconds: number,
) => {
	signal?.throwIfAborted();
	if (!backgrounds.size) return;
	const images: HTMLImageElement[] = [];
	let timer: ReturnType<typeof setTimeout> | null = null;
	let abort: (() => void) | null = null;
	try {
		await new Promise<void>((resolve, reject) => {
			abort = () => reject(signal?.reason);
			signal?.addEventListener('abort', abort, {once: true});
			timer = setTimeout(
				() => reject(new Error('Timed out loading CSS backgrounds')),
				timeoutInMilliseconds,
			);
			let remaining = backgrounds.size;
			const settled = () => {
				if (--remaining === 0) resolve();
			};

			for (const src of backgrounds) {
				const image = new Image();
				images.push(image);
				// CSS paints a failed image as transparent.
				image.onload = settled;
				image.onerror = settled;
				image.src = src;
			}
		});
	} finally {
		if (timer !== null) clearTimeout(timer);
		if (abort) signal?.removeEventListener('abort', abort);
		for (const image of images) {
			image.onload = null;
			image.onerror = null;
			if (!image.complete) image.removeAttribute('src');
		}
	}
};
