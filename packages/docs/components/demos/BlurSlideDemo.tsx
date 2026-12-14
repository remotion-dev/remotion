import React from 'react';
import {AbsoluteFill} from 'remotion';
import {BlurSlideTransitionPreview} from '../transitions/blur-slide-preview';
import {HtmlInCanvasDocsVideoFallback} from './HtmlInCanvasDocsVideoFallback';
import {useHtmlInCanvasDocsDemoBranch} from './useHtmlInCanvasDocsDemoBranch';

export const BlurSlideDocsDemo: React.FC = () => {
	const branch = useHtmlInCanvasDocsDemoBranch();

	if (branch === 'pending') {
		return <AbsoluteFill style={{backgroundColor: '#000'}} />;
	}

	if (branch === 'fallback') {
		return (
			<HtmlInCanvasDocsVideoFallback src="https://remotion.media/transitions/previews/blur-slide-transition-db2465ca75b8.mp4" />
		);
	}

	return <BlurSlideTransitionPreview />;
};
