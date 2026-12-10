import React from 'react';
import {AbsoluteFill} from 'remotion';
import {DissolveTransitionPreview} from '../transitions/dissolve-preview';
import {HtmlInCanvasDocsVideoFallback} from './HtmlInCanvasDocsVideoFallback';
import {useHtmlInCanvasDocsDemoBranch} from './useHtmlInCanvasDocsDemoBranch';

export const DissolveDocsDemo: React.FC = () => {
	const branch = useHtmlInCanvasDocsDemoBranch();

	if (branch === 'pending') {
		return <AbsoluteFill style={{backgroundColor: '#000'}} />;
	}

	if (branch === 'fallback') {
		return (
			<HtmlInCanvasDocsVideoFallback src="https://remotion.media/transitions/previews/dissolve-transition-5ed466a30035.mp4" />
		);
	}

	return <DissolveTransitionPreview />;
};
