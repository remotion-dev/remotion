import {calculateObjectFit, parseObjectFit} from './calculate-object-fit';
import {calculateTransforms} from './calculate-transforms';

// Object fitting and pixel snapping happen in layout coordinates. The
// replacement canvas inherits CSS transforms and applies them once at paint.
const getLayoutBox = (source: HTMLCanvasElement, root: HTMLElement) => {
	using measurement = calculateTransforms({
		element: source,
		rootElement: root,
		transformStyleCache: new WeakMap(),
		isolated: false,
	});
	return measurement.dimensions;
};

// Chromium 158/159 can record the unfitted bitmap at the layer origin
// instead of the CSS object rectangle in drawElementImage(). Fit the pixels
// once at output resolution and give the leaf its own paint transform.
export const prepareFittedCanvases = (element: HTMLElement, scale: number) => {
	const originals = new Map<HTMLCanvasElement, HTMLCanvasElement>();
	const outer = element.closest('canvas');
	const restore = () => {
		for (const [proxy, source] of originals) {
			if (proxy.parentNode && !source.parentNode) proxy.replaceWith(source);
			else proxy.remove();
			proxy.width = 0;
			proxy.height = 0;
		}

		originals.clear();
	};

	try {
		for (const source of element.querySelectorAll('canvas')) {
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
			if (
				objectFit === 'fill' ||
				objectFit === 'none' ||
				style.display === 'none'
			)
				continue;
			const box = getLayoutBox(source, element);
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
				objectFit,
				objectPosition: style.objectPosition,
				containerSize: {left, top, width, height},
				intrinsicSize: source,
				snapOrigin: {left, top},
			});
			const w = Math.round(left + width) - Math.round(left);
			const h = Math.round(top + height) - Math.round(top);
			if (w <= 0 || h <= 0) continue;
			const proxy = source.cloneNode(false) as HTMLCanvasElement;
			originals.set(proxy, source);
			proxy.width = Math.ceil(w * scale);
			proxy.height = Math.ceil(h * scale);
			proxy.style.setProperty('width', style.width, 'important');
			proxy.style.setProperty('height', style.height, 'important');
			// The used size already includes any flex growth or shrinkage.
			proxy.style.setProperty('flex', 'none', 'important');
			proxy.style.setProperty('object-fit', 'fill', 'important');
			proxy.style.setProperty('object-position', '50% 50%', 'important');
			if (style.translate === 'none')
				proxy.style.setProperty('translate', '0px', 'important');
			const context = proxy.getContext('2d');
			if (!context) throw new Error('Cannot create a fitted canvas');
			context.scale(proxy.width / w, proxy.height / h);
			context.imageSmoothingEnabled = style.imageRendering !== 'pixelated';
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
		for (const [proxy, source] of originals) source.replaceWith(proxy);
		return {[Symbol.dispose]: restore};
	} catch (error) {
		restore();
		throw error;
	}
};
