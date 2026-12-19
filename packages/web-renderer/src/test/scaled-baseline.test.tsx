import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels, makeNativeGrid} from './expect-native-pixels';
import {scaledBaseline as composition} from './fixtures/scaled-baseline';
import {compareNativePixels, countNativePixels} from './native-reference';

// Each frame already spans four font sizes and four fractional baselines.
// Pair each regression with a scale that exposes the rounding error.
test.for([
	{frames: [0, 1], scale: 2}, // Plain text and gradient mask
	{frames: [4], scale: 1.25}, // Translated hard stop
	{frames: [8, 12], scale: 1.5}, // Below a half pixel and translated ancestor
	// Keep the root filter at the composition boundary.
	{frames: [9], scale: 2},
	{frames: [14], scale: 2}, // Faded gradient
	{frames: [16, 17], scale: 2}, // Nested motion path and faded plain text
	{frames: [19, 20], scale: 2}, // Scrolling at CSS zoom and descendant translation
	{frames: [22], scale: 3}, // Percentage translation
])(
	'snaps text baselines at scale $scale, frames $frames',
	async ({frames, scale}, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		if (frames.length === 1) {
			await expectNativePixels({composition, frame: frames[0], scale});
			return;
		}

		const grid = makeNativeGrid(
			{columns: 1, cases: frames.map((frame) => ({composition, frame}))},
			'white',
		);
		await expectNativePixels({composition: grid, frame: 0, scale});
	},
);

test('a fractionally scrolled caption aligns its gradient mask with its foreground', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const render = async (mask: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...composition,
					width: 160,
					height: 60,
					component: () => (
						<div
							ref={(node) => {
								// Model a half-pixel scroll on displays that round scrollTop.
								if (node)
									Object.defineProperty(node, 'scrollTop', {
										value: 0.5,
										configurable: true,
									});
							}}
							style={{
								position: 'absolute',
								top: 0.25,
								width: 140,
								height: 40,
								overflow: 'hidden',
								transform: 'translateY(0.25px)',
								font: 'bold 16px/25px Arial',
								backgroundImage: mask ? 'linear-gradient(red,red)' : 'none',
								backgroundClip: mask ? 'text' : 'border-box',
								color: mask ? 'transparent' : 'red',
							}}
						>
							<span style={{position: 'relative', top: -0.5}}>HELLO</span>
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
	const foreground = await render(false);
	const maskImage = await render(true);
	expect(
		(await compareNativePixels(foreground, maskImage)).mismatchedPixels,
	).toBe(0);
});

test.for(['fixed', 'sticky'] as const)(
	'a pinned %s caption keeps its baseline while unrelated content scrolls',
	async (position, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const render = async (scroll: number, moving: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						width: 180,
						height: 120,
						component: () => (
							<div
								ref={(node) => {
									if (node) node.scrollTop = scroll;
								}}
								style={{
									overflow: 'auto',
									width: 180,
									height: 120,
									contain:
										moving && position === 'fixed' ? 'layout' : undefined,
								}}
							>
								<div
									style={{
										position,
										marginTop: moving && position === 'sticky' ? 20 : 0,
										left: 10,
										top: 0,
										font: 'bold 16px/24px Arial',
									}}
								>
									HELLO
									<br />
									WORLD
								</div>
								<div style={{height: 300}} />
							</div>
						),
					},
					scale: 1.5,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const before = await render(0, false);
		const after = await render(1, false);
		expect((await compareNativePixels(before, after)).mismatchedPixels).toBe(0);

		// A sticky caption before its threshold, or a locally fixed caption
		// inside a layout container, must still move with the scroller.
		const local = await render(0, true);
		const moved = await render(1, true);
		expect(
			(await countNativePixels(local, moved)).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);
