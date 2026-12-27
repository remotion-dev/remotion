import {onTestFinished} from 'vitest';
import {expect, test, vi} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	cropGridCell,
	expectExactPixels,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {nestedSpin} from './fixtures/nested-spin';

test.runIf(server.browser === 'chromium')(
	'samples only the rotated backdrop foreground for a nested invert filter',
	async () => {
		// Software Chrome uses a different blur kernel even without a child.
		// A neutral brightness filter still establishes the same backdrop root.
		const frames = hasHardImageEdges()
			? [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]
			: [0, 1, 2, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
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
	'aligns rotated single-line and wrapped captions near a filtered layer',
	async () => {
		const panel = {
			position: 'absolute',
			transform: 'rotate(90deg)',
			backdropFilter: 'brightness(1)',
		} as const;
		await expectNativePixels({
			columns: 8,
			cases: ['inside', 'beside', 'wrapped', 'counter', 'translated'].flatMap(
				(placement) => {
					const inside = placement === 'inside' || placement === 'translated';
					const wrapped = placement === 'wrapped' || placement === 'counter';
					return [12.5, 12.25, 12.75, 12].flatMap((top, row) =>
						[12.5, 12.25, 12.75, 12].map((left, index) => ({
							frame: 0,
							composition: cropGridCell(
								{
									id: placement + 'Caption' + row + index,
									width: 112,
									height: 112,
									durationInFrames: 1,
									fps: 30,
									component: () => (
										<div
											style={{
												position: 'absolute',
												// Keep the 112px layout, shifting only the black margins out of the grid.
												top: -14,
												width: 112,
												height: 112,
												background: 'black',
											}}
										>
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
														transform:
															placement === 'counter'
																? 'rotate(-90deg)'
																: panel.transform,
														translate:
															placement === 'translated'
																? '0.25px 0px'
																: undefined,
														backdropFilter: inside
															? panel.backdropFilter
															: 'none',
														left,
														top,
														width: 80,
														height: 80,
														color: 'white',
														font: '16px monospace',
														lineHeight: '21.5px',
													}}
												>
													{wrapped ? 'Hello wrapped caption' : 'Hello'}
													{inside ? (
														<div
															style={{
																position: 'absolute',
																inset: '48px 16px 16px',
																backdropFilter: 'invert(1)',
															}}
														/>
													) : null}
												</div>
												{inside ? null : (
													<div
														style={{
															position: 'absolute',
															inset: '92px 16px 4px',
															backdropFilter: 'invert(1)',
														}}
													/>
												)}
											</div>
										</div>
									),
								},
								{left: 8, width: 96, height: 84},
							),
						})),
					);
				},
			),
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

test.runIf(server.browser === 'chromium')(
	'keeps the outer filter when the rotated sample is integral only at export scale',
	async () => {
		// At 1.2x this box spans 45 device pixels. Rounding its CSS width
		// first would request a 45.6px texture and drop the filter.
		const scene = (nested: boolean) => ({
			id: 'RotatedSample',
			width: 60,
			height: 60,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{position: 'absolute', inset: 0, background: 'white'}}>
					<div
						style={{
							position: 'absolute',
							left: 10,
							top: 10,
							width: 37.5,
							height: 37.5,
							transform: 'rotate(90deg)',
							backdropFilter: 'invert(1)',
						}}
					>
						{nested ? (
							<div
								style={{
									position: 'absolute',
									inset: 5,
									backdropFilter: 'brightness(1)',
								}}
							/>
						) : null}
					</div>
				</div>
			),
		});
		const render = async (nested: boolean) =>
			(
				await renderStillOnWeb({
					composition: scene(nested),
					frame: 0,
					scale: 1.2,
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
					inputProps: {},
				})
			).blob({format: 'png'});
		const plain = await render(false);
		const withChild = await render(true);
		await expectExactPixels(scene(false), plain, withChild);
	},
);

test.runIf(server.browser === 'chromium').each(['inside', 'outside'])(
	'retains fractional baseline spacing in a rotated foreground with scrolling %s',
	async (location) => {
		const paint = vi.spyOn(
			OffscreenCanvasRenderingContext2D.prototype,
			'fillText',
		);
		onTestFinished(() => {
			paint.mockRestore();
		});
		await renderStillOnWeb({
			composition: {
				id: 'ScrolledSpin',
				width: 180,
				height: 180,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						ref={(node) => {
							if (node && location === 'outside')
								Object.defineProperty(node, 'scrollTop', {
									value: 0.5,
									configurable: true,
								});
						}}
						style={{position: 'absolute', inset: 0, overflow: 'hidden'}}
					>
						<div
							style={{
								position: 'absolute',
								left: 18,
								top: 60.5,
								width: 144,
								height: 60,
								transform: 'rotate(90deg)',
								font: '16px/21.5px Arial',
								backdropFilter: 'brightness(1)',
							}}
						>
							<div
								ref={(node) => {
									if (node && location === 'inside')
										Object.defineProperty(node, 'scrollTop', {
											value: 0.5,
											configurable: true,
										});
								}}
								style={{position: 'absolute', inset: 0, overflow: 'auto'}}
							>
								<div style={{position: 'absolute', left: 20, top: 10}}>A</div>
								<div style={{position: 'absolute', left: 80, top: 10.25}}>
									B
								</div>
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
			},
			frame: 0,
			inputProps: {},
			allowHtmlInCanvas: false,
			licenseKey: 'free-license',
		});
		const baseline = (letter: string) => {
			const call = paint.mock.calls.find(([text]) => text === letter);
			if (!call) throw new Error('Missing glyph ' + letter);
			return call[2];
		};

		expect(baseline('B') - baseline('A')).toBe(0.25);
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves wrapped and clamped SVG caption origins on a rotated backdrop',
	async () => {
		const scene = (clamped: boolean) => ({
			id: clamped ? 'ClampedGlass' : 'WrappedGlass',
			width: 264,
			height: 180,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{position: 'absolute', inset: 0, backgroundColor: 'white'}}>
					<div
						style={{
							position: 'absolute',
							left: 60.625,
							top: 48.25,
							width: 144,
							height: 84,
							transform: 'rotate(90deg)',
							backdropFilter: 'brightness(1)',
						}}
					>
						<div
							style={{
								position: 'absolute',
								top: 6,
								left: 8,
								width: 120,
								font: '16px/20px monospace',
								color: 'black',
								...(clamped
									? {
											display: '-webkit-box',
											WebkitLineClamp: 2,
											WebkitBoxOrient: 'vertical' as const,
											overflow: 'hidden',
										}
									: {}),
							}}
						>
							{clamped
								? 'Text over a moving image and more content beyond the last visible line'
								: 'Text over a moving image'}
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
		});
		const composition = makeNativeGrid(
			{
				columns: 2,
				cases: [false, true].map((clamped) => ({
					composition: cropGridCell(scene(clamped), {
						left: 100,
						width: 88,
						height: 160,
					}),
					frame: 0,
				})),
			},
			'white',
		);
		for (const scale of [1, 2])
			await expectNativePixels({composition, frame: 0, scale});
	},
);

test.runIf(server.browser === 'chromium')(
	'aligns a caption in a rotated foreground at double resolution',
	async () => {
		await expectNativePixels({
			frame: 0,
			scale: 2,
			composition: {
				id: 'CaptionDouble',
				width: 128,
				height: 128,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'white'}}>
						<div
							style={{
								position: 'absolute',
								left: 10.25,
								top: 10.25,
								width: 100,
								height: 100,
								transform: 'rotate(90deg)',
								color: 'black',
								font: '16px/21.5px monospace',
								backdropFilter: 'brightness(1)',
							}}
						>
							Hello
							<div
								style={{
									position: 'absolute',
									inset: '48px 5px 5px',
									backdropFilter: 'brightness(1)',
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
	'keeps a deep filter across unrotated foreground captures',
	async () => {
		const child = {
			position: 'absolute',
			inset: 5,
			backdropFilter: 'brightness(1)',
		} as const;
		await expectNativePixels({
			frame: 0,
			scale: 1,
			composition: {
				id: 'DeepGlass',
				width: 100,
				height: 100,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'white'}}>
						<div
							style={{
								position: 'absolute',
								top: 10.25,
								left: 10.25,
								width: 80,
								height: 80,
								transform: 'rotate(90deg)',
								backdropFilter: 'brightness(1)',
								background: 'red',
							}}
						>
							<div style={child}>
								<div
									style={{position: 'absolute', inset: 0, background: 'blue'}}
								/>
								<div
									style={{
										...child,
										transform: 'translateX(0px)',
										backdropFilter: 'brightness(0.5)',
									}}
								>
									<div style={child} />
								</div>
							</div>
						</div>
					</div>
				),
			},
		});
	},
);
