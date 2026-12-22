import {EditorInternals} from '@remotion/sdk';

const {
	getClipboardLabel,
	makeEffectsClipboardHtml,
	parseEffectsClipboardHtml,
}: typeof EditorInternals = EditorInternals;

type EffectsClipboardEnvelope = Parameters<typeof makeEffectsClipboardHtml>[0];

export const writeEffectsClipboardEnvelope = async (
	envelope: EffectsClipboardEnvelope,
): Promise<void> => {
	const label = getClipboardLabel(envelope.payload.effects.length);
	await navigator.clipboard.write([
		new ClipboardItem({
			'text/html': new Blob([makeEffectsClipboardHtml(envelope)], {
				type: 'text/html',
			}),
			'text/plain': new Blob([label], {type: 'text/plain'}),
		}),
	]);
};

export const readClipboardTextAndEffectsEnvelope = (
	clipboardData: DataTransfer,
): {
	readonly text: string;
	readonly envelope: EffectsClipboardEnvelope | null;
} => {
	const html = clipboardData.types.includes('text/html')
		? clipboardData.getData('text/html')
		: '';

	return {
		text: clipboardData.getData('text/plain'),
		envelope: html === '' ? null : parseEffectsClipboardHtml(html),
	};
};
