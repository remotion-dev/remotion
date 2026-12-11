import React from 'react';
import {Marker} from 'remotion';
import {InlineAnimatedCaptions} from './InlineAnimatedCaptions';

export const AnimatedCaptionsComposition: React.FC = () => {
	return (
		<>
			<InlineAnimatedCaptions />
			<Marker frame={713} durationInFrames={72} />
			<Marker frame={604} durationInFrames={136} color={'#f30bd4'} />
			<Marker frame={130} durationInFrames={50} color={'#ff9f0a'} />
			<Marker frame={223} durationInFrames={120} />
			<Marker frame={204} durationInFrames={36}>
				Should be a string
			</Marker>
			<Marker frame={28} durationInFrames={74} name={'afsdfasdf'} />
			<Marker frame={61} color={'#64d2ff'} />
		</>
	);
};
