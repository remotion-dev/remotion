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
	// Each half-plane intersects a row in a prefix or suffix. Peel these
	// spans off in order, leaving the rest for the unmodified image draw.
	const boundaries = [outer, inner, planes];
	for (let row = 0; row < h; row++) {
		const y = row + 0.5;
		let left = 0;
		let right = w;
		for (const group of boundaries) {
			for (let index = 0; index < 4 && left < right; index++) {
				const line = group[index];
				const a = line[0];
				const offset = line[1] * y + line[2] - (group === planes ? 0.5 : 0);
				const split =
					a === 0 ? (offset >= 0 ? left : right) : Math.ceil(-offset / a - 0.5);
				const start = left;
				const end = right;
				if (a >= 0) left = Math.max(left, Math.min(right, split));
				else right = Math.min(right, Math.max(left, split));
				if (group === outer || (left === start && right === end)) continue;
				const path = paths[group === inner ? 0 : index + 1];
				if (left > start) path.rect(start, row, left - start, 1);
				else path.rect(right, row, end - right, 1);
			}
		}

		if (right > left) paths[0].rect(left, row, right - left, 1);
	}

	return paths;
};

// Retain only the last clip geometry per source. Never cache frame pixels.
const lastClips = new WeakMap<
	HTMLCanvasElement,
	{matrix: DOMMatrix; width: number; height: number; paths: Path2D[]}
>();
export const getRotatedCanvasClips = (
	src: HTMLCanvasElement,
	m: DOMMatrix,
	width = src.width,
	height = src.height,
) => {
	const previous = lastClips.get(src);
	if (
		previous &&
		previous.width === width &&
		previous.height === height &&
		previous.matrix.a === m.a &&
		previous.matrix.b === m.b &&
		previous.matrix.c === m.c &&
		previous.matrix.d === m.d &&
		previous.matrix.e === m.e &&
		previous.matrix.f === m.f
	)
		return previous.paths;
	const paths = makeRowClips(m, width, height);
	lastClips.set(src, {matrix: m, width, height, paths});
	return paths;
};

// With downsampling, half a destination pixel can cover several source
// texels. Copy that neighborhood at its original resolution and clamp only
// samples beyond the image. Reuse one narrow buffer per axis and clear it
// before each draw, including when the current frame is transparent.
const strips = new WeakMap<
	HTMLCanvasElement,
	{
		vertical: OffscreenCanvasRenderingContext2D | null;
		horizontal: OffscreenCanvasRenderingContext2D | null;
	}
>();
const prepareStrip = (
	src: HTMLCanvasElement,
	vertical: boolean,
	scale: number,
) => {
	const cached = strips.get(src) ?? {vertical: null, horizontal: null};
	const axis = vertical ? 'vertical' : 'horizontal';
	const pad = Math.ceil(scale);
	const width = vertical ? 2 * pad : src.width;
	const height = vertical ? src.height : 2 * pad;
	if (width > src.width || height > src.height) return null;
	let strip = cached[axis];
	if (
		!strip ||
		strip.canvas.width !== width ||
		strip.canvas.height !== height
	) {
		strip = new OffscreenCanvas(width, height).getContext('2d');
		if (!strip) return null;
		strip.imageSmoothingEnabled = false;
		cached[axis] = strip;
		strips.set(src, cached);
	}

	return strip;
};

const drawStrip = (
	ctx: OffscreenCanvasRenderingContext2D,
	src: HTMLCanvasElement,
	{vertical, last}: {vertical: boolean; last: boolean},
	strip: OffscreenCanvasRenderingContext2D,
) => {
	const {width, height} = ctx.canvas;
	const size = vertical ? src.width : src.height;
	const destination = vertical ? width : height;
	const pad = (vertical ? strip.canvas.width : strip.canvas.height) / 2;
	const span = (pad * destination) / size;
	const offset = last ? pad - size : pad;
	const outer = last ? size - 1 : 0;
	const start = (last ? destination : 0) - span;
	const to = last ? pad : 0;
	strip.clearRect(0, 0, strip.canvas.width, strip.canvas.height);
	if (vertical) {
		strip.drawImage(src, offset, 0);
		strip.drawImage(src, outer, 0, 1, src.height, to, 0, pad, src.height);
		ctx.drawImage(strip.canvas, start, 0, 2 * span, height);
	} else {
		strip.drawImage(src, 0, offset);
		strip.drawImage(src, 0, outer, src.width, 1, 0, to, src.width, pad);
		ctx.drawImage(strip.canvas, 0, start, width, 2 * span);
	}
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
		src.width < w ||
		src.height < h ||
		fit.sourceWidth !== src.width ||
		fit.sourceHeight !== src.height ||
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
	const xStrip = src.width > w ? prepareStrip(src, true, src.width / w) : null;
	const yStrip =
		src.height > h ? prepareStrip(src, false, src.height / h) : null;
	if ((src.width > w && !xStrip) || (src.height > h && !yStrip)) return false;
	const paths = getRotatedCanvasClips(src, m, w, h);
	for (const [k, path] of paths.entries()) {
		ctx.save();
		try {
			ctx.resetTransform();
			ctx.clip(path);
			ctx.setTransform(m);
			if (!k) ctx.drawImage(src, 0, 0, w, h);
			else {
				const vertical = k < 3;
				const last = k === 2 || k === 4;
				const strip = vertical ? xStrip : yStrip;
				if (strip) {
					drawStrip(ctx, src, {vertical, last}, strip);
					continue;
				}

				// Only the axis perpendicular to this edge is guaranteed to be 1:1.
				const edge = last ? (vertical ? w : h) - 1 : 0;

				if (vertical)
					ctx.drawImage(src, edge, 0, 1, src.height, edge - 1, 0, 3, h);
				else ctx.drawImage(src, 0, edge, src.width, 1, 0, edge - 1, w, 3);
			}
		} finally {
			ctx.restore();
		}
	}

	return true;
};
