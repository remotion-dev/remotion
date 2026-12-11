import React from 'react';
import {Marker} from 'remotion';
import {InlineAnimatedCaptions} from './InlineAnimatedCaptions';

export const AnimatedCaptionsComposition: React.FC = () => {
	return (
		<>
			<InlineAnimatedCaptions />
			<Marker from={713} durationInFrames={72} />
			<Marker from={604} durationInFrames={136} color={'#f30bd4'} />
			<Marker from={135}>sdfsdfsdf</Marker>
		</>
	);
};
