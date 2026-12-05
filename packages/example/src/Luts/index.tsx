import {lut} from '@remotion/effects/lut';
import * as luts from '@remotion/luts';
import {Video} from '@remotion/media';
import React from 'react';
import {AbsoluteFill, Series} from 'remotion';

const DURATION_PER_LUT = 30;

export const lutsExampleDuration = Object.keys(luts).length * DURATION_PER_LUT;

export const LutsExample: React.FC = () => {
	return (
		<Series>
			{Object.entries(luts).map(([name, content]) => (
				<Series.Sequence key={name} durationInFrames={DURATION_PER_LUT}>
					<AbsoluteFill>
						<Video
							src="https://remotion.media/video.mp4"
							muted
							effects={[lut({content})]}
							style={{width: '100%', height: '100%', objectFit: 'cover'}}
						/>
					</AbsoluteFill>
					<AbsoluteFill
						style={{
							justifyContent: 'flex-end',
							padding: 40,
							fontFamily: 'sans-serif',
							fontSize: 48,
							color: 'white',
						}}
					>
						{name}
					</AbsoluteFill>
				</Series.Sequence>
			))}
		</Series>
	);
};
