import type {
	FileType,
	InsertableCompositionElement,
} from '@remotion/studio-shared';

export type InsertableAssetElement = Extract<
	InsertableCompositionElement,
	{type: 'asset'}
>;

export const getAssetElement = ({
	fileType,
	src,
}: {
	fileType: FileType;
	src: string;
}): InsertableAssetElement | null => {
	if (fileType.type === 'webp' && fileType.animated) {
		return {
			type: 'asset',
			assetType: 'animated-image',
			src,
			srcType: 'static',
			dimensions: fileType.dimensions,
			durationInFrames: null,
			position: null,
		};
	}

	if (
		fileType.type === 'png' ||
		fileType.type === 'jpeg' ||
		fileType.type === 'jxl' ||
		fileType.type === 'webp' ||
		fileType.type === 'bmp'
	) {
		return {
			type: 'asset',
			assetType: 'image',
			src,
			srcType: 'static',
			dimensions: fileType.dimensions,
			durationInFrames: null,
			position: null,
		};
	}

	if (fileType.type === 'apng') {
		return {
			type: 'asset',
			assetType: 'animated-image',
			src,
			srcType: 'static',
			dimensions: fileType.dimensions,
			durationInFrames: null,
			position: null,
		};
	}

	if (fileType.type === 'gif') {
		return {
			type: 'asset',
			assetType: 'gif',
			src,
			srcType: 'static',
			dimensions: fileType.dimensions,
			durationInFrames: null,
			position: null,
		};
	}

	if (
		fileType.type === 'riff' ||
		fileType.type === 'webm' ||
		fileType.type === 'iso-base-media' ||
		fileType.type === 'transport-stream'
	) {
		return {
			type: 'asset',
			assetType: 'video',
			src,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		};
	}

	if (
		fileType.type === 'wav' ||
		fileType.type === 'mp3' ||
		fileType.type === 'aac' ||
		fileType.type === 'flac'
	) {
		return {
			type: 'asset',
			assetType: 'audio',
			src,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		};
	}

	return null;
};

export const getAssetElementFromPath = (
	assetPath: string,
): InsertableAssetElement | null => {
	if (!assetPath || assetPath.includes('\\')) {
		return null;
	}

	const extension = assetPath.split('.').pop()?.toLowerCase();
	if (!extension || extension === assetPath.toLowerCase()) {
		return null;
	}

	if (['png', 'jpg', 'jpeg', 'jxl', 'webp', 'bmp', 'svg'].includes(extension)) {
		return {
			type: 'asset',
			assetType: 'image',
			src: assetPath,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		};
	}

	if (extension === 'apng') {
		return {
			type: 'asset',
			assetType: 'animated-image',
			src: assetPath,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		};
	}

	if (extension === 'gif') {
		return {
			type: 'asset',
			assetType: 'gif',
			src: assetPath,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		};
	}

	if (['mp4', 'm4v', 'mov', 'avi', 'webm', 'ts', 'm2ts'].includes(extension)) {
		return {
			type: 'asset',
			assetType: 'video',
			src: assetPath,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		};
	}

	if (['wav', 'mp3', 'aac', 'flac'].includes(extension)) {
		return {
			type: 'asset',
			assetType: 'audio',
			src: assetPath,
			srcType: 'static',
			dimensions: null,
			durationInFrames: null,
			position: null,
		};
	}

	return null;
};

export const getAssetElementForDroppedFile = ({
	fileType,
	src,
}: {
	fileType: FileType;
	src: string;
}): InsertableAssetElement | null => {
	const detectedElement = getAssetElement({fileType, src});
	if (detectedElement !== null) {
		return detectedElement;
	}

	if (fileType.type !== 'unknown' || !src.toLowerCase().endsWith('.svg')) {
		return null;
	}

	return getAssetElementFromPath(src);
};

export const assetTypeHasDuration = (
	assetType: InsertableAssetElement['assetType'],
) => assetType !== 'image';
