import {staticFile} from 'remotion';
import {addAssetCacheBust} from './add-asset-cache-bust';
import {getStaticAsset} from './detect-asset';
import {
	getAssetPreviewType,
	getCanvasFileName,
	getPreviewFileType,
	type AssetFileType,
	type FileContent,
} from './get-preview-file-type';
import {getTabKey} from './get-tab-key';
import type {Dimensions} from './is-current-selected-still';
import {getEncodedOutputPath} from './output-path';
import {
	getMediaDurationInFrames,
	getMediaMetadata,
	getMediaPreviewClock,
	type MediaMetadata,
} from './use-media-metadata';

export const remotion_outputsBase = window.remotion_outputsBase ?? '';

export const getRenderOutputSrc = (path: string): string => {
	return remotion_outputsBase + getEncodedOutputPath(path);
};

export type AssetMetadata =
	| {
			type: 'not-found';
	  }
	| {
			type: 'metadata-error';
			error: Error;
	  }
	| {
			type: 'found';
			fileType: AssetFileType;
			size: number;
			dimensions: Dimensions | 'none' | null;
			src: string;
			mediaMetadata: MediaMetadata | null;
	  };

export const getAssetPreviewMetadata = ({
	canvasContent,
	metadata,
}: {
	canvasContent: FileContent;
	metadata: AssetMetadata;
}) => {
	if (
		metadata.type !== 'found' ||
		metadata.mediaMetadata === null ||
		!Number.isFinite(metadata.mediaMetadata.duration) ||
		metadata.mediaMetadata.duration <= 0
	) {
		return null;
	}

	const {fileType} = metadata;
	if (fileType !== 'audio' && fileType !== 'video') {
		return null;
	}

	const {dimensions} = metadata;
	if (dimensions === null || dimensions === 'none') {
		return null;
	}

	const {fps, videoTiming} = getMediaPreviewClock(metadata.mediaMetadata);
	const {duration} = metadata.mediaMetadata;
	const durationInFrames =
		typeof videoTiming?.durationInFrames === 'number' &&
		videoTiming.startTime === 0 &&
		metadata.mediaMetadata.hasAudioTrack === false &&
		metadata.mediaMetadata.fps !== null
			? videoTiming.durationInFrames
			: getMediaDurationInFrames(duration, fps);

	return {
		content: canvasContent,
		id: getTabKey(canvasContent),
		src: metadata.src,
		width: dimensions.width,
		height: dimensions.height,
		fps,
		durationInFrames,
		props: {},
		defaultCodec: null,
		defaultOutName: null,
		defaultVideoImageFormat: null,
		defaultPixelFormat: null,
		defaultProResProfile: null,
		defaultSampleRate: metadata.mediaMetadata.sampleRate,
	};
};

export const getAssetMetadata = async ({
	canvasContent,
	addTime,
	signal,
}: {
	canvasContent: FileContent;
	addTime: boolean;
	signal: AbortSignal;
}): Promise<AssetMetadata> => {
	try {
		let src: string;
		let size: number | null = null;
		if (canvasContent.type === 'output-blob') {
			const blob = await canvasContent.getBlob();
			signal.throwIfAborted();
			src = URL.createObjectURL(blob);
			signal.addEventListener('abort', () => URL.revokeObjectURL(src), {
				once: true,
			});
			size = canvasContent.sizeInBytes;
		} else if (canvasContent.type === 'asset') {
			src = staticFile(canvasContent.asset);
			const file = window.remotion_staticFiles.find(
				(f) => f.name === canvasContent.asset && f.src === src,
			);
			size = file?.sizeInBytes ?? null;
		} else {
			src = getRenderOutputSrc(canvasContent.path);
		}

		let fetchedAt = Date.now();

		if (size === null) {
			const file = await fetch(src, {
				method: 'HEAD',
				cache: 'no-store',
				signal,
			});

			if (file.status === 404) {
				return {type: 'not-found'};
			}

			if (file.status !== 200) {
				throw new Error(
					`Expected status code 200 or 404 for file, got ${file.status}`,
				);
			}

			const contentLength = file.headers.get('content-length');

			if (!contentLength) {
				throw new Error('Unexpected error: content-length is null');
			}

			size = Number(contentLength);
			const mtime = file.headers.get('x-remotion-file-mtime');
			if (canvasContent.type === 'output' && mtime !== null) {
				fetchedAt = Number(mtime);
			}
		}

		const srcWithTime = addTime ? addAssetCacheBust({fetchedAt, src}) : src;

		const detected =
			canvasContent.type === 'asset'
				? await getStaticAsset(canvasContent.asset)
				: null;
		signal.throwIfAborted();
		const fileType =
			canvasContent.type === 'asset'
				? getAssetPreviewType(canvasContent.asset, detected?.assetType ?? null)
				: getPreviewFileType(getCanvasFileName(canvasContent));

		if (fileType === 'video' || fileType === 'audio') {
			const mediaMetadata = detected
				? detected.mediaMetadata
				: await getMediaMetadata(srcWithTime);
			if (mediaMetadata === null) {
				throw new Error(`Could not read media metadata for ${src}`);
			}

			const width = mediaMetadata.width ?? 1920;
			const height = mediaMetadata.height ?? 1080;
			return {
				type: 'found',
				fileType,
				size,
				dimensions: {width, height},
				src: srcWithTime,
				mediaMetadata,
			};
		}

		if (canvasContent.type === 'output-blob') {
			return {
				type: 'found',
				fileType,
				size,
				dimensions: {width: canvasContent.width, height: canvasContent.height},
				src,
				mediaMetadata: null,
			};
		}

		if (fileType === 'image') {
			const resolution = await new Promise<AssetMetadata>((resolve, reject) => {
				const img = new Image();
				img.onload = () => {
					resolve({
						type: 'found',
						fileType,
						size,
						dimensions: {width: img.width, height: img.height},
						src: srcWithTime,
						mediaMetadata: null,
					});
				};

				img.onerror = () => {
					reject(new Error('Failed to load image'));
				};

				img.src = srcWithTime;
			});
			return resolution;
		}

		return {
			type: 'found',
			fileType,
			dimensions: 'none',
			size,
			src: srcWithTime,
			mediaMetadata: null,
		};
	} catch (err) {
		return {
			type: 'metadata-error',
			error: err instanceof Error ? err : new Error(String(err)),
		};
	}
};
