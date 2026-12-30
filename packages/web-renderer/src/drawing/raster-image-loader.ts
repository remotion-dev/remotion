import {getLocalSvgFragmentId} from './local-svg-fragment';
import {parseNativeImageSource} from './parse-image-source';
import {decodeSvgImage, type SvgImageResource} from './svg-background';

type UrlImageResource =
	| {image: ImageBitmap; blob: Blob; dataUrl: Promise<string> | null}
	| SvgImageResource;

type CacheEntry = {
	promise: Promise<UrlImageResource>;
	usedThisFrame: boolean;
};

export type RasterImageLoaderState = {
	cache: Map<string, CacheEntry>;
	timedOutBackgrounds: Set<string>;
	failedNativeImages: Set<string>;
	images: Set<ImageBitmap>;
	signal: AbortSignal | null;
	timeoutInMilliseconds: number;
	finishFrame: () => void;
	[Symbol.dispose]: () => void;
};

export const makeRasterImageLoaderState = ({
	signal,
	timeoutInMilliseconds,
}: {
	signal: AbortSignal | null;
	timeoutInMilliseconds: number;
}): RasterImageLoaderState => {
	const images = new Set<ImageBitmap>();
	const cache = new Map<string, CacheEntry>();
	const timedOutBackgrounds = new Set<string>();
	const failedNativeImages = new Set<string>();
	const owner = new AbortController();
	const abort = () => owner.abort();
	if (signal?.aborted) abort();
	else signal?.addEventListener('abort', abort, {once: true});

	return {
		cache,
		timedOutBackgrounds,
		failedNativeImages,
		images,
		signal: owner.signal,
		timeoutInMilliseconds,
		finishFrame: () => {
			for (const [src, entry] of cache) {
				if (entry.usedThisFrame) {
					entry.usedThisFrame = false;
					continue;
				}

				cache.delete(src);
				entry.promise.then(
					({image}) => {
						if (image && images.delete(image)) image.close();
					},
					() => undefined,
				);
			}
		},
		[Symbol.dispose]: () => {
			owner.abort();
			signal?.removeEventListener('abort', abort);
			for (const image of images) {
				image.close();
			}

			images.clear();
			cache.clear();
			timedOutBackgrounds.clear();
			failedNativeImages.clear();
		},
	};
};

export const waitForNativeImage = async (
	element: Element,
	layer: string,
	property: 'mask-image' | 'background-image',
	{signal, timeoutInMilliseconds, failedNativeImages}: RasterImageLoaderState,
) => {
	const source = await parseNativeImageSource(layer);
	if (!source?.url || getLocalSvgFragmentId(source.url, element) !== null)
		return;
	const src = source.url;
	const key = property + ':' + src;
	if (failedNativeImages.has(key)) return;
	signal?.throwIfAborted();
	const image = new Image();
	// CSS masks use anonymous CORS. Background images use the default image request.
	if (property === 'mask-image') image.crossOrigin = 'anonymous';
	image.src = src;
	if (image.complete) return;

	const timeout = AbortSignal.timeout(timeoutInMilliseconds);
	const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
	return new Promise<void>((resolve, reject) => {
		const abort = () => {
			image.removeAttribute('src');
			reject(
				signal?.reason ??
					new Error(
						`Timed out loading ${property} URL after ${timeoutInMilliseconds}ms: ${src}`,
					),
			);
		};

		const done = () => {
			stop.removeEventListener('abort', abort);
			resolve();
		};

		stop.addEventListener('abort', abort, {once: true});
		// Let Chromium paint failed CSS images according to the property.
		image.onload = done;
		image.onerror = () => {
			if (!stop.aborted) failedNativeImages.add(key);
			done();
		};
	});
};

const validateImageUrl = (
	src: string,
	sourceProperty: 'mask-image' | 'background-image',
) => {
	const url = new URL(src, document.baseURI);
	if (url.protocol === 'data:' || url.protocol === 'blob:') {
		return url.href;
	}

	if (
		(url.protocol === 'http:' || url.protocol === 'https:') &&
		url.origin === window.location.origin
	) {
		return url.href;
	}

	throw new Error(
		`@remotion/web-renderer only supports same-origin, data:, and blob: ${sourceProperty} URLs. Received: ${url.href}`,
	);
};

const fetchImageBlob = async (resolvedSrc: string, signal: AbortSignal) => {
	const response = await fetch(resolvedSrc, {
		credentials: 'same-origin',
		signal,
	});
	if (!response.ok) {
		throw new Error(`HTTP ${response.status} ${response.statusText}`);
	}

	return response.blob();
};

export const imageBlobDataUrl = async (
	blob: Blob,
	signal: AbortSignal | null,
) => {
	const reader = new FileReader();
	if (signal?.aborted) throw new Error('Image embedding was cancelled');
	const abort = () => reader.abort();
	signal?.addEventListener('abort', abort, {once: true});
	try {
		return await new Promise<string>((resolve, reject) => {
			reader.onload = () => resolve(reader.result as string);
			reader.onerror = () => reject(reader.error);
			reader.onabort = () => reject(new Error('Image embedding was cancelled'));
			reader.readAsDataURL(blob);
		});
	} finally {
		signal?.removeEventListener('abort', abort);
	}
};

