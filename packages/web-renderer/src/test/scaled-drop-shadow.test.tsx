import '../symbol-dispose';
import {expect, test} from 'vitest';
import {hasPixelAlignedShadow} from '../drawing/filter-outsets';
import {expectNativePixels} from './expect-native-pixels';

// WebKit uses an SVG filter surface and natively interpolates the scaled edges.
test.runIf('filter' in OffscreenCanvasRenderingContext2D.prototype)(
	'keeps hard shadows sharp when unequal scales preserve pixel alignment',
	async () => {
		await expectNativePixels({
			columns: 3,
			cases: [
				'scaleX(2)',
				'scaleY(3)',
				'scale(2, 3)',
				'scaleX(1.5)',
				'scaleY(1.5)',
				'scale(1.5, 2)',
				'scaleX(1.2)',
				'scaleY(1.1)',
				'scale(1.2, 1.5)',
			].map((transform, index) => ({
				frame: 0,
				composition: {
					id: 'scaled-drop-shadow-' + index,
					width: 160,
					height: 172,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 10,
								top: 10,
								width: 30,
								height: 20,
								backgroundColor: 'red',
								transformOrigin: '0 0',
								transform,
								filter: 'drop-shadow(40px 30px 0 blue)',
							}}
						/>
					),
				},
			})),
		});
	},
);

test('requires a whole shadow offset on both the source and destination', () => {
	const matrix = new DOMMatrix().scale(1.5, 2);
	expect(hasPixelAlignedShadow('drop-shadow(-4px 1px 0 blue)', matrix)).toBe(
		true,
	);
	expect(hasPixelAlignedShadow('drop-shadow(-3px 1px 0 blue)', matrix)).toBe(
		false,
	);
	expect(hasPixelAlignedShadow('drop-shadow(-4px 0.5px 0 blue)', matrix)).toBe(
		false,
	);
	expect(hasPixelAlignedShadow('drop-shadow(-4px 1px 1px blue)', matrix)).toBe(
		false,
	);
});
