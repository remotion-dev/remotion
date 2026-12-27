import type {CSSProperties} from 'react';
import {expect, test} from 'vitest';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {rasterMask} from './fixtures/mask-image-url-sizing';
import {compareNativePixels} from './native-reference';

test('flattens a clipped canvas before projecting it at double resolution', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges())
		return t.skip();
	const render = async (
		density: number,
		clip: CSSProperties,
		opacity: number,
	) =>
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
								opacity,
								...clip,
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
	const clips: CSSProperties[] = [
		{borderRadius: 6, overflow: 'hidden'},
		{borderRadius: 6, overflow: 'hidden', filter: 'brightness(1.25)'},
		{clipPath: 'circle(42%)', filter: 'contrast(1.5)'},
		{
			maskImage: 'linear-gradient(to right, transparent, black 40%)',
			filter: 'brightness(1.25)',
		},
		{clipPath: 'inset(0 round 6px)'},
		{clipPath: 'circle(42%)'},
		{clipPath: 'ellipse(48% 40%)'},
		{clipPath: 'polygon(0 0,100% 10%,90% 100%,0 90%)'},
		{maskImage: 'linear-gradient(to right, transparent, black 40%)'},
		{maskImage: 'radial-gradient(black 45%, transparent 70%)'},
		{maskImage: `url("${rasterMask}")`, maskSize: '100% 100%'},
		{
			maskImage:
				'linear-gradient(to right, transparent, black 40%), radial-gradient(black 45%, transparent 70%)',
			maskComposite: 'intersect',
		},
	];
	for (const opacity of [1, 0.65]) {
		for (const clip of clips) {
			const result = await compareNativePixels(
				await render(1, clip, opacity),
				await render(2, clip, opacity),
			);
			expect(
				result.mismatchedPixels,
				JSON.stringify(clip) + ' at opacity ' + opacity,
			).toBe(0);
		}
	}
});
