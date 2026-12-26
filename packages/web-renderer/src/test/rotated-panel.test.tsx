import {Img} from 'remotion';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {renderStillOnWeb} from '../render-still-on-web';
import {cropGridCell, expectNativePixels} from './expect-native-pixels';
import {rotatedPanel} from './fixtures/rotated-panel';
import {compareNativePixels} from './native-reference';

test.runIf(server.browser === 'chromium')(
	'rotates a border and its child around the same layout origin',
	async () => {
		// Keep the top-left origin and the original containing block for rotations.
		const composition = cropGridCell(rotatedPanel, {
			left: 0,
			width: 144,
			height: 128,
		});
		await expectNativePixels({
			cases: [
				0, 3, 4, 5, 14, 15, 16, 17, 20, 22, 24, 36, 38, 40, 41, 42, 43, 44, 47,
				48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58,
			].map((frame) => ({
				composition,
				frame,
			})),
			columns: 5,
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
		// The opacity surface must still cover the whole snapped panel.
		expect(
			(await compareNativePixels(await render(45), await render(46)))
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

const nestedCases = [
	'text mask',
	'rotation',
	'zoom',
	'image',
	'scale',
	'scroll',
	'canvas host',
	'depth',
	'motion depth',
	'cancelled rotation',
	'percentage cancellation',
	'nested canvas host',
	'plain canvas host',
	'scaled canvas host',
	'rotating canvas host',
];
test.runIf(server.browser === 'chromium').each(nestedCases)(
	'keeps nested right edges aligned with %s',
	(kind) => {
		const root = document.createElement('div');
		root.style.cssText = 'position:fixed;left:0;top:0;width:160px;height:160px';
		const panel = document.createElement('div');
		panel.style.cssText =
			'position:absolute;left:32.25px;top:16.25px;width:80.5px;height:104px;transform:rotate(90deg)';
		const square = document.createElement('div');
		square.style.cssText =
			'position:absolute;left:0;top:0;width:80px;height:80px;transform:rotate(90deg)';
		if (kind === 'text mask') {
			panel.style.width = '80px';
			panel.style.backgroundClip = 'text';
			square.style.cssText = 'position:absolute;inset:0;background:blue';
		}

		if (kind === 'motion depth') {
			panel.style.width = '80px';
			panel.style.border = '2px solid';
			panel.style.overflow = 'hidden';
			square.style.cssText =
				'position:absolute;inset:0;transform:rotateX(60deg);transform-origin:0 0;offset-path:path("M 0 0 L 100 0");offset-rotate:0deg;offset-anchor:0 0';
		}

		if (kind === 'canvas host' || kind === 'depth') {
			panel.style.width = '80px';
			panel.style.overflow = 'hidden';
			square.style.cssText =
				'position:absolute;left:0;top:0;width:80px;height:104px;background:red';
			if (kind === 'canvas host')
				square.append(document.createElement('canvas'));
			else square.style.transform = 'translateZ(1px)';
		}

		if (
			kind === 'percentage cancellation' ||
			kind === 'rotating canvas host' ||
			kind === 'cancelled rotation'
		) {
			panel.style.width = '80px';
			panel.style.overflow = 'hidden';
			square.style.cssText = 'position:absolute;inset:0;background:red';
			if (kind === 'rotating canvas host')
				panel.append(
					document.createElement('canvas'),
					document.createElement('div'),
				);
			else {
				panel.style.rotate = '90deg';
				panel.style.transform = 'rotate(-90deg)';
				if (kind === 'percentage cancellation') {
					panel.style.rotate = '6deg';
					panel.style.transform = 'translateX(10%) rotate(-6deg)';
				}
			}
		}

		if (kind === 'scale') {
			panel.style.cssText =
				'position:absolute;left:64.25px;top:64.25px;width:80px;height:80px;overflow:hidden;transform:scale(2)';
		}

		if (kind === 'scroll') {
			panel.style.cssText =
				'position:absolute;left:32.25px;top:16.75px;width:80px;height:104px;overflow:hidden;transform:rotate(90deg)';
			square.style.cssText =
				'position:absolute;left:0;top:0;width:80px;height:104px';
			const spacer = document.createElement('div');
			spacer.style.height = '150px';
			panel.append(spacer);
		}

		if (kind === 'zoom') {
			panel.style.cssText =
				'position:absolute;left:16.125px;top:8.125px;width:40px;height:52px;zoom:2;transform:rotate(90deg)';
			square.style.cssText =
				'position:absolute;left:0;top:0;width:80px;height:104px;zoom:0.5';
		}

		const fill = document.createElement('div');
		if (
			kind === 'plain canvas host' ||
			kind === 'nested canvas host' ||
			kind === 'scaled canvas host'
		) {
			panel.style.width = '80px';
			panel.style.overflow = 'hidden';
			square.style.cssText =
				'position:absolute;left:0;top:0.25px;width:80px;height:104px;transform:rotate(90deg);background:red;overflow:hidden';
			if (kind === 'scaled canvas host') square.style.transform = 'scale(2)';
			fill.style.cssText = 'position:absolute;inset:0;background:blue';
			if (kind === 'plain canvas host') {
				square.style.transform = 'none';
				square.style.background = 'linear-gradient(red,black)';
				fill.style.background = 'linear-gradient(blue,white)';
			}

			square.append(
				document.createElement('canvas'),
				fill,
				document.createElement('div'),
			);
		}

		const image = document.createElement('img');
		if (kind === 'image') {
			panel.style.width = '80px';
			square.style.cssText =
				'position:absolute;left:0.5px;top:0;width:80.5px;height:104px;transform:rotate(90deg)';
			image.style.cssText =
				'position:absolute;left:0;top:0;width:80px;height:104px;object-fit:cover';
			square.append(image);
		}

		panel.append(square);
		root.append(panel);
		document.body.append(root);
		if (kind === 'scroll') {
			panel.scrollTop = 0.5;
			square.style.top = panel.scrollTop + 'px';
		}

		const transformStyleCache = new WeakMap();
		const right = (element: HTMLElement, offset = 0) => {
			using plan = calculateTransforms({
				element,
				rootElement: root,
				transformStyleCache,
				isolated: false,
				layoutTranslation: offset ? {x: offset, y: 0, scrollRoot: root} : null,
				filterHandled: null,
				textMeasurement: null,
			});
			const geometry =
				element === image || kind === 'motion depth'
					? plan.getProjectedFillGeometry(null)
					: null;
			if (geometry) {
				expect(geometry.dimensions.x).toBe(plan.dimensions.x);
				expect(geometry.dimensions.y).toBe(plan.dimensions.y);
				expect(geometry.matrix.e).toBe(plan.totalMatrix.e);
			}

			const {
				left,
				top,
				right: x,
				bottom,
			} = geometry?.dimensions ?? plan.dimensions;
			return Math.max(
				...[
					new DOMPoint(left, top),
					new DOMPoint(x, top),
					new DOMPoint(left, bottom),
					new DOMPoint(x, bottom),
				].map(
					(point) =>
						point.matrixTransform(geometry?.matrix ?? plan.totalMatrix).x,
				),
			);
		};

		try {
			if (kind === 'percentage cancellation')
				expect(right(panel)).toBeCloseTo(
					112.25 + 8 * Math.cos(Math.PI / 30),
					4,
				);
			if (kind === 'cancelled rotation') expect(right(panel)).toBe(112.25);
			if (
				kind === 'plain canvas host' ||
				kind === 'nested canvas host' ||
				kind === 'scaled canvas host'
			)
				expect(right(fill)).toBe(right(square));
			else if (kind === 'motion depth')
				expect(right(square)).toBeLessThan(right(panel));
			else if (kind === 'image') {
				expect(right(image)).toBe(right(square));
				expect(right(image, 0.25)).toBe(right(square, 0.25));
			} else expect(right(square)).toBe(right(panel));
		} finally {
			root.remove();
		}
	},
);

test
	.runIf(server.browser === 'chromium')
	.each([
		'filter',
		'motion path',
		'wrapped filter',
		'captured caption',
		'captured counter-rotation',
		'captured highlight',
		'captured wrapped caption',
		'captured vertical writing',
		'vertical writing',
		'scaled vertical writing',
	])('moves the caption with its rotating panel under a %s', async (kind) => {
	const render = async (offset: number) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'filtered-caption',
					width: 160,
					height: 160,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 32 + offset,
								top: 16 + offset,
								width: 80,
								height: 104,
								transform: 'rotate(90deg)',
								overflow: 'hidden',
								background: 'black',
								border:
									kind === 'scaled vertical writing' ? '2px solid' : undefined,
							}}
						>
							<div
								style={
									kind.endsWith('vertical writing') &&
									!kind.startsWith('captured')
										? {}
										: kind.startsWith('captured')
											? {
													transform: 'translateX(0)',
													filter: 'drop-shadow(0 0 0 transparent)',
												}
											: kind !== 'motion path'
												? {filter: 'brightness(0.75)'}
												: {
														offsetPath: 'path("M 0 0 L 100 0")',
														offsetRotate: '0deg',
														offsetAnchor: '0 0',
													}
								}
							>
								{kind === 'captured counter-rotation' ? (
									<div
										style={{
											width: 80,
											height: 80,
											transform: 'rotate(-90deg)',
											font: '16px/20px Arial',
											color: 'white',
										}}
									>
										Caption
									</div>
								) : kind === 'captured highlight' ? (
									<div
										style={{
											position: 'relative',
											left: 0.25,
											font: '16px/20px Arial',
										}}
									>
										<span style={{background: 'yellow', color: 'black'}}>
											One two three four five six
										</span>
									</div>
								) : kind.endsWith('vertical writing') ? (
									<div
										style={{
											marginLeft: 0.25,
											marginTop: 0.25,
											writingMode: 'vertical-rl',
											color: 'white',
											font: '18px Arial',
										}}
									>
										Caption
									</div>
								) : kind === 'wrapped filter' ||
								  kind === 'captured wrapped caption' ? (
									<div style={{font: '18px Arial', color: 'white'}}>
										Caption wraps here
									</div>
								) : (
									<span
										style={{
											color: 'white',
											font: '18px Arial',
											whiteSpace: 'nowrap',
										}}
									>
										Caption
									</span>
								)}
							</div>
						</div>
					),
				},
				scale: kind === 'scaled vertical writing' ? 2 : 1,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	expect(
		(await compareNativePixels(await render(0), await render(0.25)))
			.mismatchedPixels,
	).toBe(0);
});

test
	.runIf(server.browser === 'chromium')
	.each(['wrapped highlights', 'image', 'padded image', 'layer cover'])(
	'aligns %s inside counter-rotating panels',
	async (kind) => {
		const bitmap = document.createElement('canvas');
		bitmap.width = 80;
		bitmap.height = 104;
		const ctx = bitmap.getContext('2d')!;
		ctx.fillStyle = 'lime';
		for (let x = 0; x < 80; x += 2) ctx.fillRect(x, 0, 1, 104);
		const src = bitmap.toDataURL();
		const render = async (offset: number, cover = false) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'WrappedHighlight',
						width: 160,
						height: 160,
						fps: 30,
						durationInFrames: 1,
						component: () => {
							const panel = (
								<div
									style={{
										position: 'absolute',
										left: 32 + offset,
										top: 16 + offset,
										width: 80,
										height: 104,
										transform: 'rotate(90deg)',
									}}
								>
									<div
										style={{
											position: 'absolute',
											left: kind === 'wrapped highlights' ? offset : 0,
											top: kind === 'wrapped highlights' ? offset : 0,
											width: 80,
											height: 104,
											transform: 'rotate(-90deg)',
											background: 'black',
											font: '16px/20px Arial',
										}}
									>
										{kind === 'wrapped highlights' ? (
											<span style={{background: 'yellow', color: 'black'}}>
												One two three four five six
											</span>
										) : (
											<Img
												src={src}
												style={{
													display: 'block',
													objectFit: cover ? 'cover' : 'fill',
													padding: kind === 'padded image' ? 2 : 0,
												}}
											/>
										)}
									</div>
								</div>
							);
							return kind === 'layer cover' ? (
								<div
									style={{
										position: 'absolute',
										inset: 0,
										transformOrigin: '0 0',
										transform: 'scale(2)',
										opacity: 0.8,
									}}
								>
									{panel}
								</div>
							) : (
								panel
							);
						},
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		// At natural size, cover and fill must paint identical stripes.
		expect(
			(
				await compareNativePixels(
					await render(kind === 'layer cover' ? 0.25 : 0),
					await render(0.25, kind === 'layer cover'),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the gradient mask aligned with translucent glyphs',
	async () => {
		const render = async (offset: number) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'masked-caption',
						width: 160,
						height: 160,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div
								style={{
									position: 'absolute',
									left: 32 + offset,
									top: 16 + offset,
									width: 80,
									height: 104,
									transform: 'rotate(90deg)',
									overflow: 'hidden',
									backgroundColor: 'black',
									backgroundImage: 'linear-gradient(white,black),none',
									backgroundClip: 'text,border-box',
									font: '20px Arial',
									color: '#ffffff80',
								}}
							>
								Title
							</div>
						),
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		expect(
			(await compareNativePixels(await render(0), await render(0.25)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the lower background covered under a rotated text mask',
	async () => {
		const panel = (
			color: string,
			backgroundClip = 'text,border-box',
			backgroundImage = 'linear-gradient(white,black),none',
		) => ({
			id: 'text-mask-owner',
			width: 128,
			height: 112,
			durationInFrames: 1,
			fps: 30,
			component: () => (
				<div style={{position: 'absolute', inset: 0, background: 'white'}}>
					<div
						style={{
							position: 'absolute',
							left: 32.25,
							top: 16.25,
							width: 80,
							height: 104,
							transform: 'rotate(90deg)',
							overflow: 'hidden',
							backgroundImage,
							backgroundClip,
							backgroundColor: color,
						}}
					>
						Title
						<div style={{position: 'absolute', inset: 0, background: 'blue'}} />
					</div>
				</div>
			),
		});
		await expectNativePixels({composition: panel('red'), frame: 0, scale: 2});
		const render = async (
			color: string,
			clip: string | null,
			images: string | null,
		) => {
			const {blob} = await renderStillOnWeb({
				composition: panel(color, clip ?? undefined, images ?? undefined),
				frame: 0,
				scale: 2,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			return blob({format: 'png'});
		};

		const short = 'text,border-box';
		const expanded = short + ',text';
		for (const images of [
			'linear-gradient(white,black),none,none',
			'linear-gradient(white,black),none',
		]) {
			expect(
				(
					await compareNativePixels(
						await render('red', short, images),
						await render('red', expanded, images),
					)
				).mismatchedPixels,
				images,
			).toBe(0);
		}

		expect(
			(
				await compareNativePixels(
					await render('red', null, null),
					await render('green', null, null),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test.runIf(server.browser === 'chromium').each([1, 2])(
	'keeps a gradient flush with a transform-free wrapper at zoom %i inside a rotated panel',
	async (zoom) => {
		const render = async (inset: number) => {
			const {blob} = await renderStillOnWeb({
				composition: {
					id: 'nested-text-mask',
					width: 128,
					height: 112,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 32.25,
								top: 16.25,
								width: 80,
								height: 104,
								transform: 'rotate(90deg)',
							}}
						>
							<div
								style={{
									position: 'absolute',
									left: 0,
									zoom,
									top: 0.25 / zoom,
									width: 80 / zoom,
									height: 104 / zoom,
									overflow: 'hidden',
									backgroundClip: zoom === 1 ? 'text' : 'border-box',
									backgroundImage: 'linear-gradient(red,red)',
								}}
							>
								Title
								<div
									style={{
										position: 'absolute',
										zoom: 1 / zoom,
										inset,
										background: 'linear-gradient(blue,blue)',
									}}
								/>
							</div>
						</div>
					),
				},
				frame: 0,
				scale: 4,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			return blob({format: 'png'});
		};

		// An oversized solid gradient clipped to the host must cover the same pixels.
		expect(
			(await compareNativePixels(await render(0), await render(-2)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test.runIf(server.browser === 'chromium')(
	'leaves the local caption pivot intact in a nested backdrop capture',
	() => {
		const root = document.createElement('div');
		root.style.cssText =
			'position:fixed;left:4.25px;top:4.25px;width:104px;height:104px;backdrop-filter:brightness(1)';
		const element = document.createElement('div');
		element.style.cssText =
			'position:absolute;left:12.5px;top:12.25px;width:80px;height:104px;transform:rotate(90deg);backdrop-filter:brightness(1)';
		const fill = document.createElement('div');
		fill.style.cssText = 'width:100%;height:100%';
		element.append(fill);
		root.append(element);
		document.body.append(root);
		try {
			const read = (node: HTMLElement) => {
				using plan = calculateTransforms({
					element: node,
					rootElement: root,
					transformStyleCache: new WeakMap(),
					isolated: false,
					layoutTranslation: null,
					filterHandled: null,
					textMeasurement: null,
				});
				return {
					dimensions: plan.dimensions.toJSON(),
					matrix: plan.totalMatrix.toJSON(),
				};
			};

			const panel = read(element); // Rounding 16.5 to 17 here moves the caption a pixel. The
			// foreground walk needs the 12.25px offset relative to its root.
			expect(panel.dimensions.top - root.getBoundingClientRect().top).toBe(
				12.25,
			);
			expect(read(fill)).toEqual(panel);
		} finally {
			root.remove();
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps wrapped text on the inherited rotation grid',
	() => {
		const root = document.createElement('div');
		root.style.cssText = 'position:fixed;inset:0';
		const panel = document.createElement('div');
		panel.style.cssText =
			'position:absolute;left:33px;top:16px;width:80px;height:104px;transform:rotate(90deg)';
		panel.textContent = 'A caption that wraps across multiple lines';
		root.append(panel);
		document.body.append(root);
		try {
			using plan = calculateTransforms({
				element: panel,
				rootElement: root,
				transformStyleCache: new WeakMap(),
				isolated: false,
				layoutTranslation: {x: 0.25, y: 0, scrollRoot: root},
				filterHandled: null,
				textMeasurement: null,
			});
			const text = plan.getTextMatrix();
			expect(text).not.toBeNull();
			const actual = new DOMPoint(
				plan.layoutDimensions.x,
				plan.layoutDimensions.y,
			).matrixTransform(text!);
			const expected = new DOMPoint(
				plan.dimensions.x,
				plan.dimensions.y,
			).matrixTransform(plan.totalMatrix);
			expect([actual.x, actual.y]).toEqual([expected.x, expected.y]);
		} finally {
			root.remove();
		}
	},
);
