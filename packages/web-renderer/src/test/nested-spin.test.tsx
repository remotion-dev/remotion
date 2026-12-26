import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {expectNativePixels} from './expect-native-pixels';
import {nestedSpin} from './fixtures/nested-spin';

test.runIf(server.browser === 'chromium')(
	'samples only the rotated backdrop foreground for a nested invert filter',
	async () => {
		// Software Chrome uses a different blur kernel even without a child.
		// A neutral brightness filter still establishes the same backdrop root.
		const frames = hasHardImageEdges()
			? [8, 9, 10, 11, 12, 13, 14]
			: [0, 1, 2, 8, 9, 10, 11, 12, 13, 14];
		await expectNativePixels({
			columns: hasHardImageEdges() ? 3 : 4,
			cases: frames.map((frame) => ({composition: nestedSpin, frame})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps a rotated foreground on the device pixel grid at fractional scale',
	async () => {
		// 44 device pixels divided by 1.2 and multiplied back round up to 45 with Math.ceil.
		await expectNativePixels({
			frame: 0,
			scale: 1.2,
			composition: {
				id: 'FractionalSpin',
				width: 60,
				height: 60,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'white'}}>
						<div
							style={{
								position: 'absolute',
								left: 10,
								top: 10,
								width: 35,
								height: 35,
								transform: 'rotate(90deg)',
								backdropFilter: 'brightness(1)',
								background: 'red',
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: 5,
									backdropFilter: 'invert(1)',
								}}
							/>
						</div>
					</div>
				),
			},
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps inherited translation outside a rotated foreground inside an opacity group',
	async () => {
		await expectNativePixels({
			frame: 0,
			scale: 1,
			composition: {
				id: 'TranslatedSpin',
				width: 60,
				height: 60,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'black'}}>
						<div style={{position: 'absolute', inset: 0, translate: '0.25px'}}>
							<div style={{position: 'absolute', inset: 0, opacity: 0.75}}>
								<div
									style={{
										position: 'absolute',
										left: 10,
										top: 10,
										width: 40,
										height: 30,
										transform: 'rotate(90deg)',
										backdropFilter: 'brightness(1)',
									}}
								>
									<div
										style={{
											position: 'absolute',
											inset: 5,
											backdropFilter: 'invert(1)',
											backgroundColor: 'red',
										}}
									/>
								</div>
							</div>
						</div>
					</div>
				),
			},
		});
	},
);
