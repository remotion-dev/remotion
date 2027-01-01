import React from 'react';
import {AbsoluteFill} from 'remotion';
import {FilmBurnTransitionPreview} from '../transitions/film-burn-preview';
import {HtmlInCanvasDocsVideoFallback} from './HtmlInCanvasDocsVideoFallback';
import {useHtmlInCanvasDocsDemoBranch} from './useHtmlInCanvasDocsDemoBranch';

export const FilmBurnDocsDemo: React.FC = () => {
	const branch = useHtmlInCanvasDocsDemoBranch();

	if (branch === 'pending') {
		return <AbsoluteFill style={{backgroundColor: '#000'}} />;
	}

	if (branch === 'fallback') {
		return (
			<HtmlInCanvasDocsVideoFallback src="https://remotion.media/transitions/previews/film-burn-transition-6b3098d43b49.mp4" />
		);
	}

	return <FilmBurnTransitionPreview />;
};
