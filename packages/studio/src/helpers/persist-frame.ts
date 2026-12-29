import {Internals} from 'remotion';

export const persistFrameForVideo = (videoId: string, frame: number) => {
	const saved = Internals.Timeline.getInitialFrameState();
	if (saved[videoId] !== frame) {
		Internals.persistCurrentFrame({...saved, [videoId]: frame});
	}
};
