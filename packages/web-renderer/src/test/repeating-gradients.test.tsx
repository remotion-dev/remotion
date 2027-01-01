import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {repeatingGradients} from './fixtures/repeating-gradients';

test.each([0, 1, 2, 3])(
	'paints repeating linear, radial and conic backgrounds at frame %i',
	async (frame) => {
		const scale = frame === 1 ? 2 : 1;
		const still = await renderStillOnWeb({
			composition: repeatingGradients,
			frame,
			scale,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const canvas = await still.canvas();
		const {width, height} = canvas;
		expect(width).toBe(repeatingGradients.width * scale);
		expect(height).toBe(repeatingGradients.height * scale);
		const {data} = canvas.getContext('2d')!.getImageData(0, 0, width, height);

		// Sample inside the bands so antialiasing at the stops is immaterial.
		const check = (x: number, y: number, rgb: number[]) => {
			const offset = (y * width + x) * scale * 4;
			for (const [i, channel] of rgb.entries()) {
				expect(
					Math.abs(data[offset + i] - channel),
					`(${x}, ${y}) channel ${i}`,
				).toBeLessThanOrEqual(2);
			}

			expect(data[offset + 3]).toBe(255);
		};

		const background = [23, 37, 56];
		const pink = [255, 0, 85];
		const blue = [68, 136, 238];
		const green = [80, 222, 201];
		// Only a repeating tile fills the gap left by background-position.
		const left = frame === 2 ? 16 : 12;
		check(left + 2, 63, frame === 0 || frame === 2 ? pink : background);
		check(left + 8, 63, frame === 0 ? blue : pink);
		check(left + 142, 63, blue);
		check(left + 157, 63, pink);

		// The radial gradient starts at x=234.6 and alternates every 6px.
		check(184, 63, frame === 1 ? green : background);
		for (let ring = 0; ring < 18; ring++) {
			check(237 + ring * 6, 63, ring % 2 === 0 ? green : background);
		}

		// Adjacent sectors after several repeats of the conic gradient.
		check(133, 177, [255, 188, 84]);
		check(133, 187, [241, 85, 84]);

		// A gap, each stripe and their intersection in the third 54px tile.
		// Frame 3 composites #f558 over #263c61 once or twice.
		const stripe = frame === 3 ? [154, 73, 91] : [255, 255, 255];
		check(301, 136, [38, 60, 97]);
		check(295, 136, stripe);
		check(301, 132, stripe);
		check(295, 132, frame === 3 ? [208, 80, 88] : stripe);
	},
);
