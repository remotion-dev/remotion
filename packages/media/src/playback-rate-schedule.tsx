import React from 'react';
import {Sequence} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';

export type PlaybackRateSchedule = readonly {
	/** Number of frames on the parent timeline. */
	readonly durationInFrames: number;
	readonly playbackRate: number;
}[];

export const PlaybackRateSegments: React.FC<{
	readonly children: React.ReactNode;
	readonly from: number;
	readonly schedule: PlaybackRateSchedule;
}> = ({children, from, schedule}) => {
	let outputFrame = from;
	let sourceFrame = 0;

	return schedule.map(({durationInFrames, playbackRate}) => {
		NoReactInternals.validateDurationInFrames(durationInFrames, {
			component: 'of a playbackRateSchedule segment',
			allowFloats: false,
		});

		const sourceDuration = durationInFrames * playbackRate;
		if (!Number.isFinite(sourceDuration) || sourceDuration <= 0) {
			throw new TypeError(
				'Each playbackRateSchedule segment must have a positive playbackRate and a finite source duration.',
			);
		}

		const segment = (
			<Sequence
				key={outputFrame}
				layout="none"
				showInTimeline={false}
				from={outputFrame}
				trimBefore={sourceFrame}
				durationInFrames={sourceDuration}
				playbackRate={playbackRate}
			>
				{children}
			</Sequence>
		);

		outputFrame += durationInFrames;
		sourceFrame += sourceDuration;
		return segment;
	});
};
