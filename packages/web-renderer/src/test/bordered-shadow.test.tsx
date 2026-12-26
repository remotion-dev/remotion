import {test, expect} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {borderedShadow} from './fixtures/bordered-shadow';
import {compareNativePixels} from './native-reference';

// Keep each group on a single row. Moving a shadow vertically can
// change Chromium's antialiasing even at an integer offset.
test.runIf(server.browser === 'chromium').each([
	{name: 'solid borders with outer shadows', frames: [0, 2, 17]},
	{name: 'centered scales', frames: [13, 18, 16]},
	{name: 'spread shadows on fractional cards', frames: [26, 29, 33]},
	{name: 'inset shadows and a scaled outer shadow', frames: [11, 19]},
])('aligns $name at frames $frames', async ({frames}) => {
	await expectNativePixels({
		columns: frames.length,
		cases: frames.map((frame) => ({composition: borderedShadow, frame})),
	});
});

// Moving the sharp inset shadow horizontally changes edge pixels in Chromium.
test.runIf(server.browser === 'chromium')(
	'paints the sharp inset shadow at the viewport origin',
	async () => {
		await expectNativePixels({composition: borderedShadow, frame: 5, scale: 1});
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves clips and individual translations when scaling a shadowed box',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [36, 37, 38, 39, 40, 41].map((frame) => ({
				composition: borderedShadow,
				frame,
			})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps fractional scroll displacement on a scaled shadow',
	async () => {
		const render = async (control: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...borderedShadow,
						id: 'ScrolledShadow',
						component: () => (
							<div
								ref={(node) => {
									if (!node || control) return;
									node.scrollLeft = 0.5;
									node.scrollTop = 0.5;
									// At 1x the browser rounds scroll offsets to whole pixels. Reproduce
									// the measured position and scroll values of a 2x display.
									if (node.scrollLeft !== 0.5) {
										node.scrollLeft = 0;
										node.scrollTop = 0;
										Object.defineProperties(node, {
											scrollLeft: {value: 0.5, configurable: true},
											scrollTop: {value: 0.5, configurable: true},
										});
										const card = node.firstElementChild as HTMLElement;
										card.style.left = '87.5px';
										card.style.top = '61.5px';
									}
								}}
								style={{
									position: 'absolute',
									inset: 0,
									overflow: 'auto',
									scrollbarWidth: 'none',
									background: 'white',
								}}
							>
								<div
									style={{
										position: 'absolute',
										left: 88,
										top: 62,
										width: 88,
										height: 56,
										background: 'red',
										transform: 'scale(2)',
										translate: control ? '-0.5px -0.5px' : undefined,
										boxShadow: '4px 8px 0 2px blue',
									}}
								/>
								<div style={{width: 300, height: 200}} />
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(true), await render(false)))
				.mismatchedPixels,
		).toBe(0);
	},
);
