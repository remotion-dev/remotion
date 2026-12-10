import React from 'react';
import {DuotonePhoto} from './DuotonePhoto';

/**
 * The two scenes of every transition. The catalog tiles, the presentations
 * table of contents and the demo on a presentation page all render these, so
 * that a presentation looks the same wherever it is previewed.
 */
export const SceneA: React.FC = () => {
	return (
		<DuotonePhoto
			src="https://remotion.media/transition-bg-blue.jpg"
			tint="#d9742f"
		/>
	);
};

export const SceneB: React.FC = () => {
	return (
		<DuotonePhoto
			src="https://remotion.media/transition-bg-pink.jpg"
			tint="#3566c4"
		/>
	);
};
