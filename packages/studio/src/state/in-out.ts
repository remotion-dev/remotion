import {PlayerInternals} from '@remotion/player';
import type React from 'react';
import {createContext, useCallback, useContext} from 'react';
import {Internals} from 'remotion';

export type InOutValue = {
	inFrame: number | null;
	outFrame: number | null;
};

export const defaultInOutValue: InOutValue = {inFrame: null, outFrame: null};

export type TimelineInOutContextValue = Record<string, InOutValue>;

export type SetTimelineInOutContextValue = {
	setInAndOutFrames: (
		u: React.SetStateAction<TimelineInOutContextValue>,
	) => void;
};

export const SetTimelineInOutContext =
	createContext<SetTimelineInOutContextValue>({
		setInAndOutFrames: () => {
			throw new Error('default');
		},
	});

export const useTimelineInOutFramePosition = (): InOutValue =>
	useContext(PlayerInternals.PlaybackRangeContext);

export const useTimelineSetInOutFramePosition =
	(): SetTimelineInOutContextValue => {
		const {setInAndOutFrames} = useContext(SetTimelineInOutContext);
		return {setInAndOutFrames};
	};

export const useToggleTimelineInOutPoint = () => {
	const videoConfig = Internals.useUnsafeVideoConfig();
	const {setInAndOutFrames} = useTimelineSetInOutFramePosition();

	return useCallback(
		(point: keyof InOutValue, frame: number | null) => {
			if (!videoConfig) return;
			setInAndOutFrames((prev) => {
				const range = prev[videoConfig.id] ?? defaultInOutValue;
				let selected = frame;
				if (frame !== null) {
					const isInPoint = point === 'inFrame';
					const boundary = isInPoint ? 0 : videoConfig.durationInFrames - 1;
					const clamped = isInPoint
						? Math.min(frame, (range.outFrame ?? Infinity) - 1)
						: Math.max(frame, (range.inFrame ?? -Infinity) + 1);
					selected =
						clamped === boundary || clamped === range[point] ? null : clamped;
				}

				return {
					...prev,
					[videoConfig.id]: {
						...range,
						[point]: selected,
					},
				};
			});
		},
		[setInAndOutFrames, videoConfig],
	);
};
