import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {backgroundColor} from './fixtures/background-color';
import {testImage} from './utils';

test('should render background-color', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: backgroundColor,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'background-color'});
});

test('snaps both edges of fractional solid fills before filtering in Chromium', async (t) => {
	if (!/Chrome\/|Chromium\//.test(navigator.userAgent)) return t.skip();
	const result = await renderStillOnWeb({
		composition: {
			...backgroundColor,
			width: 96,
			height: 32,
			component: () => (
				<div style={{width: 96, height: 32, background: 'white'}}>
					{[0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((part, i) => (
						<div
							key={part}
							style={{
								position: 'absolute',
								left: 2 + i * 12 + part,
								top: 4 + part,
								width: 7.375,
								height: 20.625,
								background: 'red',
								filter: i % 2 ? 'brightness(1)' : 'none',
							}}
						/>
					))}
				</div>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	const expected = new OffscreenCanvas(96, 32).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 96, 32);
	expected.fillStyle = 'red';
	// Native Chrome rectangles for eighth-pixel offsets from 0 through 7/8.
	for (const [x, y, w, h] of [
		[2, 4, 7, 21],
		[14, 4, 8, 21],
		[26, 4, 8, 21],
		[38, 4, 8, 21],
		[51, 5, 7, 20],
		[63, 5, 7, 20],
		[75, 5, 7, 20],
		[87, 5, 7, 21],
	])
		expected.fillRect(x, y, w, h);
	expect(ctx.getImageData(0, 0, 96, 32).data).toEqual(
		expected.getImageData(0, 0, 96, 32).data,
	);
});

test('snaps the clipped solid background after subtracting fractional padding', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const result = await renderStillOnWeb({
		composition: {
			...backgroundColor,
			width: 128,
			height: 64,
			component: () => (
				<div style={{width: 128, height: 64, background: 'white'}}>
					<div
						style={{
							position: 'absolute',
							left: 0.484375,
							top: 54.484375,
							width: 1,
							height: 1,
							boxSizing: 'content-box',
							padding: '.499px',
							transformBox: 'content-box',
							translate: '100% 100%',
							background: 'red',
						}}
					/>
					<div
						style={{
							position: 'absolute',
							left: 0.4375,
							top: 60,
							width: 1,
							height: 1,
							boxSizing: 'content-box',
							padding: '0 100.0625px',
							backgroundColor: 'red',
							backgroundClip: 'content-box',
						}}
					/>
					{[1, 2].map((zoom) => (
						<div
							key={zoom}
							style={{position: 'absolute', left: zoom * 16, top: 48}}
						>
							<div
								style={{
									zoom,
									width: 1,
									height: 1,
									boxSizing: 'content-box',
									padding: zoom === 1 ? '.499px' : '.2495px',
									backgroundColor: 'red',
									backgroundClip: 'content-box',
								}}
							/>
						</div>
					))}
					{/* Quantized layout leaves a negative content width straddling x=0.5. */}
					<div
						style={{
							position: 'absolute',
							top: 48,
							left: 0.25,
							width: 0.5,
							height: 14,
							boxSizing: 'border-box',
							padding: '0 .26px',
							backgroundColor: 'red',
							backgroundClip: 'content-box',
						}}
					/>

					{[0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((part, i) => (
						<div key={part}>
							{[10.25, 1.25].map((width, row) => (
								<div
									key={width}
									style={{
										position: 'absolute',
										left: 16 * i + part,
										top: 16 * row,
										width,
										height: 14,
										boxSizing: 'border-box',
										padding: '0 .625px',
										backgroundColor: 'red',
										backgroundClip: 'content-box',
									}}
								/>
							))}
							<div
								style={{
									position: 'absolute',
									left: 16 * i + part,
									top: 32,
									width: 10.25,
									height: 14,
									boxSizing: 'border-box',
									border: '1px solid transparent',
									backgroundColor: 'red',
									backgroundClip: 'padding-box',
								}}
							/>
						</div>
					))}
				</div>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	const expected = new OffscreenCanvas(128, 64).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 128, 64);
	expected.fillStyle = 'red';
	// Chrome leaves the middle row empty. The padding consumes the entire box.
	for (const x of [1, 17, 33, 49, 65, 81, 97, 114])
		expected.fillRect(x, 0, 9, 14);
	for (const [x, width] of [
		[1, 8],
		[17, 8],
		[33, 9],
		[49, 9],
		[66, 8],
		[82, 8],
		[98, 8],
		[114, 8],
	])
		expected.fillRect(x, 33, width, 12);
	// Chromium truncates each inset to 31/64 of a CSS pixel before snapping.
	expected.fillRect(16, 48, 1, 1);
	expected.fillRect(32, 48, 2, 2);
	expected.fillRect(1, 55, 2, 2);
	expected.fillRect(101, 60, 1, 1);
	expect(ctx.getImageData(0, 0, 128, 64).data).toEqual(
		expected.getImageData(0, 0, 128, 64).data,
	);
});

test('keeps individual translations above a precomposed opacity group', async (t) => {
	if (!/Chrome\/|Chromium\//.test(navigator.userAgent)) return t.skip();
	const render = async (outside: boolean) => {
		const translate = '0.25px 0.75px';
		const result = await renderStillOnWeb({
			composition: {
				...backgroundColor,
				width: 32,
				height: 24,
				component: () => (
					<div style={{translate: outside ? translate : 'none'}}>
						<div
							style={{opacity: 0.5, translate: outside ? 'none' : translate}}
						>
							<div style={{width: 12, height: 8, background: 'red'}} />
							<div style={{width: 16, height: 8, background: 'blue'}} />
						</div>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return (await result.canvas()).getContext('2d')!.getImageData(0, 0, 32, 24)
			.data;
	};

	const expected = await render(false);
	expect(expected[3]).toBeGreaterThan(0);
	expect(expected[3]).toBeLessThan(127);
	expect(await render(true)).toEqual(expected);
});

test('retains fractional motion across an integral measured position', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const result = await renderStillOnWeb({
		composition: {
			...backgroundColor,
			width: 24,
			height: 88,
			component: () => (
				<>
					{[0.5, 0.625, 0.75].map((x, i) =>
						[{translate: x + 'px'}, {transform: 'translateX(' + x + 'px)'}].map(
							(motion, column) => (
								<div
									key={motion.translate ?? motion.transform}
									style={{
										position: 'absolute',
										top: i * 8,
										left: 0.375 + 12 * column,
										...motion,
										width: 10,
										height: 8,
										background: 'red',
									}}
								/>
							),
						),
					)}
					<div
						style={{
							position: 'absolute',
							left: 6.375,
							boxSizing: 'border-box',
							top: 24,
							width: 4,
							height: 4,
							border: '1px solid black',
							background: 'red',
							transformOrigin: '0 0',
							transform: 'scale(16)',
						}}
					/>
				</>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	const expected = new OffscreenCanvas(24, 88).getContext('2d')!;
	expected.fillStyle = 'red';
	for (let i = 0; i < 3; i++) {
		expected.fillRect(0.5 + i / 8, i * 8, 10, 8);
		expected.fillRect(12.5 + i / 8, i * 8, 10, 8);
	}

	// The scaled fill must start at the same fractional edge as its border.
	expected.translate(6.375, 24);
	expected.scale(16, 16);
	expected.fillRect(0, 0, 4, 4);
	expected.strokeRect(0.5, 0.5, 3, 3);
	expect(ctx.getImageData(0, 0, 24, 88).data).toEqual(
		expected.getImageData(0, 0, 24, 88).data,
	);
});

test.for(['precomposed opacity group', 'translucent leaf'])(
	'keeps fractional scroll above a %s',
	async (kind, t) => {
		const leaf = kind === 'translucent leaf';
		const distance = leaf ? 0.5 : 0.25;
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (scroll: boolean) => {
			const result = await renderStillOnWeb({
				composition: {
					...backgroundColor,
					width: 32,
					height: 24,
					component: () => (
						<div
							ref={(node) => {
								if (!node || !scroll || Object.hasOwn(node, 'scrollLeft'))
									return;
								// Model the compositor's fractional displacement on a 1x display.
								Object.defineProperty(node, 'scrollLeft', {value: distance});
								for (const child of node.querySelectorAll('*')) {
									const bounds = child.getBoundingClientRect.bind(child);
									child.getBoundingClientRect = () => {
										const r = bounds();
										return new DOMRect(
											r.x - node.scrollLeft,
											r.y,
											r.width,
											r.height,
										);
									};
								}
							}}
							style={{overflow: 'hidden'}}
						>
							<div
								style={{
									opacity: 0.5,
									marginLeft: leaf ? 10.375 : 10,
									...(leaf ? {width: 12, height: 8, background: 'red'} : {}),
									translate: scroll ? 'none' : '-' + distance + 'px',
								}}
							>
								{leaf ? null : (
									<>
										<div style={{width: 12, height: 8, background: 'red'}} />
										<div style={{width: 16, height: 8, background: 'blue'}} />
									</>
								)}
							</div>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return (await result.canvas())
				.getContext('2d')!
				.getImageData(0, 0, 32, 24).data;
		};

		const expected = await render(false);
		expect(expected[9 * 4 + 3]).toBeGreaterThan(0);
		expect(await render(true)).toEqual(expected);
	},
);
