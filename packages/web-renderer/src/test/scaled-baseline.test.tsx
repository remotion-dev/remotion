import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {scaledBaseline as composition} from './fixtures/scaled-baseline';
import {captureNativeReference, compareNativePixels} from './native-reference';

for (const scale of [1, 1.5, 2]) {
	test(`snaps plain and clipped text baselines at scale ${scale}`, async (t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const {width, height, component: Content} = composition;
		for (let frame = 0; frame < composition.durationInFrames; frame++) {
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
		}
	});
}
