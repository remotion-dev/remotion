import {createContext} from 'react';
import type {FrameMapping} from './playback-rate.js';

export const SequenceContext = createContext<SequenceContextType | null>(null);

export type SequenceContextType = {
	/** Nonlinear clocks keep their mapping stable as the playhead advances. */
	frameMapping: FrameMapping | null;
	/** Constant part of the playback rate, including all ancestors. */
	playbackRate: number;
	/** Clock origins are expressed in composition frames. */
	absoluteFrom: number;
	cumulatedFrom: number;
	/** Negative elapsed local frames at the first visible frame. */
	cumulatedNegativeFrom: number;
	relativeFrom: number;
	parentFrom: number;
	/** Nearest finite authored sequence length, or the composition length. */
	durationInFrames: number;
	/** Exclusive local end, clipped to a requested composition window for lazy decoding. */
	getLocalFrameEnd: (throughFrame: number) => number;
	/** One pass of the nearest loop, expressed in the local source clock. */
	loopDuration: number | null;
	/** The pass containing an audio sample, including a reset between video frames. */
	getLoopWindow:
		| ((
				frame: number,
				throughFrame: number,
		  ) => {
				mapping: FrameMapping;
				first: number;
				end: number;
				iteration: number;
		  } | null)
		| null;
	id: string;
	width: number | null;
	height: number | null;
	premounting: boolean;
	postmounting: boolean;
	premountDisplay: number | null;
	postmountDisplay: number | null;
};
