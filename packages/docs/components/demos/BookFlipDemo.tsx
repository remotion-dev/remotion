import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BookFlipTransitionPreview} from '../transitions/book-flip-preview';
import {HtmlInCanvasDocsVideoFallback} from './HtmlInCanvasDocsVideoFallback';
import {useHtmlInCanvasDocsDemoBranch} from './useHtmlInCanvasDocsDemoBranch';

export const BookFlipDocsDemo: React.FC = () => {
	const branch = useHtmlInCanvasDocsDemoBranch();

	if (branch === 'pending') {
		return <AbsoluteFill style={{backgroundColor: '#000'}} />;
	}

	if (branch === 'fallback') {
		return (
			<HtmlInCanvasDocsVideoFallback src="https://remotion.media/transitions/previews/book-flip-transition-f66ec5512941.mp4" />
		);
	}

	return <BookFlipTransitionPreview />;
};
