import type {RasterImageLoaderState} from './raster-image-loader';

export const decodeSvgImage = async (src: string, signal: AbortSignal) => {
	signal.throwIfAborted();
	const image = new Image();
	const abort = () => image.removeAttribute('src');
	signal.addEventListener('abort', abort, {once: true});
	try {
		image.src = src;
		await image.decode();
		signal.throwIfAborted();
		return image;
	} finally {
		signal.removeEventListener('abort', abort);
	}
};

// Entries follow the export's source cache. Keep only the most recent
// layout so animated positions do not retain an image per frame.
const layouts = new WeakMap<
	HTMLImageElement,
	{key: string; image: HTMLImageElement}
>();

// A viewBox can have an aspect ratio without intrinsic dimensions. Lay out
// the CSS background in the measured box so the image stays vector until paint.
export const svgBackground = async ({
	source,
	state,
	backgroundPosition,
	backgroundSize,
	backgroundRepeat,
	positioningArea: area,
	boundingRect: box,
	pixelated,
	colorScheme,
}: {
	source: HTMLImageElement;
	state: RasterImageLoaderState;
	backgroundPosition: string;
	backgroundSize: string;
	backgroundRepeat: string;
	positioningArea: DOMRect;
	boundingRect: DOMRect;
	pixelated: boolean;
	colorScheme: string;
}) => {
	const key = JSON.stringify([
		box.width,
		box.height,
		area.left - box.left,
		area.top - box.top,
		area.width,
		area.height,
		backgroundPosition,
		backgroundSize,
		backgroundRepeat,
		pixelated,
		colorScheme,
	]);
	const cached = layouts.get(source);
	if (cached?.key === key) return cached.image;
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('width', String(box.width));
	svg.setAttribute('height', String(box.height));
	const foreign = document.createElementNS(svg.namespaceURI, 'foreignObject');
	foreign.setAttribute('width', '100%');
	foreign.setAttribute('height', '100%');
	const layer = document.createElement('div');
	// Padding lets tiles paint outside their positioning area. When the
	// clip is smaller instead, move the positioning box under the viewport.
	const left = Math.min(box.left, area.left);
	const top = Math.min(box.top, area.top);
	Object.assign(layer.style, {
		position: 'absolute',
		left: left - box.left + 'px',
		top: top - box.top + 'px',
		width: area.width + 'px',
		height: area.height + 'px',
		paddingTop: area.top - top + 'px',
		paddingLeft: area.left - left + 'px',
		paddingRight: Math.max(0, box.right - area.right) + 'px',
		paddingBottom: Math.max(0, box.bottom - area.bottom) + 'px',
		backgroundImage: 'url("' + source.src + '")',
		backgroundOrigin: 'content-box',
		backgroundPosition,
		backgroundSize,
		backgroundRepeat,
		colorScheme,
		imageRendering: pixelated ? 'pixelated' : 'auto',
	});
	foreign.append(layer);
	svg.append(foreign);
	const timeout = AbortSignal.timeout(state.timeoutInMilliseconds);
	const signal = state.signal
		? AbortSignal.any([state.signal, timeout])
		: timeout;
	const image = await decodeSvgImage(
		'data:image/svg+xml,' +
			encodeURIComponent(new XMLSerializer().serializeToString(svg)),
		signal,
	);
	layouts.set(source, {key, image});
	return image;
};
