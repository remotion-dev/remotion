import type {AssetType} from '@remotion/sdk';
import type {CanvasContent} from 'remotion';
import {isSpecialTab} from './is-special-tab';

export type AssetFileType =
	| 'audio'
	| 'font'
	| 'video'
	| 'image'
	| 'json'
	| 'lut'
	| 'txt'
	| 'other';

export const getPreviewFileType = (fileName: string | null): AssetFileType => {
	if (!fileName) {
		return 'other';
	}

	const audioExtensions = ['mp3', 'wav', 'ogg', 'aac', 'm4a', 'flac'];
	const videoExtensions = [
		'mp4',
		'avi',
		'mkv',
		'mov',
		'webm',
		'm4v',
		'm2ts',
		'm3u8',
	];
	const imageExtensions = [
		'jpg',
		'jpeg',
		'jxl',
		'avif',
		'png',
		'apng',
		'gif',
		'bmp',
		'webp',
		'svg',
	];
	const fontExtensions = ['woff', 'woff2', 'ttf', 'otf', 'eot'];

	const fileExtension = fileName.split('.').pop()?.toLowerCase();
	if (fileExtension === undefined) {
		throw new Error('File extension is undefined');
	}

	if (audioExtensions.includes(fileExtension)) {
		return 'audio';
	}

	if (videoExtensions.includes(fileExtension)) {
		return 'video';
	}

	if (imageExtensions.includes(fileExtension)) {
		return 'image';
	}

	if (fontExtensions.includes(fileExtension)) {
		return 'font';
	}

	if (fileExtension === 'json') {
		return 'json';
	}

	if (fileExtension === 'cube') {
		return 'lut';
	}

	if (fileExtension === 'txt') {
		return 'txt';
	}

	return 'other';
};

export const getAssetPreviewType = (
	name: string,
	assetType: AssetType | null,
): AssetFileType => {
	if (assetType === 'gif' || assetType === 'animated-image') {
		return 'image';
	}

	return assetType ?? getPreviewFileType(name);
};

export type FileContent = Extract<
	CanvasContent,
	{type: 'asset' | 'output' | 'output-blob'}
>;

export const getCanvasFileName = (content: FileContent) => {
	if (content.type === 'asset') {
		return content.asset;
	}

	return content.type === 'output' ? content.path : content.displayName;
};

export const getCanvasFileType = (content: CanvasContent | null) => {
	if (!content || content.type === 'composition' || isSpecialTab(content)) {
		return null;
	}

	return getPreviewFileType(getCanvasFileName(content));
};
