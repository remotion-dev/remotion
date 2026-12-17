import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {clippedCaption} from './fixtures/text/clipped-caption';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('keeps text masks and their backgrounds aligned at fractional positions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	for (let frame = 0; frame < clippedCaption.durationInFrames; frame++) {
		const reference = await captureNativeReference(clippedCaption, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: clippedCaption,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
});

test('snaps the text mask to output pixels at fractional render scales', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	// At 1.6x, 10.625 CSS pixels is exactly 17 output pixels. Moving the
	// mask origin instead of padding the text must preserve the same glyphs.
	const render = async (scale: number, offset: boolean) => {
		const inset = 10.625;
		const output = await renderStillOnWeb({
			composition: {
				...clippedCaption,
				component: () => (
					<div
						style={{
							position: 'absolute',
							left: offset ? inset : 0,
							top: offset ? inset : 0,
							padding: offset ? 0 : inset,
							width: 290,
							height: 80,
							font: 'bold 40px/60px Arial',
							background: 'white',
							backgroundClip: 'text',
							color: 'transparent',
						}}
					>
						Remotion
					</div>
				),
			},
			frame: 0,
			scale,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return output.blob({format: 'png'});
	};

	for (const scale of [0.8, 1.25, 1.6]) {
		const reference = await render(scale, false);
		const actual = await render(scale, true);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
});
