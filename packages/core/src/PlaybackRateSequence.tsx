import React from 'react';
import {Sequence} from './Sequence.js';
import {validateDurationInFrames} from './validation/validate-duration-in-frames.js';

export type PlaybackRateSequenceProps = {
	readonly children: React.ReactNode;
	readonly segments: readonly {
		// The number of frames on the parent timeline.
		readonly durationInFrames: number;
		readonly playbackRate: number;
	}[];
};

export const PlaybackRateSequence: React.FC<PlaybackRateSequenceProps> = ({
	children,
	segments,
}) => {
	let from = 0;
	let trimBefore = 0;

	return segments.map(({durationInFrames, playbackRate}) => {
		validateDurationInFrames(durationInFrames, {
			component: 'of a <PlaybackRateSequence> segment',
			allowFloats: false,
		});

		const sourceDuration = durationInFrames * playbackRate;
		if (!Number.isFinite(sourceDuration) || sourceDuration <= 0) {
			throw new TypeError(
				'The playbackRate of a <PlaybackRateSequence> segment must be positive and produce a finite source duration.',
			);
		}

		const segment = (
			<Sequence
				key={from}
				layout="none"
				from={from}
				trimBefore={trimBefore}
				durationInFrames={sourceDuration}
				playbackRate={playbackRate}
			>
				{children}
			</Sequence>
		);

		from += durationInFrames;
		trimBefore += sourceDuration;
		return segment;
	});
};
