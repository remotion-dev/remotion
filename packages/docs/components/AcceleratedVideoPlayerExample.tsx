import {Video} from '@remotion/media';
import {Player} from '@remotion/player';
import React from 'react';
import {interpolate} from 'remotion';

const accelerate = (frame: number) =>
	interpolate(frame, [0, 120], [0.5, 3], {
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});

const AcceleratedVideo: React.FC = () => (
	<Video
		src="https://remotion.media/BigBuckBunny.mp4"
		playbackRate={accelerate}
		preservePitch
	/>
);

export const AcceleratedVideoExample: React.FC = () => {
	return (
		<Player
			acknowledgeRemotionLicense
			component={AcceleratedVideo}
			compositionHeight={720}
			compositionWidth={1280}
			durationInFrames={180}
			fps={30}
			controls
			clickToPlay={false}
			spaceKeyToPlayOrPause={false}
			style={{
				width: '100%',
			}}
		/>
	);
};
