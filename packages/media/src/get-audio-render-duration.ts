import type {ContextType} from 'react';
import type {Internals} from 'remotion';

export const getAudioRenderDuration = ({
	fps,
	frame,
	sequence,
}: {
	fps: number;
	frame: number;
	sequence: ContextType<typeof Internals.SequenceContext>;
}) => {
	if (sequence === null) {
		return 1 / fps;
	}

	// The video frame is evaluated once. Read only the portion of its audio
	// window that belongs to the current sequence or loop iteration.
	return (
		Math.max(
			0,
			Math.min(1, (sequence.localFrameEnd - frame) / sequence.playbackRate),
		) / fps
	);
};
