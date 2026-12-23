import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {rotatedPanel} from './fixtures/rotated-panel';
import {compareNativePixels} from './native-reference';

test.runIf(server.browser === 'chromium')(
	'rotates a border and its child around the same layout origin',
	async () => {
		await expectNativePixels({
			cases: [0, 3, 4, 5, 14, 15, 16, 17, 20, 22, 24, 36, 38].map((frame) => ({
				composition: rotatedPanel,
				frame,
			})),
			columns: 2,
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves the translated border when only layout coordinates snap',
	async () => {
		// Software Chromium antialiases a translated border differently even
		// at integer layout positions. Compare the two layouts on the same path.
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: rotatedPanel,
					frame,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(1), await render(2)))
				.mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(await render(6), await render(7)))
				.mismatchedPixels,
		).toBe(0);
		// An image, an SVG and a canvas filling the same panel share
		// its layout origin even under a half-pixel CSS translation.
		const aligned = await render(9);
		for (const frame of [8, 10, 11, 12, 13]) {
			expect
				.soft(
					(await compareNativePixels(await render(frame), aligned))
						.mismatchedPixels,
					'frame ' + frame,
				)
				.toBe(0);
		}

		// Snapping the panel must preserve the zoomed child's local offset.
		const zoomed = await render(16);
		expect
			.soft(
				(await compareNativePixels(zoomed, await render(17))).mismatchedPixels,
			)
			.toBe(0);
		const shifted = await render(18);
		expect
			.soft(
				(await compareNativePixels(shifted, await render(19))).mismatchedPixels,
			)
			.toBe(0);
		expect
			.soft((await compareNativePixels(shifted, zoomed)).mismatchedPixels)
			.toBeGreaterThan(0);
		// Fractional SVGs, video backgrounds and effects share the panel pivot.
		for (const frame of [20, 22, 24, 26, 28, 30, 32, 34, 36, 38]) {
			expect
				.soft(
					(
						await compareNativePixels(
							await render(frame),
							await render(frame + 1),
						)
					).mismatchedPixels,
					'frame ' + frame,
				)
				.toBe(0);
		}

		expect(
			(await compareNativePixels(await render(36), await render(38)))
				.mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the same right edge when a square rotates inside a fractional panel',
	() => {
		const root = document.createElement('div');
		root.style.cssText = 'position:fixed;left:0;top:0;width:160px;height:160px';
		const panel = document.createElement('div');
		panel.style.cssText =
			'position:absolute;left:32.25px;top:16.25px;width:80.5px;height:104px;transform:rotate(90deg)';
		const square = document.createElement('div');
		square.style.cssText =
			'position:absolute;left:0;top:0;width:80px;height:80px;transform:rotate(90deg)';
		panel.append(square);
		root.append(panel);
		document.body.append(root);
		const transformStyleCache = new WeakMap();
		const right = (element: HTMLElement) => {
			using plan = calculateTransforms({
				element,
				rootElement: root,
				transformStyleCache,
				isolated: false,
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
			});
			const {left, top, right: x, bottom} = plan.dimensions;
			return Math.max(
				...[
					new DOMPoint(left, top),
					new DOMPoint(x, top),
					new DOMPoint(left, bottom),
					new DOMPoint(x, bottom),
				].map((point) => point.matrixTransform(plan.totalMatrix).x),
			);
		};

		try {
			expect(right(square)).toBe(right(panel));
		} finally {
			root.remove();
		}
	},
);
