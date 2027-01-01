import {AbsoluteFill, Img, staticFile} from 'remotion';
import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {compareNativePixels} from './native-reference';

test('a prior large JPEG render does not change the next cover crop', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const jpg = await (await fetch(staticFile('1.jpg'))).blob();
	const render = async (src: string, size: 'crop' | 'large' | 'projected') => {
		const crop = size === 'crop';
		const projected = size === 'projected';
		return (
			await renderStillOnWeb({
				composition: {
					id: 'jpeg-crop-order',
					width: crop ? 80 : 512,
					height: crop ? 60 : 512,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<AbsoluteFill
							style={{transform: projected ? 'rotateY(15deg)' : 'none'}}
						>
							<Img
								src={src}
								style={{
									width: '100%',
									height: crop ? '100%' : 'auto',
									objectFit: crop ? 'cover' : 'fill',
									scale: projected ? 100 : 1,
								}}
							/>
						</AbsoluteFill>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	};

	// Each sequence starts with the same bytes and an independent decode.
	const fresh = () => {
		const url = URL.createObjectURL(jpg);
		t.onTestFinished(() => URL.revokeObjectURL(url));
		return url;
	};

	const cold = await render(fresh(), 'crop');
	for (const size of ['projected', 'large'] as const) {
		const url = fresh();
		await render(url, size);
		const warm = await render(url, 'crop');
		expect((await compareNativePixels(cold, warm)).mismatchedPixels, size).toBe(
			0,
		);
	}
});
