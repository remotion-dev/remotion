import {test, expect} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {paragraphs} from './fixtures/text/paragraphs';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('paints wrapped paragraphs at the browser’s glyph positions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await page.viewport(paragraphs.width, paragraphs.height);
	const reference = await captureNativeReference(paragraphs, 0, {
		omitBackground: true,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: paragraphs,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

test('a wrapped highlight follows the text on each line', async () => {
	await expectNativePixels({
		composition: {
			id: 'WrappedHighlight',
			width: 360,
			height: 192,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						background: 'black',
						// Isolate line box coverage from glyph antialiasing.
						color: 'transparent',
						font: 'bold 20px/32px Arial',
					}}
				>
					<div style={{width: 180}}>
						Start{' '}
						<span style={{backgroundColor: 'red'}}>here and continue</span>{' '}
						today
					</div>
					<div
						style={{
							width: 180,
							transform: 'scale(2)',
							transformOrigin: '0 0',
						}}
					>
						Start{' '}
						<span style={{backgroundColor: 'blue'}}>here and continue</span>{' '}
						today
					</div>
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});
