import {Audio, Video} from '@remotion/media';
import React from 'react';
import {Composition, interpolate, Sequence, staticFile} from 'remotion';

const SpeedRamp: React.FC<{readonly harmony: boolean}> = ({harmony}) => {
	return (
		<>
			<Video
				name="Drumsticks"
				src={staticFile('drums-drumsticks.mp4')}
				muted
				loop
				loopBehavior="extend"
				playbackRate={(f) =>
					interpolate(f, [0, 30, 60, 89], [0.5, 2, 0.25, 1], {
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					})
				}
			/>
			<Audio
				name="Reference tone"
				src={staticFile('sine-wave.wav')}
				loop
				loopBehavior="extend"
				playbackRate={(f) =>
					interpolate(f, [0, 89], [0.5, 2], {
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					})
				}
				preservePitch
				toneFrequency={(f) =>
					interpolate(f, [0, 30, 60, 89], [1, 1, 1.5, 1.5], {
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					})
				}
				volume={0.25}
			/>
			{harmony ? (
				<Audio
					name="Lower octave"
					src={staticFile('sine-wave.wav')}
					loop
					loopBehavior="extend"
					playbackRate={(f) => (f < 45 ? 0.75 : 1.25)}
					preservePitch
					toneFrequency={() => 0.5}
					volume={0.25}
				/>
			) : null}
		</>
	);
};

const nestedRate = (frame: number) =>
	interpolate(frame, [0, 29], [0.7, 1.675], {extrapolateRight: 'clamp'});

const NestedRampAudio: React.FC = () => (
	<Sequence from={-4} playbackRate={nestedRate}>
		<Sequence from={6} playbackRate={nestedRate}>
			<Audio
				src={staticFile('sine-wave.wav')}
				from={-2}
				trimBefore={4}
				playbackRate={nestedRate}
				preservePitch
			/>
		</Sequence>
	</Sequence>
);

export const SpeedRampComposition: React.FC = () => (
	<>
		<Composition
			id="speed-ramp"
			component={SpeedRamp}
			defaultProps={{harmony: false}}
			durationInFrames={90}
			fps={30}
			width={640}
			height={360}
		/>
		<Composition
			id="nested-ramp-audio"
			component={NestedRampAudio}
			durationInFrames={32}
			fps={30}
			width={640}
			height={360}
		/>
	</>
);
