import {createContext} from 'react';

export type StudioSequenceTiming =
	| {type: 'freeze'; frame: number; parent: StudioSequenceTiming | null}
	| {
			type: 'sequence';
			parent: StudioSequenceTiming | null;
			from: number;
			duration: number;
			rate: number;
			trimBefore: number;
			loopPeriod: number | null;
			isLoopComponent: boolean;
	  };

export const StudioSequenceTimingContext =
	createContext<StudioSequenceTiming | null>(null);

export type VolumeCallbackTiming = {
	sequence: StudioSequenceTiming;
	compositionDuration: number;
	behavior: 'repeat' | 'extend';
	/** Period in the media sequence's local frames. Null for unlooped media. */
	mediaLoopPeriod: number | null;
};
