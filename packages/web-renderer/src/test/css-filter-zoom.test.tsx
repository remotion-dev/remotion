import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';

test('scales drop shadow offsets and blur radii under direct and inherited zoom', async () => {
	const composition = {
		id: 'zoomed-drop-shadow',
		width: 352,
		height: 216,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 352, height: 216, backgroundColor: 'white'}}>
				{[0.5, 1, 1.5, 2].map((zoom, i) => (
					<div
						key={zoom}
						style={{position: 'absolute', left: 4 + i * 88, top: 6}}
					>
						<div
							style={{
								zoom,
								width: 24,
								height: 24,
								backgroundColor: '#245bff',
								filter: 'drop-shadow(16px 8px 0 #ff7540)',
							}}
						/>
						<div style={{position: 'absolute', left: 24, top: 110}}>
							<div style={{zoom}}>
								<div
									style={{
										width: 24,
										height: 24,
										backgroundColor: '#245bff',
										transform: 'rotate(90deg)',
										filter: 'drop-shadow(-16px 8px 0 #ff7540)',
									}}
								/>
							</div>
						</div>
						<div style={{position: 'absolute', left: 16, top: 166}}>
							<div
								style={{
									zoom,
									width: 12,
									height: 12,
									backgroundColor: '#245bff',
									filter: 'blur(2px)',
								}}
							/>
						</div>
					</div>
				))}
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('keeps child shadow ink and clips the filtered output at CSS zoom', async () => {
	const composition = {
		id: 'zoomed-filter-clip',
		width: 336,
		height: 80,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 336, height: 80, backgroundColor: 'white'}}>
				{[
					'none',
					'inset(4px)',
					'circle(50%)',
					'polygon(0 0,100% 0,0 100%)',
				].map((clipPath, i) => (
					<div
						key={clipPath}
						style={{
							position: 'absolute',
							left: i === 0 ? 16 : 96 + i * 60,
							top: 20,
						}}
					>
						<div
							style={{
								zoom: 2,
								width: 20,
								height: 20,
								backgroundColor: 'red',
								filter: 'blur(2px)',
								clipPath,
							}}
						>
							{i === 0 ? (
								<div
									style={{
										width: 20,
										height: 20,
										backgroundColor: 'red',
										filter: 'drop-shadow(40px 0 0 blue)',
									}}
								/>
							) : null}
						</div>
					</div>
				))}
			</div>
		),
	};
	const result = await renderStillOnWeb({
		composition,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const canvas = await result.canvas();
	const ctx = canvas.getContext('2d')!;
	const pixel = (x: number, y: number) =>
		Array.from(ctx.getImageData(x, y, 1, 1).data);
	expect(pixel(116, 40)).toEqual([0, 0, 255, 255]);
	// The filter sees the full box before the inset clips it.
	expect(pixel(163, 40)).toEqual([255, 255, 255, 255]);
	expect(pixel(176, 40)).toEqual([255, 0, 0, 255]);
	for (const left of [156, 216, 276]) {
		expect(pixel(left - 1, 40)).toEqual([255, 255, 255, 255]);
		expect(pixel(left + 40, 40)).toEqual([255, 255, 255, 255]);
	}

	expect(pixel(217, 21)).toEqual([255, 255, 255, 255]);
	expect(pixel(310, 54)).toEqual([255, 255, 255, 255]);
});
