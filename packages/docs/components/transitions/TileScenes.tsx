import React from 'react';
import {AbsoluteFill, Img} from 'remotion';

/**
 * A photo tinted to a single hue.
 * Keeping one hue per scene makes the outgoing and the incoming scene tell
 * apart while they overlap in the middle of a transition, and it stops the
 * photo from competing with the effect itself.
 */
export const DuotonePhoto: React.FC<{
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
