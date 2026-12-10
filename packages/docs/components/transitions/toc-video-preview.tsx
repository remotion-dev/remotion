import React from 'react';
import {
	presentationCompositionHeight,
	presentationCompositionWidth,
} from '../TableOfContents/transitions/presentations';

export const TocVideoPreview: React.FC<{
	readonly src: string;
	readonly stillTimeInSeconds: number;
}> = ({src, stillTimeInSeconds}) => {
	const tileHeight = 60;
	const tileWidth =
		(tileHeight * presentationCompositionWidth) / presentationCompositionHeight;

	return (
		<video
			muted
			playsInline
			preload="auto"
			src={`${src}#t=${stillTimeInSeconds}`}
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
