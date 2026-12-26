import {expect, test, vi} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import '../symbol-dispose';
import {
	borderRadius,
	nativeRoundedClipping,
	nativeRoundedClipCases,
} from './fixtures/border-radius';
import {borderRadiusClamped} from './fixtures/border-radius-clamped';
import {borderRadiusDifferent} from './fixtures/border-radius-different';
import {borderRadiusElliptical} from './fixtures/border-radius-elliptical';
import {borderRadiusNested} from './fixtures/border-radius-nested';
import {borderRadiusNestedOverflowHidden} from './fixtures/border-radius-nested-overflow-hidden';
import {borderRadiusNone} from './fixtures/border-radius-none';
import {borderRadiusPercentage} from './fixtures/border-radius-percentage';
import {borderRadiusPill} from './fixtures/border-radius-pill';
import {borderRadiusSimple} from './fixtures/border-radius-simple';
import {compareNativePixels} from './native-reference';
import {testCompositions} from './utils';

test('renders circular, elliptical, percentage and clamped corners', async () => {
	await testCompositions({
		testId: 'border-radius-shapes',
		cases: [
			borderRadius,
			borderRadiusSimple,
			borderRadiusElliptical,
			borderRadiusDifferent,
			borderRadiusPercentage,
			borderRadiusNone,
			borderRadiusClamped,
			borderRadiusPill,
		].map((composition) => ({composition, frame: 0})),
		columns: 4,
		scale: null,
	});
});

test('clips nested radii with and without hidden overflow', async () => {
	await testCompositions({
		testId: 'border-radius-clipping',
		cases: [borderRadiusNested, borderRadiusNestedOverflowHidden].map(
			(composition) => ({composition, frame: 0}),
		),
		columns: 2,
		scale: null,
	});
});

test('preserves exact Canvas clipping when an SVG fill cannot decode', async () => {
	const frame = 1;
	// Exercise the existing clipping path, including on sites that block
	// data images. The successful fill path is compared with browser CSS.
	const {decode} = HTMLImageElement.prototype;
	const fallback = vi
		.spyOn(HTMLImageElement.prototype, 'decode')
		.mockImplementation(function (this: HTMLImageElement) {
			if (this.src.startsWith('data:image/svg+xml,'))
				return Promise.reject(new Error('SVG unavailable'));
			return decode.call(this);
		});
	const canvas = new OffscreenCanvas(
		nativeRoundedClipping.width,
		nativeRoundedClipping.height,
	);
	try {
		const context = canvas.getContext('2d')!;
		context.fillStyle = 'white';
		context.fillRect(0, 0, canvas.width, canvas.height);
		// Use explicit normalized radii as an independent Canvas reference.
		for (const [index, sample] of nativeRoundedClipCases.entries()) {
			context.save();
			context.translate(
				20 + (index % 3) * 180 + frame * 4,
				20 + Math.floor(index / 3) * 120,
			);
			context.beginPath();
			if (sample.nativeInset > 0) {
				context.rect(
					sample.nativeInset,
					sample.nativeInset,
					100 - sample.nativeInset * 2,
					80 - sample.nativeInset * 2,
				);
			} else {
				context.roundRect(
					0,
					0,
					100,
					80,
					sample.nativeRadii.map((radius) =>
						typeof radius === 'number' ? radius : {x: radius[0], y: radius[1]},
					),
				);
			}

			context.clip();
			context.fillStyle = sample.color;
			context.fillRect(
				sample.nativeInset,
				sample.nativeInset,
				100 - sample.nativeInset * 2,
				80 - sample.nativeInset * 2,
			);
			context.restore();
		}

		const reference = await canvas.convertToBlob({type: 'image/png'});
		const actual = await (
			await renderStillOnWeb({
				licenseKey: 'free-license',
				composition: nativeRoundedClipping,
				frame,
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const comparison = await compareNativePixels(reference, actual);
		expect(comparison.mismatchedPixels, comparison.evidence ?? undefined).toBe(
			0,
		);
	} finally {
		fallback.mockRestore();
		canvas.width = 0;
		canvas.height = 0;
	}
});

test('paints solid borders and rounded fills with shared edge coverage', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const cases = ['999px', '50%', '22px / 10px', '4px 24px', '12px'].map(
		(radius, index) => ({
			frame: 0,
			composition: {
				...borderRadiusPill,
				id: 'rounded-border-' + index,
				component: () => (
					<div
						style={{
							position: 'absolute',
							left: 45,
							top: 30,
							width: 201,
							height: 51,
							boxSizing: 'border-box',
							borderRadius: radius,
							border: index + 1 + 'px solid #ff6dae',
							backgroundColor: index === 3 ? 'transparent' : 'teal',
							backgroundImage:
								index === 4
									? 'linear-gradient(to right, red 50%, blue 50%)'
									: 'none',
						}}
					/>
				),
			},
		}),
	);
	await expectNativePixels({
		columns: 3,
		cases: [{composition: borderRadiusPill, frame: 0}, ...cases],
	});
});

test('paints scaled and rotated rounded borders and their fills together', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await expectNativePixels({
		columns: 3,
		cases: [
			{radius: '20px / 5px', transform: 'scale(2)'},
			{radius: '16px', transform: 'scale(1.25)'},
			{radius: '50%', transform: 'scale(2)'},
			{radius: '6px 20px', transform: 'rotate(12deg) scale(1.25)'},
			{radius: '20px / 5px', transform: 'rotate(90deg)'},
			{radius: '50%', transform: 'rotate(-6deg)'},
		].map(({radius, transform}, index) => ({
			frame: 0,
			composition: {
				id: 'scaled-border-' + index,
				width: 128,
				height: 80,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{position: 'absolute', inset: 0, backgroundColor: 'black'}}
					>
						<div
							style={{
								position: 'absolute',
								left: 32,
								top: 20,
								width: 64,
								height: 40,
								boxSizing: 'border-box',
								border: '12px solid white',
								borderRadius: radius,
								backgroundColor: 'blue',
								transform,
							}}
						/>
					</div>
				),
			},
		})),
	});
});
