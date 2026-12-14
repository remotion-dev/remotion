import type {Caption} from './caption';
import {
	formatCueTimestamp,
	splitCaptionLinesIntoCues,
} from './serialize-helpers';

export type SerializeVttInput = {
	lines: Caption[][];
};

export const serializeVtt = ({lines}: SerializeVttInput): string => {
	const cues = splitCaptionLinesIntoCues(lines);

	const formattedCues = cues.map((cue) => {
		const firstTimestamp = cue[0].startMs;
		const lastTimestamp = cue[cue.length - 1].endMs;
		const timing = formatCueTimestamp(firstTimestamp, lastTimestamp, '.');
		const text = cue
			.map((caption) => caption.text)
			.join('')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/\r\n|[\r\n]/g, '&#10;');

		return `${timing}\n${text}\n`;
	});

	return `WEBVTT\n\n${formattedCues.join('\n')}`;
};
