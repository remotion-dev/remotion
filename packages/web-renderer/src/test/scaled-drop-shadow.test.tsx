import '../symbol-dispose';
import {test} from 'vitest';
import {expectNativePixels} from './expect-native-pixels';

// WebKit uses an SVG filter surface and natively interpolates the scaled edges.
test.runIf('filter' in OffscreenCanvasRenderingContext2D.prototype)(
	'keeps hard shadows sharp under unequal integer scales with canvas filters',
	async () => {
		await expectNativePixels({
			columns: 3,
			cases: ['scaleX(2)', 'scaleY(3)', 'scale(2, 3)'].map(
				(transform, index) => ({
					frame: 0,
					composition: {
						id: 'scaled-drop-shadow-' + index,
						width: 200,
						height: 200,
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
				}),
			),
		});
	},
);
