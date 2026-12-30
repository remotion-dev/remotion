import type {CanvasContent} from 'remotion';

export const isSpecialTab = (content: CanvasContent | null) =>
	content?.type === 'elements' ||
	content?.type === 'settings' ||
	content?.type === 'new';
