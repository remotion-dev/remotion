import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {scaledBaseline as composition} from './fixtures/scaled-baseline';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';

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
