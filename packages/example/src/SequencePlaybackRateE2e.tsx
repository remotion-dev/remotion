import {Audio} from '@remotion/media';
import React from 'react';
import {
	AbsoluteFill,
	interpolate,
	Marker,
	Sequence,
	staticFile,
	useCurrentFrame,
} from 'remotion';

const Clock: React.FC = () => {
	const frame = useCurrentFrame();
	return <div style={{color: 'white', fontSize: 70}}>Local frame: {frame}</div>;
};

const RetimedChild: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Sequence
			name="Retimed child"
			from={20}
			durationInFrames={100}
			trimBefore={4}
			playbackRate={0.5}
			style={{rotate: interpolate(frame, [20, 80], ['0deg', '30deg'])}}
		>
			<Clock />
		</Sequence>
	);
};

export const SequencePlaybackRateE2e: React.FC = () => {
	return (
		<AbsoluteFill style={{backgroundColor: '#202020'}}>
			<Sequence
				name="Double speed parent"
				from={10}
				durationInFrames={110}
				playbackRate={2}
			>
				<RetimedChild />
			</Sequence>
		</AbsoluteFill>
	);
};

export const SequenceSpeedRampE2e: React.FC = () => (
	<Sequence
		name="Ramped parent"
		from={10}
		durationInFrames={110}
		playbackRate={(f) => (f < 20 ? 1 : 2)}
	>
		<Marker from={10} durationInFrames={31}>
			Cut range
		</Marker>
		<Sequence
			name="Ramped child"
			from={20}
			durationInFrames={30}
			trimBefore={4}
			playbackRate={(f) => (f < 10 ? 1 : 2)}
		>
			<Clock />
		</Sequence>
	</Sequence>
);

export const RampedLoopWaveformE2e: React.FC = () => (
	<Sequence
		loop
		layout="none"
		durationInFrames={24}
		playbackRate={(frame) => (frame < 12 ? 0.5 : 1.5)}
	>
		<Audio name="Continuous tone" src={staticFile('sine-wave.wav')} />
	</Sequence>
);
