import type {Caption} from './caption';

const formatSingleVttTimestamp = (timestamp: number) => {
	const hours = Math.floor(timestamp / 3600000);
	const minutes = Math.floor((timestamp % 3600000) / 60000);
	const seconds = Math.floor((timestamp % 60000) / 1000);
	const milliseconds = Math.floor(timestamp % 1000);

	return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(milliseconds).padStart(3, '0')}`;
};

const formatVttTimestamp = (startMs: number, endMs: number) => {
	return `${formatSingleVttTimestamp(startMs)} --> ${formatSingleVttTimestamp(endMs)}`;
};

// Cue text may not contain `-->`, `&`, `<` or `>` unescaped. `parseVtt`
// decodes these escapes, so escaping here keeps the round-trip lossless.
const escapeVttText = (text: string) => {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
};

export type SerializeVttInput = {
	lines: Caption[][];
};

export const serializeVtt = ({lines}: SerializeVttInput) => {
	const cues: Caption[][] = [];

	for (const line of lines) {
		let currentCue: Caption[] = [];

		for (const caption of line) {
			currentCue.push(caption);

			if (caption.pageBreakAfter) {
				cues.push(currentCue);
				currentCue = [];
			}
		}

		if (currentCue.length > 0) {
			cues.push(currentCue);
		}
	}

	const body = cues
		.map((s) => {
			const firstTimestamp = s[0].startMs;
			const lastTimestamp = s[s.length - 1].endMs;

			return [
				formatVttTimestamp(firstTimestamp, lastTimestamp),
				// Text
				s.map((caption) => escapeVttText(caption.text)).join(''),
			].join('\n');
		})
		.join('\n\n');

	return body.length === 0 ? 'WEBVTT\n' : `WEBVTT\n\n${body}\n`;
};
