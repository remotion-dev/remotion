import {Img} from 'remotion';
import {test} from 'vitest';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {expectNativePixels} from './expect-native-pixels';

test('downscaled cover photos preserve partial edge pixels during zooms', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
		return t.skip();
	const canvas = document.createElement('canvas');
	canvas.width = 144;
	canvas.height = 120;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'white';
	ctx.fillRect(0, 0, 144, 120);
	ctx.fillStyle = 'black';
	ctx.fillRect(0, 0, 144, 12);
	ctx.fillRect(0, 0, 12, 120);
	const contrast = canvas.toDataURL();
	await expectNativePixels({
		columns: 5,
		cases: [1.1, 1.125, 1.2, 1.37, 1.43].map((zoom, i) => ({
			composition: {
				id: 'CropZoom' + i,
				width: 120,
				height: 96,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
						<div
							style={{
								position: 'absolute',
								left: 24,
								top: 24,
								width: 72,
								height: 48,
								transform: 'scale(' + zoom + ')',
							}}
						>
							<Img
								src={contrast}
								style={{width: '100%', height: '100%', objectFit: 'cover'}}
							/>
						</div>
					</div>
				),
			},
			frame: 0,
		})),
	});
});