const loadUrlImage = async ({
	src,
	state,
	sourceProperty,
}: {
	src: string;
	sourceProperty: 'mask-image' | 'background-image';
	state: RasterImageLoaderState;
}) => {
	const resolvedSrc = validateImageUrl(src, sourceProperty);
	if (state.signal?.aborted) {
		throw new Error(
			`Loading ${sourceProperty} URL was cancelled: ${resolvedSrc}`,
		);
	}

	const controller = new AbortController();
	let timedOut = false;
	const onAbort = () => controller.abort();
	state.signal?.addEventListener('abort', onAbort, {once: true});
	const timeout = window.setTimeout(() => {
		timedOut = true;
		controller.abort();
	}, state.timeoutInMilliseconds);

	const operation = (async () => {
		const blob = await fetchImageBlob(resolvedSrc, controller.signal);
		const contentType = blob.type.toLowerCase().split(';')[0];
		if (contentType === 'image/svg+xml') {
			// Decode in image mode before using the SVG as a nested CSS image.
			// The source markup never enters the live document.
			const url =
				(await imageBlobDataUrl(blob, controller.signal)) +
				new URL(resolvedSrc).hash;
			return {
				image: null,
				vector: await decodeSvgImage(url, controller.signal),
				layout: null,
			};
		}

		if (!contentType.startsWith('image/')) {
			throw new Error(
				`Expected an image, but received Content-Type "${blob.type || 'unknown'}"`,
			);
		}

		return {image: await createImageBitmap(blob), blob, dataUrl: null};
	})();
	operation.then(
		(resource) => {
			if (controller.signal.aborted) {
				resource.image?.close();
			}
		},
		() => undefined,
	);
	const aborted = new Promise<never>((_, reject) => {
		controller.signal.addEventListener(
			'abort',
			() => reject(new Error(`${sourceProperty} loading was aborted`)),
			{once: true},
		);
	});

	try {
		const resource = await Promise.race([operation, aborted]);
		state.timedOutBackgrounds.delete(src);
		if (resource.image) state.images.add(resource.image);
		return resource;
	} catch (error) {
		if (timedOut) {
			// A mixed background can keep rendering without this layer.
			// Don't wait for the same timeout on every frame of the export.
			if (sourceProperty === 'background-image' && !state.signal?.aborted) {
				state.timedOutBackgrounds.add(src);
			}

			throw new Error(
				`Timed out loading ${sourceProperty} URL after ${state.timeoutInMilliseconds}ms: ${resolvedSrc}`,
			);
		}

		if (state.signal?.aborted) {
			throw new Error(
				`Loading ${sourceProperty} URL was cancelled: ${resolvedSrc}`,
			);
		}

		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(
			`Could not load ${sourceProperty} URL ${resolvedSrc}: ${detail}`,
		);
	} finally {
		window.clearTimeout(timeout);
		state.signal?.removeEventListener('abort', onAbort);
	}
};

const getCachedImage = ({
	src,
	state,
	sourceProperty,
}: {
	src: string;
	sourceProperty: 'mask-image' | 'background-image';
	state: RasterImageLoaderState;
}) => {
	const cached = state.cache.get(src);
	if (cached) {
		cached.usedThisFrame = true;
		return cached.promise;
	}

	const promise = loadUrlImage({src, state, sourceProperty});
	state.cache.set(src, {promise, usedThisFrame: true});
	promise.catch(() => {
		if (state.cache.get(src)?.promise === promise) state.cache.delete(src);
	});
	return promise;
};

type UrlImageRequest = Parameters<typeof getCachedImage>[0];

export const getUrlImageResource = async (request: UrlImageRequest) => {
	const resource = await getCachedImage(request);
	// A fragment may identify an external <mask>, which is not an image.
	// Check after lookup because a background can share this cache entry.
	if (
		!resource.image &&
		request.sourceProperty === 'mask-image' &&
		new URL(request.src, document.baseURI).hash
	) {
		throw new Error('External SVG mask fragments are not supported');
	}

	return resource;
};

// Resolution descriptors scale raster pixels. SVGs retain their own sizing.
export const rasterSize = (image: ImageBitmap, density: number) => ({
	width: image.width / density,
	height: image.height / density,
});

// Embed only the selected source. An isolated SVG cannot fetch the original
// URL itself, and CSS still needs the selected resolution for auto sizing.
export const getEmbeddedUrlImage = async (
	request: UrlImageRequest & {density: number},
) => {
	const resource = await getUrlImageResource(request);
	const {signal} = request.state;
	if (signal?.aborted) throw new Error('Image embedding was cancelled');

	if (!resource.image) {
		return {css: `url("${resource.vector.src}")`, intrinsicSize: null};
	}

	resource.dataUrl ??= imageBlobDataUrl(resource.blob, signal).catch((err) => {
		resource.dataUrl = null;
		throw err;
	});
	const url = `url("${await resource.dataUrl}")`;
	const {density} = request;
	return {
		css: density === 1 ? url : `image-set(${url} ${density}x)`,
		intrinsicSize: rasterSize(resource.image, density),
	};
};

// An SVG <image> can embed both vector and raster bytes without a bitmap decode.
export const getSvgImageDataUrl = async (request: UrlImageRequest) => {
	const src = validateImageUrl(request.src, request.sourceProperty);
	const timeout = AbortSignal.timeout(request.state.timeoutInMilliseconds);
	const signal = request.state.signal
		? AbortSignal.any([timeout, request.state.signal])
		: timeout;
	const blob = await fetchImageBlob(src, signal);
	if (!blob.type.toLowerCase().startsWith('image/'))
		throw new Error('Expected an image for SVG mask dependency: ' + src);
	const url = await imageBlobDataUrl(blob, signal);
	return url + new URL(src).hash;
};
