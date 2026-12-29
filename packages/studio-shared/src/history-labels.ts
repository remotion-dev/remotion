import type {InsertableCompositionElement} from './api-requests';

export const getHistoryItemLabel = (count: number, label: string) => {
	if (count > 1) return 'Multi-Item';
	if (
		label.trim() === '' ||
		label === '<Sequence>' ||
		label === '<Remotion.Sequence>'
	) {
		return 'Item';
	}

	return label.startsWith('<') && label.endsWith('>')
		? label.slice(1, -1)
		: label;
};

export const getHistoryFieldLabel = (label: string) => {
	return label
		.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
		.replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
		.replace(/\b(uv|xy|tv|lut)\b/g, (word) => word.toUpperCase())
		.replace(/(^|\s)\p{Ll}/gu, (first) => first.toUpperCase());
};

export const getHistoryEffectLabel = (count: number, label: string | null) => {
	if (count > 1) return 'Multi-Effect';
	if (!label || label === 'effect') return 'Effect';
	return `${getHistoryFieldLabel(label.replace(/\(\)$/, ''))} Effect`;
};

export const getHistoryKeyframeLabel = (count: number) =>
	count > 1 ? 'Multi-Keyframe' : 'Keyframe';

export const getHistoryInsertionLabel = (
	element: InsertableCompositionElement,
): string => {
	if (element.type === 'component') return `${element.componentName} Insertion`;
	return {
		marker: 'Marker Addition',
		track: 'Track Insertion',
		text: 'Text Insertion',
		solid: 'Solid Insertion',
		svg: 'SVG Insertion',
		composition: 'Composition Insertion',
		image: 'Image Insertion',
		video: 'Video Insertion',
		gif: 'GIF Insertion',
		'animated-image': 'Animated Image Insertion',
		audio: 'Audio Insertion',
	}[element.type === 'asset' ? element.assetType : element.type];
};
