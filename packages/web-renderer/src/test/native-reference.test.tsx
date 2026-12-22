import {assert, expect, test} from 'vitest';
import {commands} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {nativeReferenceControl} from './fixtures/native-reference-control';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';

// KINO-7762: snapshot tolerances must not be mistaken for browser pixel parity.
test.for([0, 1])(
	'matches native frame %i and saves the original PNGs for a one-pixel mismatch',
	async (frame, t) => {
		if (frame === 1 && t.task.file.projectName === 'firefox') {
			// Playwright Firefox cannot capture a transparent reference screenshot.
			t.skip();
			return;
		}

		const reference = await captureNativeReference(
			nativeReferenceControl,
			frame,
			{omitBackground: frame === 1},
		);
		const output = await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: nativeReferenceControl,
			frame,
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = await output.blob({format: 'png'});
		const match = await compareNativePixels(reference, actual);
		expect(match.mismatchedPixels).toBe(0);
		expect(match.evidence).toBeNull();
		expect(match.diff).toBeNull();
		expect(await countNativePixels(reference, actual)).toEqual({
			mismatchedPixels: 0,
			maxChannelDelta: 0,
		});

		const canvas = await output.canvas();
		const context = canvas.getContext('2d')!;
		const pixel = context.getImageData(4, 7, 1, 1);
		if (frame === 0) {
			pixel.data[0]++;
		} else {
			pixel.data[3] = 255;
		}

		context.putImageData(pixel, 4, 7);
		const changed = await canvas.convertToBlob({type: 'image/png'});
		const result = await compareNativePixels(reference, changed);
		expect(result.mismatchedPixels).toBe(1);
		assert.isNotNull(result.diff);
		expect(result.firstMismatch).toEqual({x: 4, y: 7});
		expect(result.maxChannelDelta).toBe(frame === 0 ? 1 : 127);
		expect(await countNativePixels(reference, changed)).toEqual({
			mismatchedPixels: 1,
			maxChannelDelta: result.maxChannelDelta,
		});
		assert.isNotNull(result.evidence);
		try {
			for (const [name, blob] of [
				['reference', reference],
				['actual', changed],
				['diff', result.diff],
			] as const) {
				const encoded = await commands.readFile(
					`${result.evidence}/${name}.png`,
					'base64',
				);
				const original = new Uint8Array(await blob.arrayBuffer());
				expect(
					Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)),
				).toEqual(original);
			}

			const metadata = JSON.parse(
				await commands.readFile(`${result.evidence}/comparison.json`),
			);
			expect(metadata).toMatchObject({
				width: 32,
				height: 24,
				mismatchedPixels: 1,
				firstMismatch: {x: 4, y: 7},
				maxChannelDelta: result.maxChannelDelta,
				userAgent: navigator.userAgent,
				devicePixelRatio: window.devicePixelRatio,
			});
			expect(metadata.referenceSha256).toMatch(/^[0-9a-f]{64}$/);
			expect(metadata.actualSha256).toMatch(/^[0-9a-f]{64}$/);
			expect(metadata.referenceSha256).not.toBe(metadata.actualSha256);
		} finally {
			await Promise.all(
				['reference.png', 'actual.png', 'diff.png', 'comparison.json'].map(
					(name) => commands.removeFile(`${result.evidence}/${name}`),
				),
			);
		}
	},
);

const rawPngCases = [
	{
		name: 'translucent RGB',
		reference:
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWNIMZJkBAACXgCxvTQfxwAAAABJRU5ErkJggg==',
		actual:
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWNINZJkBAACYgCyVKADhQAAAABJRU5ErkJggg==',
	},
	{
		name: 'RGB behind zero alpha',
		reference:
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWPgEFBgAAAAlQA5EfxfdQAAAABJRU5ErkJggg==',
		actual:
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWPgFFBgAAAAmQA63AOmpwAAAABJRU5ErkJggg==',
	},
];

test.for(rawPngCases)(
	'detects distinct PNG $name values before canvas conversion',
	async ({reference, actual}) => {
		const blob = (base64: string) =>
			new Blob(
				[Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))],
				{type: 'image/png'},
			);
		const expected = blob(reference);
		const received = blob(actual);
		expect(await countNativePixels(expected, received)).toEqual({
			mismatchedPixels: 1,
			maxChannelDelta: 1,
		});
	},
);
