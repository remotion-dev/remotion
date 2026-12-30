import {getAssetType, type AssetType} from '@remotion/sdk';
import {
	detectFileType,
	getImageAssetType,
	isImageFileType,
	scanPngChunks,
	type ImageFileType,
} from '@remotion/studio-shared';
import {useEffect, useState} from 'react';
import {staticFile} from 'remotion';
import {getStaticFiles, type StaticFile} from '../api/get-static-files';
import {addAssetCacheBust} from './add-asset-cache-bust';
import {getPreviewFileType} from './get-preview-file-type';
import {cacheImageMetadata} from './use-image-metadata';
import {
	getMediaMetadata,
	probeMediaTracks,
	type MediaMetadata,
} from './use-media-metadata';

export type DetectedAsset = {
	assetType: AssetType;
	image: ImageFileType | null;
	mediaMetadata: MediaMetadata | null;
};

const headerSize = 64 * 1024;

const createAssetRangeReader = (src: string) => {
	let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
	let position = 0;
	let pending: Uint8Array = new Uint8Array(0);
	let previous: Uint8Array = new Uint8Array(0);

	const read = async (offset: number) => {
		if (!reader) {
			const response = await fetch(src, {
				headers: {Range: `bytes=${offset}-${offset + headerSize - 1}`},
			});
			if (!response.ok || !response.body) {
				return null;
			}

			if (response.status === 206) {
				return new Uint8Array(await response.arrayBuffer());
			}

			// If the server ignores Range, continue from the same stream.
			reader = response.body.getReader();
		}

		const bytes = new Uint8Array(headerSize);
		if (offset < position) {
			// The next PNG chunk header straddles two reads.
			bytes.set(previous.subarray(offset - position));
		}

		while (position < offset + headerSize) {
			if (pending.length === 0) {
				const {done, value} = await reader.read();
				if (done) {
					break;
				}

				pending = value;
			}

			const length = Math.min(pending.length, offset + headerSize - position);
			bytes.set(
				pending.subarray(Math.max(0, offset - position), length),
				Math.max(0, position - offset),
			);
			pending = pending.subarray(length);
			position += length;
		}

		previous = bytes.subarray(0, Math.max(0, position - offset));
		return previous;
	};

	return {
		read: (offset: number) => read(offset).catch(() => null),
		cancel: () => reader?.cancel().catch(() => undefined),
	};
};

const readAssetHeader = async (src: string, size: number | null) => {
	const reader = createAssetRangeReader(src);
	try {
		const bytes = await reader.read(0);
		const fileType = bytes && detectFileType(bytes);
		const image = fileType && isImageFileType(fileType) ? fileType : null;
		if (!bytes || image?.type !== 'png' || bytes.length === size) {
			return {bytes, image};
		}

		let offset = 0;
		let result = scanPngChunks(bytes, 8);
		while (typeof result === 'number') {
			offset += result;
			if (size !== null && offset + 8 > size) {
				break;
			}

			const range = await reader.read(offset);
			if (!range || range.length < 8) {
				break;
			}

			result = scanPngChunks(range, 0);
		}

		if (result === 'apng') {
			return {
				bytes,
				image: {type: 'apng', dimensions: image.dimensions} as const,
			};
		}

		return {bytes, image};
	} finally {
		await reader.cancel();
	}
};

export const detectAsset = async ({
	name,
	src,
	size,
}: {
	name: string;
	src: string;
	size: number | null;
}): Promise<DetectedAsset | null> => {
	const previewType = getPreviewFileType(name);
	const header =
		previewType === 'audio' || previewType === 'video'
			? null
			: await readAssetHeader(src, size);

	// Avoid opening a speculative media stream for a known image. AVIF can
	// contain video tracks, so let Mediabunny check those before deciding.
	if (!header?.image || header.image.type === 'avif') {
		const media = await probeMediaTracks(src);
		if (media) {
			return {...media, image: null};
		}
	}

	const {bytes, image} = header ?? (await readAssetHeader(src, size));
	if (image) {
		return {assetType: getImageAssetType(image), image, mediaMetadata: null};
	}

	const assetType =
		getAssetType({src: name, contents: bytes}) ??
		getAssetType({src: name, contents: null});
	if (assetType === null) {
		return null;
	}

	return {
		assetType,
		image: null,
		mediaMetadata:
			assetType === 'audio' || assetType === 'video'
				? await getMediaMetadata(src)
				: null,
	};
};

const cache = new WeakMap<StaticFile, Promise<DetectedAsset | null>>();

export const getStaticAsset = (name: string) => {
	const file = getStaticFiles()?.find((entry) => entry.name === name);
	if (!file) {
		return detectAsset({name, src: staticFile(name), size: null});
	}

	const cached = cache.get(file);
	if (cached) {
		return cached;
	}

	const src = addAssetCacheBust({src: file.src, fetchedAt: file.lastModified});
	const request = detectAsset({name, src, size: file.sizeInBytes})
		.then((asset) => {
			if (asset?.image) {
				cacheImageMetadata(file.src, asset.image);
			}

			if (
				(asset?.assetType === 'audio' || asset?.assetType === 'video') &&
				!asset.mediaMetadata
			) {
				cache.delete(file);
			}

			return asset;
		})
		.catch((error) => {
			cache.delete(file);
			throw error;
		});
	cache.set(file, request);
	return request;
};

export const useDetectedAsset = (file: StaticFile | null) => {
	const [result, setResult] = useState<{
		file: StaticFile;
		asset: DetectedAsset | null;
	} | null>(null);
	useEffect(() => {
		if (!file) {
			return;
		}

		let cancelled = false;
		getStaticAsset(file.name)
			.then((asset) => {
				if (!cancelled) {
					setResult({file, asset});
				}
			})
			.catch(() => undefined);

		return () => {
			cancelled = true;
		};
	}, [file]);

	return result?.file === file ? result.asset : null;
};
