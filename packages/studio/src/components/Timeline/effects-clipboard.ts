import type {TimelineCut} from '@remotion/sdk';

export const writeCutToClipboard = async ({
	text,
	html,
}: Extract<TimelineCut, {canCut: true}>): Promise<void> => {
	await navigator.clipboard.write([
		new ClipboardItem({
			'text/html': new Blob([html], {type: 'text/html'}),
			'text/plain': new Blob([text], {type: 'text/plain'}),
		}),
	]);
};
