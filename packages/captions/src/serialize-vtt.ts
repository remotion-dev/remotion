import type {Caption} from './caption';
import {
	formatCueTimestamp,
	splitCaptionLinesIntoCues,
} from './serialize-helpers';

const escapeVttCueText = (text: string) => {
	return text
		.replace(/\r\n/g, '\n')
		.replace(/\r/g, '\n')
		.replace(/^\n+|\n+$/g, '')
		.replace(/\n{2,}/g, '\n')
		.replace(/[&<>]/g, (char) => {
			if (char === '&') {
				return '&amp;';
			}

			if (char === '<') {
				return '&lt;';
			}

			return '&gt;';
		});
};

export type SerializeVttInput = {
	lines: Caption[][];
};

export const serializeVtt = ({lines}: SerializeVttInput): string => {
	const cues = splitCaptionLinesIntoCues(lines);

	if (cues.length === 0) {
		return 'WEBVTT';
	}

	const formattedCues = cues.map((cue) => {
		const firstTimestamp = cue[0].startMs;
		const lastTimestamp = cue[cue.length - 1].endMs;
		const timing = formatCueTimestamp(firstTimestamp, lastTimestamp, '.');
		const text = escapeVttCueText(cue.map((caption) => caption.text).join(''));

		if (text === '') {
			return timing;
		}

		return `${timing}\n${text}`;
	});

	return `WEBVTT\n\n${formattedCues.join('\n\n')}`;
};
