import type {ObjectFitResult} from './calculate-object-fit';

type Coverage = 'area' | 'center';

// Keep the interior on the bitmap's original sampling grid. At most
// two pixels per axis need a clamped sample and separate coverage.
const getSpans = ({
	start,
	length,
	origin,
	size,
	sourceSize,
	sourceStart,
	coverage,
}: {
	start: number;
	length: number;
	origin: number;
	size: number;
	sourceSize: number;
	sourceStart: number;
	coverage: Coverage;
}) => {
	const end = start + length;
	const from =
		coverage === 'area' || origin < start
			? Math.floor(start)
			: Math.ceil(start - 0.5);
	const to =
		coverage === 'area' || origin + size > end
			? Math.ceil(end)
			: Math.ceil(end - 0.5);
	const first = Math.min(to, Math.max(from, Math.ceil(origin)));
	const last = Math.max(first, Math.min(to, Math.floor(origin + size)));

	// drawImage antialiases partial pixels against the background. Sample
	// these edge pixels separately at their centers, clamped to the source.
	const edge = (pixel: number) => ({
		clip: pixel,
		length: 1,
		alpha:
			coverage === 'area'
				? Math.min(end, pixel + 1) - Math.max(start, pixel)
				: 1,
		source:
			sourceStart +
			Math.max(
				0,
				Math.min(
					sourceSize - 1,
					((pixel + 0.5 - origin) * sourceSize) / size - 0.5,
				),
			),
		sourceSize: 1,
		origin: pixel,
		size: 1,
	});
	const spans = [];
	if (from < first) spans.push(edge(from));
	if (first < last)
		spans.push({
			clip: first,
			length: last - first,
			alpha: 1,
			source: sourceStart,
			sourceSize,
			origin,
			size,
		});
	if (last < to) spans.push(edge(last));
	return spans;
};

// A texture covers the pixel centers inside its fitted bounds. A cropped
// image also needs the fraction of each boundary pixel inside the clip.
// Splitting the edges keeps the original source mapping for the interior.
export const drawFittedBitmap = ({
	ctx,
	bitmap,
	fit,
	crop,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	bitmap: HTMLCanvasElement | OffscreenCanvas;
	fit: ObjectFitResult;
	crop: DOMRect | null;
}) => {
	const m = ctx.getTransform();
	if (
		(crop && (crop.width < 1 || crop.height < 1)) ||
		m.d <= 0 ||
		m.a <= 0 ||
		m.b !== 0 ||
		m.c !== 0 ||
		!ctx.imageSmoothingEnabled ||
		ctx.filter !== 'none' ||
		ctx.globalCompositeOperation !== 'source-over' ||
		ctx.shadowColor !== 'rgba(0, 0, 0, 0)'
	) {
		return false;
	}

	// Match the canvas float32 coordinates after applying the layer offset.
	const x = Math.fround(m.a * fit.destX + m.e);
	const y = Math.fround(m.d * fit.destY + m.f);
	const width = m.a * fit.destWidth;
	const height = m.d * fit.destHeight;
	if ([x, y, x + width, y + height].every(Number.isInteger)) return false;

	const coverage = crop ? 'area' : 'center';
	const originX = crop ? x : Math.fround(m.a * fit.bitmap.x + m.e);
	const originY = crop ? y : Math.fround(m.d * fit.bitmap.y + m.f);
	const fullWidth = crop ? width : fit.bitmap.width * m.a;
	const fullHeight = crop ? height : fit.bitmap.height * m.d;

	const columns = getSpans({
		coverage,
		start: x,
		length: width,
		origin: originX,
		size: fullWidth,
		sourceSize: crop?.width ?? bitmap.width,
		sourceStart: crop?.x ?? 0,
	});
	const rows = getSpans({
		coverage,
		start: y,
		length: height,
		origin: originY,
		size: fullHeight,
		sourceSize: crop?.height ?? bitmap.height,
		sourceStart: crop?.y ?? 0,
	});
	for (const column of columns) {
		for (const row of rows) {
			const clip = new Path2D();
			clip.rect(column.clip, row.clip, column.length, row.length);
			ctx.save();
			try {
				ctx.resetTransform();
				ctx.clip(clip);
				if (crop) ctx.globalAlpha *= column.alpha * row.alpha;
				ctx.drawImage(
					bitmap,
					column.source,
					row.source,
					column.sourceSize,
					row.sourceSize,
					column.origin,
					row.origin,
					column.size,
					row.size,
				);
			} finally {
				ctx.restore();
			}
		}
	}

	return true;
};
