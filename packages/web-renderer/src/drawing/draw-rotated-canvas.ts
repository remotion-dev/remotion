import type {ObjectFitResult} from './calculate-object-fit';
import {hasHardImageEdges} from './has-hard-image-edges';

const makeRowClips = (m: DOMMatrix, w: number, h: number) => {
	// Chrome samples the canvas at pixel centers. Keep the original texture
	// lookup in the interior and clamp the outer half texel to its edge color.
	const inv = m.inverse();
	const paths = Array.from({length: 5}, () => new Path2D());
	const planes = [
		[inv.a, inv.c, inv.e],
		[-inv.a, -inv.c, w - inv.e],
		[inv.b, inv.d, inv.f],
		[-inv.b, -inv.d, h - inv.f],
	];
	// The accelerated compositor snaps projected corners to a 1/256 pixel
	// grid. Allow for float32 rounding through transform and viewport mapping.
	// If this changes coverage, retain drawImage's coverage for that pixel.
	const uncertainty = Math.max(w, h) * 8 * 2 ** -23;
	const points = [
		[0, 0],
		[w, 0],
		[w, h],
		[0, h],
	].map(([x, y]) => m.transformPoint({x, y}));
	const boundary = (direction: number) =>
		points.map((point, index) => {
			const next = points[(index + 1) % 4];
			const offsetX = Math.sign(point.y - next.y) * direction * uncertainty;
			const offsetY = Math.sign(next.x - point.x) * direction * uncertainty;
			const x = Math.round((point.x + offsetX) * 256) / 256;
			const y = Math.round((point.y + offsetY) * 256) / 256;
			const dx = Math.round((next.x + offsetX) * 256) / 256 - x;
			const dy = Math.round((next.y + offsetY) * 256) / 256 - y;
			return [-dy, dx, x * dy - y * dx];
		});
	const inner = boundary(1);
	const outer = boundary(-1);
	const lines = [
		...inner,
		...outer,
		...planes.map(([a, b, c]) => [a, b, c - 0.5]),
	];
	// Split each scanline at the coverage and sampling boundaries. The number
	// of spans per row is bounded independently of the frame width.
	const cuts: number[] = [];
	for (let j = 0; j < h; j++) {
		const y = j + 0.5;
		cuts.length = 0;
		cuts.push(0, w);
		for (const [a, b, c] of lines) {
			if (!a) continue;
			const x = Math.ceil((-b * y - c) / a - 0.5);
			if (x > 0 && x < w) cuts.push(x);
		}

		cuts.sort((a, b) => a - b);
		for (let n = 1; n < cuts.length; n++) {
			const first = cuts[n - 1];
			const end = cuts[n];
			if (first === end) continue;
			const x = (first + end) / 2;
			if (outer.some(([a, b, c]) => a * x + b * y + c < 0)) continue;
			const edge = inner.some(([a, b, c]) => a * x + b * y + c < 0)
				? -1
				: planes.findIndex(([a, b, c]) => a * x + b * y + c < 0.5);
			paths[edge + 1].rect(first, j, end - first, 1);
		}
	}

	return paths;
};

// A centered, unit-scale rotation keeps all four source edges in the
// compositor quad. A cropped quad uses different edge sampling.
export const drawRotatedCanvas = (
	ctx: OffscreenCanvasRenderingContext2D,
	src: HTMLCanvasElement,
	fit: ObjectFitResult,
	style: CSSStyleDeclaration,
) => {
	const {width: w, height: h} = ctx.canvas;
	if (
		fit.sourceX !== 0 ||
		fit.sourceY !== 0 ||
		src.width !== w ||
		src.height !== h ||
		fit.sourceWidth !== w ||
		fit.sourceHeight !== h ||
		fit.destWidth !== w ||
		fit.destHeight !== h
	)
		return false;
	const m = ctx.getTransform();
	if (
		!m.b ||
		!m.a ||
		m.b !== -m.c ||
		m.a !== m.d ||
		Math.abs(Math.hypot(m.a, m.b) - 1) > 1e-6
	)
		return false;
	m.translateSelf(fit.destX, fit.destY);
	const center = m.transformPoint({x: w / 2, y: h / 2});
	if (Math.abs(center.x - w / 2) > 0.001 || Math.abs(center.y - h / 2) > 0.001)
		return false;
	if (
		!/Chrome\/|Chromium\//.test(navigator.userAgent) ||
		!ctx.imageSmoothingEnabled ||
		ctx.filter !== 'none' ||
		ctx.globalCompositeOperation !== 'source-over' ||
		ctx.shadowColor !== 'rgba(0, 0, 0, 0)' ||
		style.borderRadius !== '0px' ||
		style.boxShadow !== 'none' ||
		style.clipPath !== 'none' ||
		style.filter !== 'none' ||
		hasHardImageEdges()
	)
		return false;

	const overhang = Math.abs(m.b);
	if (
		Math.abs(m.a) * w + overhang * h < w ||
		Math.abs(m.a) * h + overhang * w < h
	)
		return false;
	const paths = makeRowClips(m, w, h);
	for (const [k, path] of paths.entries()) {
		ctx.save();
		try {
			ctx.resetTransform();
			ctx.clip(path);
			ctx.setTransform(m);
			if (!k) ctx.drawImage(src, 0, 0);
			else {
				// Widen the one-texel strip so the clip, not the texture boundary,
				// determines coverage. No readback or intermediate canvas is needed.
				const vertical = k < 3;
				const edge = k === 1 || k === 3 ? 0 : (vertical ? w : h) - 1;

				if (vertical) ctx.drawImage(src, edge, 0, 1, h, edge - 1, 0, 3, h);
				else ctx.drawImage(src, 0, edge, w, 1, 0, edge - 1, w, 3);
			}
		} finally {
			ctx.restore();
		}
	}

	return true;
};
