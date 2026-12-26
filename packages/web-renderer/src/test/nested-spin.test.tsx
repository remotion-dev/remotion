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

test.runIf(server.browser === 'chromium')(
	'aligns the caption to the inner rotated backdrop foreground',
	async () => {
		const panel = {
			position: 'absolute',
			transform: 'rotate(90deg)',
			backdropFilter: 'brightness(1)',
		} as const;
		await expectNativePixels({
			columns: 2,
			cases: [12.5, 12.25, 12.75, 12].map((top, index) => ({
				frame: 0,
				composition: {
					id: 'NestedCaption' + index,
					width: 112,
					height: 112,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div style={{position: 'absolute', inset: 0, background: 'black'}}>
							<div
								style={{
									...panel,
									left: 4.25,
									top: 4.25,
									width: 104,
									height: 104,
								}}
							>
								<div
									style={{
										...panel,
										left: 12.5,
										top,
										width: 80,
										height: 80,
										color: 'white',
										font: '16px monospace',
										lineHeight: '21.5px',
									}}
								>
									Hello
									<div
										style={{
											position: 'absolute',
											inset: '48px 16px 16px',
											backdropFilter: 'invert(1)',
										}}
									/>
								</div>
							</div>
						</div>
					),
				},
			})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'wraps a rotated caption around an external float',
	async () => {
		const composition = {
			id: 'FloatPanel',
			width: 240,
			height: 156,
			durationInFrames: 1,
			fps: 30,
			component: () => (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						font: '20px/24px monospace',
						background: 'white',
					}}
				>
					<div
						style={{
							float: 'left',
							width: 120,
							height: 48,
							backgroundColor: 'red',
						}}
					/>
					<div
						style={{
							transform: 'rotate(180deg)',
							backdropFilter: 'brightness(1)',
						}}
					>
						<div style={{color: 'black'}}>
							This caption wraps around a floating image.
						</div>

						<div
							style={{
								position: 'absolute',
								inset: 0,
								backdropFilter: 'brightness(1)',
							}}
						/>
					</div>
				</div>
			),
		};
		await expectNativePixels({
			composition,
			frame: 0,
			scale: 1,
		});
	},
);
