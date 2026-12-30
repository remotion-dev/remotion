import {getAssetType, type AssetType} from '@remotion/sdk';
import {
	detectFileType,
	isImageFileType,
	type ImageFileType,
} from '@remotion/studio-shared';
import {useEffect, useState} from 'react';
import {staticFile} from 'remotion';
import {getStaticFiles, type StaticFile} from '../api/get-static-files';
import {addAssetCacheBust} from './add-asset-cache-bust';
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

const readAssetBytes = async (name: string, src: string) => {
	try {
		// Animation chunks can occur past the header.
		const response = await fetch(
			src,
			/\.(?:apng|png|webp)$/i.test(name)
				? {}
				: {headers: {Range: 'bytes=0-65535'}},
		);
		return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
	} catch {
		return null;
	}
};

export const detectAsset = async ({
	name,
	src,
	contents,
}: {
	name: string;
	src: string;
	contents: Uint8Array | null;
}): Promise<DetectedAsset | null> => {
	const media = await probeMediaTracks(src);
	if (media) {
		return {...media, image: null};
	}

	const bytes = contents ?? (await readAssetBytes(name, src));
	const assetType =
		getAssetType({src: name, contents: bytes}) ??
		getAssetType({src: name, contents: null});
	if (assetType === null) {
		return null;
	}

	const fileType = bytes && detectFileType(bytes);
	return {
		assetType,
		image: fileType && isImageFileType(fileType) ? fileType : null,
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
		return detectAsset({name, src: staticFile(name), contents: null});
	}

	const cached = cache.get(file);
	if (cached) {
		return cached;
	}

	const src = addAssetCacheBust({src: file.src, fetchedAt: file.lastModified});
	const request = detectAsset({name, src, contents: null})
		.then((asset) => {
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
