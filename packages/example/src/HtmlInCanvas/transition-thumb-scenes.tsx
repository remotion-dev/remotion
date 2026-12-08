import React from 'react';
import {AbsoluteFill, Img} from 'remotion';

const DuotonePhoto: React.FC<{
	readonly src: string;
	readonly tint: string;
}> = ({src, tint}) => {
	return (
		<AbsoluteFill style={{isolation: 'isolate'}}>
			<Img
				src={src}
				crossOrigin="anonymous"
				style={{
					position: 'absolute',
					inset: 0,
					width: '100%',
					height: '100%',
					objectFit: 'cover',
					filter: 'grayscale(1) contrast(1.15) brightness(1.15)',
				}}
				alt=""
			/>
			<AbsoluteFill style={{backgroundColor: tint, mixBlendMode: 'color'}} />
		</AbsoluteFill>
	);
};

export const ThumbSceneA: React.FC = () => {
	return (
		<DuotonePhoto
			src="https://remotion.media/transition-bg-blue.jpg"
			tint="#d9742f"
		/>
	);
};

export const ThumbSceneB: React.FC = () => {
	return (
		<DuotonePhoto
			src="https://remotion.media/transition-bg-pink.jpg"
			tint="#3566c4"
		/>
	);
};
