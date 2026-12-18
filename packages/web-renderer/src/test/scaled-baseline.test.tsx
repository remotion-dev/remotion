import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {scaledBaseline as composition} from './fixtures/scaled-baseline';
import {captureNativeReference, compareNativePixels} from './native-reference';

for (const scale of [1, 1.25, 1.5, 2, 2.5, 3, 4]) {
	// Large reference captures can exceed the per-test deadline on CI when batched.
	for (let frame = 0; frame < composition.durationInFrames; frame++) {
		test(`snaps plain and clipped text baselines at scale ${scale}, frame ${frame}`, async (t) => {
			if (t.task.file.projectName !== 'chromium') {
				t.skip();
				return;
			}

			const {width, height, component: Content} = composition;
			// The screenshot outside the viewport can use different glyph rasterization.
			if (
				width * scale > window.innerWidth ||
				height * scale > window.innerHeight
			) {
				const previous = [window.innerWidth, window.innerHeight] as const;
				t.onTestFinished(() => page.viewport(...previous));
				await page.viewport(width * scale, height * scale);
			}

			const reference = await captureNativeReference(
				{
					...composition,
					width: width * scale,
					height: height * scale,
					component: () => (
						<div
							style={{
								position: 'absolute',
								width,
								height,
								transform: 'scale(' + scale + ')',
								transformOrigin: 'top left',
							}}
						>
							<Content />
						</div>
					),
				},
				frame,
				{omitBackground: false},
			);
			const actual = await (
				await renderStillOnWeb({
					composition,
					frame,
					scale,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
				'frame ' + frame + ' scale ' + scale,
			).toBe(0);
		});
	}
}
