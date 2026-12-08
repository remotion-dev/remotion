import React from 'react';
import {staticFile} from 'remotion';
import {
	presentationCompositionHeight,
	presentationCompositionWidth,
} from '../TableOfContents/transitions/presentations';

export const TocVideoPreview: React.FC<{
	readonly slug: string;
	readonly stillTimeInSeconds: number;
}> = ({slug, stillTimeInSeconds}) => {
	const tileHeight = 60;
	const tileWidth =
		(tileHeight * presentationCompositionWidth) / presentationCompositionHeight;

	return (
		<video
			muted
			playsInline
			preload="auto"
			src={`${staticFile(`img/${slug}-transition-thumb.mp4`)}#t=${stillTimeInSeconds}`}
			style={{
				width: tileWidth,
				height: tileHeight,
				flex: 'none',
				borderRadius: 6,
				display: 'block',
				objectFit: 'cover',
			}}
			onPointerEnter={(event) => {
				const video = event.currentTarget;
				video.currentTime = 0;
				video.play();
			}}
			onPointerLeave={(event) => {
				const video = event.currentTarget;
				video.pause();
				video.currentTime = stillTimeInSeconds;
			}}
		/>
	);
};
