import React from 'react';
import {Marker} from 'remotion';
import {InlineAnimatedCaptions} from './InlineAnimatedCaptions';

export const AnimatedCaptionsComposition: React.FC = () => {
	return (
		<>
			<InlineAnimatedCaptions />
			<Marker frame={713} durationInFrames={72} />
			<Marker frame={604} durationInFrames={136} color={'#f30bd4'} />
		</>
	);
};
