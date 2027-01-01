import type {Caption} from './caption';

const formatTimestamp = (
	timestamp: number,
	millisecondSeparator: ',' | '.',
) => {
	const hours = Math.floor(timestamp / 3600000);
	const minutes = Math.floor((timestamp % 3600000) / 60000);
	const seconds = Math.floor((timestamp % 60000) / 1000);
	const milliseconds = Math.floor(timestamp % 1000);

	return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}${millisecondSeparator}${String(milliseconds).padStart(3, '0')}`;
};

export const formatCueTimestamp = (
	startMs: number,
	endMs: number,
	millisecondSeparator: ',' | '.',
) => {
	return `${formatTimestamp(startMs, millisecondSeparator)} --> ${formatTimestamp(endMs, millisecondSeparator)}`;
};

export const splitCaptionLinesIntoCues = (lines: Caption[][]): Caption[][] => {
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

	return cues;
};
