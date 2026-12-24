import {decodeSvgImage} from './svg-background';
type UrlImageResource =
	| {image: ImageBitmap; blob: Blob}
	| {image: null; vector: HTMLImageElement};

type CacheEntry = {
	promise: Promise<UrlImageResource>;
	usedThisFrame: boolean;
};

export type RasterImageLoaderState = {
	cache: Map<string, CacheEntry>;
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
	const owner = new AbortController();
	const abort = () => owner.abort();
	if (signal?.aborted) abort();
	else signal?.addEventListener('abort', abort, {once: true});

	return {
		cache,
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
		},
	};
};

const validateRasterImageUrl = (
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
	if (signal?.aborted) throw new Error('Raster image embedding was cancelled');
	const abort = () => reader.abort();
	signal?.addEventListener('abort', abort, {once: true});
	try {
		return await new Promise<string>((resolve, reject) => {
			reader.onload = () => resolve(reader.result as string);
			reader.onerror = () => reject(reader.error);
			reader.onabort = () =>
				reject(new Error('Raster image embedding was cancelled'));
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
	const resolvedSrc = validateRasterImageUrl(src, sourceProperty);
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
		if (
			contentType === 'image/svg+xml' &&
			sourceProperty === 'background-image'
		) {
			// Gecko can paint a nested CSS image before its first decode. Validate
			// the original SVG in image mode, keeping author markup out of the DOM.
			const url =
				(await imageBlobDataUrl(blob, controller.signal)) +
				new URL(resolvedSrc).hash;
			return {
				image: null,
				vector: await decodeSvgImage(url, controller.signal),
			};
		}

		if (!contentType.startsWith('image/') || contentType === 'image/svg+xml') {
			throw new Error(
				`Expected a raster image, but received Content-Type "${blob.type || 'unknown'}"`,
			);
		}

		return {image: await createImageBitmap(blob), blob};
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
		if (resource.image) state.images.add(resource.image);
		return resource;
	} catch (error) {
		if (timedOut) {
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

export const getUrlImageResource = ({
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

type RasterImageRequest = Parameters<typeof getUrlImageResource>[0];

const requireRaster = async (request: RasterImageRequest) => {
	const resource = await getUrlImageResource(request);
	if (!resource.image)
		throw new Error(
			'Expected a raster image, but received Content-Type "image/svg+xml"',
		);
	return resource;
};

export const getRasterImage = async (request: RasterImageRequest) => {
	return (await requireRaster(request)).image;
};

// SVG image documents cannot fetch the original URL themselves. Embed the
// bytes already fetched and validated by the incumbent raster resource loader.
export const getEmbeddedRasterImage = async (request: RasterImageRequest) => {
	const {blob, image} = await requireRaster(request);
	return {image, src: await imageBlobDataUrl(blob, request.state.signal)};
};

// An SVG <image> can embed both vector and raster bytes without a bitmap decode.
export const getSvgImageDataUrl = async (request: RasterImageRequest) => {
	const src = validateRasterImageUrl(request.src, request.sourceProperty);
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
