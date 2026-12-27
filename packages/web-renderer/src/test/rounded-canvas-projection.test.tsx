import {expect, test} from 'vitest';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {compareNativePixels} from './native-reference';

test('flattens a rounded canvas before projecting it at double resolution', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
		return t.skip();
	const render = async (density: number) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'TiltedRoundedCanvas',
					width: 64,
					height: 48,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 8,
								top: 8,
								width: 48,
								height: 32,
								borderRadius: 6,
								overflow: 'hidden',
								transform: 'perspective(90px) rotateY(30deg)',
							}}
						>
							<canvas
								ref={(canvas) => {
									if (!canvas) return;
									const ctx = canvas.getContext('2d')!;
									ctx.fillStyle = 'white';
									for (let x = 0; x < 48; x += 4)
										ctx.fillRect(x * density, 0, density, canvas.height);
								}}
								width={48 * density}
								height={32 * density}
								style={{display: 'block', width: '100%', height: '100%'}}
							/>
						</div>
					),
				},
				frame: 0,
				scale: 2,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	// Both bitmaps paint the same stripes on the layout grid.
	const result = await compareNativePixels(await render(1), await render(2));
	expect(result.mismatchedPixels).toBe(0);
});
