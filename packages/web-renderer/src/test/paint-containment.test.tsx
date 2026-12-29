import {useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {clipsSubtree} from '../drawing/overflow-clip';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {paintContainment} from './fixtures/overflow-clip';

test('paint containment clips descendants while layout containment allows overflow', async () => {
	const frames = await renderFramesOnWeb({
		composition: paintContainment,
		frames: Array.from(
			{length: paintContainment.durationInFrames},
			(_, i) => i,
		),
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const outside = [36, 59, 94, 255];
	const border = [255, 255, 255, 255];
	const tab = [255, 202, 35, 255];
	const panel = [22, 32, 64, 255];
	for (const [i, frame] of frames.entries()) {
		const ctx = (await frame.canvas()).getContext('2d')!;
		const left = i === 7 ? 44 : 32;
		const pixel = (x: number) =>
			Array.from(ctx.getImageData(left + x, 54, 1, 1).data);
		const margin = i === 5 && CSS.supports('overflow-clip-margin', '3px');
		expect(pixel(-1)).toEqual(i === 0 ? tab : outside);
		expect(pixel(2)).toEqual(i === 0 || margin ? tab : border);
		expect(pixel(6)).toEqual(tab);
		// The projected child in the last frame is flattened at the same edge.
		expect(pixel(33)).toEqual(tab);
		expect(pixel(40)).toEqual(panel);
		// The second line can spill into the pink gutter with layout containment alone.
		const gutter = ctx.getImageData(left + 48, 74, 64, 12);
		const hasText = gutter.data.some((v, j) => j % 4 === 1 && v > 160);
		expect(hasText, 'frame ' + i).toBe(i === 0);
	}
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

test('paint containment flattens children before tilting the panel', async () => {
	const angles = [30, -30, 0, 30, 0];
	const Panel = () => {
		const f = useCurrentFrame();
		return (
			<div
				style={{
					position: 'absolute',
					inset: 0,
					background: '#243b5e',
					perspective: 600,
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: '30px 56px',
						transform: 'rotateY(' + angles[f] + 'deg)',
						transformStyle: 'preserve-3d',
						background: '#19c9c0',
						border: '6px solid white',
						contain: 'paint',
					}}
				>
					<div
						style={{
							position: 'absolute',
							inset: '15px 20px',
							transform: 'translateZ(' + (f < 3 ? 100 : -50) + 'px)',
							background: '#162040',
						}}
					/>
					<div
						style={{
							position: 'absolute',
							left: -32,
							top: 36,
							width: 72,
							height: 48,
							transform: 'translateZ(50px)',
							background: '#ffca23',
						}}
					/>
				</div>
			</div>
		);
	};

	const frames = await renderFramesOnWeb({
		composition: {
			...paintContainment,
			width: 320,
			height: 180,
			id: 'tilted-containment',
			durationInFrames: angles.length,
			component: Panel,
		},
		frames: angles.map((_, i) => i),
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const pixel = async (i: number, x: number) => {
		const context = (await frames[i].canvas()).getContext('2d')!;
		return Array.from(context.getImageData(x, 90, 1, 1).data);
	};

	// The yellow tab is painted last, even when the panel has a larger
	// translateZ. A negative translateZ cannot move it behind its parent.
	const panel = [22, 32, 64, 255];
	const tab = [255, 202, 35, 255];
	expect(await pixel(0, 80)).toEqual(tab);
	expect(await pixel(0, 210)).toEqual(panel);
	expect(await pixel(1, 210)).toEqual(panel);
	expect(await pixel(2, 80)).toEqual(tab);
	expect(await pixel(3, 155)).toEqual(panel);
	expect(await pixel(4, 155)).toEqual(panel);
});
