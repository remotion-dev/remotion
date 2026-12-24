import {expect, test} from 'vitest';
import {clipsSubtree} from '../drawing/overflow-clip';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {paintContainment} from './fixtures/overflow-clip';

test('paint containment clips descendants while layout containment allows overflow', async () => {
	await expectNativePixels({
		columns: 3,
		cases: Array.from(
			{length: paintContainment.durationInFrames},
			(_, frame) => ({composition: paintContainment, frame}),
		),
	});
});

test('a non-replaced inline does not trap a fixed descendant inside a clip', (t) => {
	const clip = document.createElement('div');
	clip.style.overflow = 'clip';
	const span = document.createElement('span');
	span.style.contentVisibility = 'auto';
	const fixed = document.createElement('span');
	fixed.style.position = 'fixed';
	span.append(fixed);
	clip.append(span);
	document.body.append(clip);
	t.onTestFinished(() => clip.remove());
	expect(clipsSubtree(clip, getComputedStyle(clip), null)).toBe(false);
});

test('a projected child stays inside a zoomed panel’s rounded padding edge', async () => {
	const still = await renderStillOnWeb({
		composition: {
			...paintContainment,
			id: 'rounded-containment',
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						perspective: 600,
						backgroundColor: 'black',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 16,
							top: 9,
							width: 64,
							height: 36,
							boxSizing: 'border-box',
							zoom: 2,
							border: '3px solid white',
							borderRadius: 16,
							contain: 'paint',
							transformStyle: 'preserve-3d',
						}}
					>
						<div
							style={{
								position: 'absolute',
								inset: -20,
								backgroundColor: 'red',
								transform: 'translateZ(60px)',
							}}
						/>
					</div>
				</div>
			),
		},
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const ctx = (await still.canvas()).getContext('2d')!;
	const pixel = (x: number, y: number) =>
		Array.from(ctx.getImageData(x, y, 1, 1).data);
	expect(pixel(39, 25)).toEqual([0, 0, 0, 255]);
	expect(pixel(36, 54)).toEqual([255, 255, 255, 255]);
	expect(pixel(40, 54)).toEqual([255, 0, 0, 255]);
});
