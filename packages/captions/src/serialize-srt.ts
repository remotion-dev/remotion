import type {Caption} from './caption';
import {
	formatCueTimestamp,
	splitCaptionLinesIntoCues,
} from './serialize-helpers';

export type SerializeSrtInput = {
	lines: Caption[][];
};

export const serializeSrt = ({lines}: SerializeSrtInput) => {
	const cues = splitCaptionLinesIntoCues(lines);

	return cues
		.map((s, index) => {
			const firstTimestamp = s[0].startMs;
			const lastTimestamp = s[s.length - 1].endMs;

			return [
				index + 1,
				formatCueTimestamp(firstTimestamp, lastTimestamp, ','),
				s.map((caption) => caption.text).join(''),
			].join('\n');
		})
		.join('\n\n');
};
