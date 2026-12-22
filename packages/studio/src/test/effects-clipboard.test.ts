import {expect, test} from 'bun:test';
import {EditorInternals} from '@remotion/sdk';
import type {EffectClipboardData} from '@remotion/studio-shared';
import {readClipboardTextAndEffectsEnvelope} from '../components/Timeline/effects-clipboard';

const payload: EffectClipboardData = {
	type: 'effects-additive',
	version: 3,
	remotionClipboard: 'effects',
	effects: [
		{
			callee: 'brightness',
			importPath: '@remotion/effects/brightness',
			params: {amount: {type: 'static', value: 1}},
		},
	],
};

const envelope = {
	envelopeVersion: 1 as const,
	payload,
	sourceIdentity: "/project/src/Editor's cut/Comp.tsx",
	originalEffectIndices: [0],
};

test('effect clipboard data is read from a native paste event', () => {
	const html = EditorInternals.makeEffectsClipboardHtml(envelope);
	const clipboardData = {
		types: ['text/html', 'text/plain'],
		getData: (type: string) =>
			type === 'text/html' ? html : 'Remotion effect',
	} as unknown as DataTransfer;

	expect(readClipboardTextAndEffectsEnvelope(clipboardData)).toEqual({
		text: 'Remotion effect',
		envelope,
	});
});
