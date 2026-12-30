import {
	detectFileType,
	getImageAssetType,
	isImageFileType,
	type InsertableCompositionElement,
} from '@remotion/studio-shared';

export type AssetType = Extract<
	InsertableCompositionElement,
	{type: 'asset'}
>['assetType'];

const getAssetTypeFromPath = (path: string): AssetType | null => {
	if (!path || path.includes('\\')) {
		return null;
	}

	const extension = path.split('.').pop()?.toLowerCase();
	if (!extension || extension === path.toLowerCase()) {
		return null;
	}

	if (
		['png', 'jpg', 'jpeg', 'jxl', 'avif', 'webp', 'bmp', 'svg'].includes(
			extension,
		)
	) {
		return 'image';
	}

	if (extension === 'apng') {
		return 'animated-image';
	}

	if (extension === 'gif') {
		return 'gif';
	}

	if (['mp4', 'm4v', 'mov', 'avi', 'webm', 'm2ts'].includes(extension)) {
		return 'video';
	}

	if (['wav', 'mp3', 'm4a', 'aac', 'flac'].includes(extension)) {
		return 'audio';
	}

	return null;
};

/**
 * What kind of media a file is, as `addElement()` of `@remotion/codemods`
 * expects it. `null` if the file cannot become a layer.
 *
 * The file signature identifies the container. Audio-only MP4 (including
 * M4A) and WebM files can return `video` when passing bytes. Inspect the
 * tracks with Mediabunny when you need to distinguish these files.
 */
export const getAssetType = ({
	src,
	contents,
}: {
	/** File name, path or `pathname` of a URL. */
	readonly src: string;
	/** The first bytes of the file, or `null` to decide by the ending of `src`. */
	readonly contents: Uint8Array | null;
}): AssetType | null => {
	if (contents === null) {
		return getAssetTypeFromPath(src);
	}

	const fileType = detectFileType(contents);
	if (isImageFileType(fileType)) {
		return getImageAssetType(fileType);
	}

	if (
		fileType.type === 'riff' ||
		fileType.type === 'webm' ||
		fileType.type === 'iso-base-media' ||
		fileType.type === 'transport-stream'
	) {
		return 'video';
	}

	if (
		fileType.type === 'wav' ||
		fileType.type === 'mp3' ||
		fileType.type === 'aac' ||
		fileType.type === 'flac'
	) {
		return 'audio';
	}

	// An SVG is text and cannot be recognized by its first bytes.
	return fileType.type === 'unknown' && src.toLowerCase().endsWith('.svg')
		? getAssetTypeFromPath(src)
		: null;
};
