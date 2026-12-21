import type {DrawFn} from '../drawn-fn';
import {
	createCanvasGradient,
	type LinearGradientInfo,
} from '../parse-linear-gradient';
import {roundToExpandRect} from '../round-to-expand-rect';
import {transformDOMRect} from '../transform-rect-with-matrix';

export type TextGradient = {rect: DOMRect; gradientInfo: LinearGradientInfo};

// Rasterize glyphs with their final transform. Rotating a local bitmap
// afterwards samples antialiased edges a second time.
export const withTextGradient =
	(draw: DrawFn, {rect, gradientInfo}: TextGradient): DrawFn =>
	async (args) => {
		const target = args.contextToDraw;
		const matrix = target.getTransform();
		const box = roundToExpandRect(transformDOMRect({rect, matrix}));
		const left = Math.max(0, box.left);
		const top = Math.max(0, box.top);
		const width = Math.min(target.canvas.width, box.right) - left;
		const height = Math.min(target.canvas.height, box.bottom) - top;
		if (!(width > 0 && height > 0)) return;
		const canvas = new OffscreenCanvas(width, height);
		try {
			const mask = canvas.getContext('2d');
			if (!mask) throw new Error('Could not create gradient text mask');
			matrix.e -= left;
			matrix.f -= top;
			mask.setTransform(matrix);
			await draw({...args, contextToDraw: mask});
			mask.globalCompositeOperation = 'source-in';
			mask.translate(rect.x, rect.y);
			mask.fillStyle = createCanvasGradient({
				ctx: mask,
				rect,
				offsetLeft: rect.x,
				offsetTop: rect.y,
				gradientInfo,
				cssPixelsPerUnit: 1,
				tileEngine: 'chromium',
			});
			mask.fillRect(0, 0, rect.width, rect.height);
			target.save();
			try {
				target.resetTransform();
				target.drawImage(canvas, left, top);
			} finally {
				target.restore();
			}
		} finally {
			canvas.width = 0;
			canvas.height = 0;
		}
	};
