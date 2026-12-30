import {HtmlInCanvas} from 'remotion';
import {
	containsLayoutSubtreeCanvas,
	supportsNativeHtmlInCanvas,
	type HtmlInCanvasContext,
} from '../html-in-canvas';
import {splitAtTopLevel} from './background-image-rect';
import {contains3dTransform} from './contains-3d-transform';
import {getBackdropBlurPlan} from './draw-backdrop-filter';
import {parseBackdropFilter} from './filter-list';
import {createsStackingContext} from './isolation';
import {getMaskImageValue} from './mask-image';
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
		style.opacity === '0' ||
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

const supportsBlur = ({
	root,
	panel,
	style,
	scale,
	rect,
}: {
	root: HTMLElement;
	panel: Element;
	style: CSSStyleDeclaration;
	scale: number;
	rect: DOMRect;
}) => {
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
		(style.maskImage !== 'none' || !canRoundBackdrop(style, radius))
	)
		return false;
	let seekingContainingBlock = false;
	for (
		let node: Element | null = panel;
		node && node !== root;
		node = node.parentElement
	) {
		const paint = node === panel ? style : getComputedStyle(node);
		// An absolute descendant can escape intervening overflow clips.
		// Leave those clips to the display list and its containing blocks.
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
	const filter = parseBackdropFilter({
		value: style.backdropFilter,
		foreground: null,
		zoom: 1,
		blurOnly: true,
	});
	return (
		filter?.type === 'spatial' &&
		filter.stages.every(
			(stage) =>
				stage.type === 'blur' &&
				getBackdropBlurPlan({
					sigma: stage.sigma,
					scale,
					left: (rect.left - frame.left) * scale,
					top: (rect.top - frame.top) * scale,
					width: rect.width * scale,
					height: rect.height * scale,
					source: {width: frame.width * scale, height: frame.height * scale},
				}) !== null,
		)
	);
};

type NativeImages = {
	masks: Set<string>;
	backgrounds: Set<string>;
};

const collectImages = (
	node: Element,
	style: CSSStyleDeclaration,
	images: NativeImages,
) => {
	const mask = getMaskImageValue(style);
	const background = style.backgroundImage;
	if (!mask?.includes('url(') && !background.includes('url(')) return;
	if (
		style.display === 'none' ||
		style.display === 'contents' ||
		style.opacity === '0' ||
		style.visibility !== 'visible'
	) {
		return;
	}

	// A display: contents host can still have generated boxes.
	let host = node;
	while (host.parentElement && getComputedStyle(host).display === 'contents') {
		host = host.parentElement;
	}

	if (!host.checkVisibility({opacityProperty: true})) return;

	if (mask) {
		for (const layer of splitAtTopLevel(mask, ',')) {
			if (layer.includes('url(')) images.masks.add(layer);
		}
	}

	for (const layer of splitAtTopLevel(background, ',')) {
		if (layer.includes('url(')) images.backgrounds.add(layer);
	}
};

type CaptureEnvironment =
	| {
			type: 'setup';
			allowHtmlInCanvas: boolean;
			context: HtmlInCanvasContext | null;
	  }
	| {type: 'layer'; context: HtmlInCanvasContext; images: NativeImages};

const domPlan = (reason: string | null, shouldWarn = false) => ({
	outcome:
		reason === null ? null : {native: false as const, reason, shouldWarn},
	overlay: null,
	retryNative: false as const,
});

// Check browser support once at setup. A layer can also be inspected outside
// the render scaffold, in which case only its contents affect the plan.
export const getCapturePlan = (
	root: HTMLElement,
	scale: number,
	environment: CaptureEnvironment | null = null,
) => {
	if (environment?.type === 'setup') {
		if (!environment.allowHtmlInCanvas)
			return domPlan(
				'allowHtmlInCanvas is false; using the built-in DOM composer.',
			);
		if (environment.context) return null;
		if (!supportsNativeHtmlInCanvas())
			return domPlan(
				'This browser does not expose CanvasRenderingContext2D.prototype.drawElementImage. In Chromium, enable chrome://flags/#canvas-draw-element and use a version that ships the API.',
			);
		return domPlan(
			'drawElementImage is available but canvas.requestPaint() is missing. Use a Chromium version that ships requestPaint.',
			true,
		);
	}

	// The failed paint was already reported when the timeout occurred.
	const context = environment?.context;
	if (context?.paintTimedOut) return domPlan(null);

	if (contains3dTransform(root))
		return domPlan(
			'The composition contains a CSS 3D transform. The built-in DOM composer is used to preserve perspective and plane depth.',
		);

	const nested = containsLayoutSubtreeCanvas(root);
	if (nested && !HtmlInCanvas.isNestingSupported())
		return domPlan(
			'The composition contains an <HtmlInCanvas> element. Nested HTML-in-canvas capture requires Chrome 157 or newer, so the built-in DOM composer is used.',
		);

	if (context && root.parentElement !== context.layoutCanvas)
		return domPlan(
			'The composition contains a hidden backface that can crash Chromium inside a drawable canvas.',
		);

	// Chromium samples backdrop blur differently in its paint record. Only
	// switch when the DOM composer can reproduce every visible panel.
	let canComposeBlur = !nested;
	const doc = root.ownerDocument;
	const checkPseudos =
		doc.styleSheets.length > 0 || doc.adoptedStyleSheets.length > 0;
	const children = root.querySelectorAll('*');
	let blur = false;
	for (let i = -1; i < children.length; i++) {
		const node = i === -1 ? root : children[i];
		const style = getComputedStyle(node);
		if (environment) collectImages(node, style, environment.images);
		if (environment && checkPseudos && style.display !== 'none') {
			for (const pseudo of ['::before', '::after']) {
				const generated = getComputedStyle(node, pseudo);
				const {content} = generated;
				if (content === 'none' || content === 'normal') continue;
				collectImages(node, generated, environment.images);
			}
		}

		if (!canComposeBlur) continue;
		const hasBlur = style.backdropFilter && style.backdropFilter !== 'none';
		const fragments = hasBlur ? node.getClientRects() : null;
		if (fragments && (style.visibility !== 'visible' || !fragments.length))
			continue;
		// A blending descendant can isolate a blur panel on a transparent layer.
		if (
			style.mixBlendMode !== 'normal' ||
			(style.zIndex !== 'auto' && Number(style.zIndex) !== 0)
		) {
			canComposeBlur = false;
			continue;
		}

		if (!fragments) continue;
		blur = true;
		// A union rectangle would also blur the gutter between columns.
		if (
			fragments.length !== 1 ||
			!supportsBlur({root, panel: node, style, scale, rect: fragments[0]})
		) {
			canComposeBlur = false;
		}
	}

	if (!canComposeBlur || !blur) return null;
	return {
		outcome: {
			native: false as const,
			reason:
				'The built-in DOM composer is used to match Chromium backdrop blur.',
			shouldWarn: false,
		},
		overlay: getOverlayBlur(root, scale),
		retryNative: true as const,
	};
};
