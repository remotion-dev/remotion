import {createRef} from 'react';
import type {CanvasContent} from 'remotion';

export const canvasTabsRef = createRef<{
	closeTab: (content: CanvasContent) => void;
	openTabs: (contents: CanvasContent[]) => void;
}>();
