import {expect, test, vi} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	cropNativeFixture,
	expectNativePixels,
	expectNativePixelsWithRounding,
	makeNativeGrid,
} from './expect-native-pixels';
import {
	baselineForFrame,
	scaledBaseline as composition,
} from './fixtures/scaled-baseline';
import {scaledWrappedCaption} from './fixtures/scaled-wrapped-caption';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';

// Each frame already spans four font sizes and four fractional baselines.
// Pair each regression with a scale that exposes the rounding error.
test.for([
	// Plain, masked, filtered, faded, translated and scrolled captions share a viewport.
	{frames: [0, 1, 9, 14, 17, 20, 19], scale: 2},
	{frames: [4], scale: 1.25}, // Translated hard stop
	{frames: [8, 12], scale: 1.5}, // Fractional baseline and translated ancestor
	{frames: [16], scale: 2}, // Nested motion path
	{frames: [22], scale: 3}, // Percentage translation
])(
	'snaps text baselines at scale $scale, frames $frames',
	async ({frames, scale}, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const [frame] = frames;
		if (frames.length === 1) {
			await expectNativePixels({
				composition: baselineForFrame(frame),
				frame,
				scale,
			});
			return;
		}

		const grid = makeNativeGrid(
			{
				columns: frames.length % 2 === 0 ? 2 : 1,
				cases: frames.map((f) => ({
					composition: baselineForFrame(f),
					frame: f,
				})),
			},
			'white',
		);
		await expectNativePixelsWithRounding({
			composition: grid,
			frame: 0,
			scale,
			// Frames 14 and 17 fade the text inside a group.
			maxRgbDelta: frames.some((f) => f === 14 || f === 17) ? 1 : 0,
		});
	},
);

test('a fractionally scrolled caption aligns its gradient mask with its foreground', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const render = async (mask: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...composition,
					width: 160,
					height: 60,
					component: () => (
						<div
							ref={(node) => {
								// Model a half-pixel scroll on displays that round scrollTop.
								if (node)
									Object.defineProperty(node, 'scrollTop', {
										value: 0.5,
										configurable: true,
									});
							}}
							style={{
								position: 'absolute',
								top: 0.25,
								width: 140,
								height: 40,
								overflow: 'hidden',
								transform: 'translateY(0.25px)',
								font: 'bold 16px/25px Arial',
								backgroundImage: mask ? 'linear-gradient(red,red)' : 'none',
								backgroundClip: mask ? 'text' : 'border-box',
								color: mask ? 'transparent' : 'red',
							}}
						>
							<span style={{position: 'relative', top: -0.5}}>HELLO</span>
						</div>
					),
				},
				frame: 0,
				scale: 2,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const foreground = await render(false);
	const maskImage = await render(true);
	expect(
		(await compareNativePixels(foreground, maskImage)).mismatchedPixels,
	).toBe(0);
});

test.for(['fixed', 'sticky'] as const)(
	'a pinned %s caption keeps its baseline while unrelated content scrolls',
	async (position, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const render = async (scroll: number, moving: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						width: 180,
						height: 120,
						component: () => (
							<div
								ref={(node) => {
									if (node) node.scrollTop = scroll;
								}}
								style={{
									overflow: 'auto',
									width: 180,
									height: 120,
									contain:
										moving && position === 'fixed' ? 'layout' : undefined,
								}}
							>
								<div
									style={{
										position,
										marginTop: moving && position === 'sticky' ? 20 : 0,
										left: 10,
										top: 0,
										font: 'bold 16px/24px Arial',
									}}
								>
									HELLO
									<br />
									WORLD
								</div>
								<div style={{height: 300}} />
							</div>
						),
					},
					scale: 1.5,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const before = await render(0, false);
		const after = await render(1, false);
		expect((await compareNativePixels(before, after)).mismatchedPixels).toBe(0);

		// A sticky caption before its threshold, or a locally fixed caption
		// inside a layout container, must still move with the scroller.
		const local = await render(0, true);
		const moved = await render(1, true);
		expect(
			(await countNativePixels(local, moved)).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.for([
	'foreground',
	'scroll translate',
	'scroll cancel',
	'scroll individual',
	'mask',
	'opacity group',
	'filtered mask',
	'filtered opacity mask',
	'3D mask',
	'horizontal foreground',
	'horizontal mask',
	'horizontal translated mask',
	'horizontal inverse',
	'horizontal inverse individual',
	'horizontal inverse pivot',
	'horizontal translated child filter mask',
])('keeps the expected baseline for %s at scale one', async (mode, t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const xPositions: number[] = [];
	const positionsByLetter: Record<string, number[]> = {A: [], B: []};
	const {prototype} = OffscreenCanvasRenderingContext2D;
	const fill = prototype.fillText;
	const paint = vi
		.spyOn(prototype, 'fillText')
		.mockImplementation(
			function (this: OffscreenCanvasRenderingContext2D, text, x, y) {
				if (text === 'A')
					xPositions.push(this.getTransform().transformPoint({x, y}).x);
				if (text === 'A' || text === 'B')
					positionsByLetter[text].push(
						this.getTransform().transformPoint({x, y}).y,
					);
				fill.call(this, text, x, y);
			},
		);
	t.onTestFinished(() => {
		paint.mockRestore();
	});
	const filtered = mode.startsWith('filtered');
	const cancel = mode === 'scroll cancel';
	const horizontal = mode.startsWith('horizontal');
	const inverse = mode.startsWith('horizontal inverse');
	const individual = mode === 'horizontal inverse individual';
	const pivot = mode === 'horizontal inverse pivot';
	const childFilter = mode === 'horizontal translated child filter mask';
	const scrolling =
		mode.startsWith('scroll') ||
		mode === 'foreground' ||
		mode === 'mask' ||
		mode === 'opacity group';
	for (const offset of horizontal || scrolling ? [0, 0.5, 1] : [0.5]) {
		await renderStillOnWeb({
			composition: {
				...composition,
				width: 400,
				height: 300,
				component: () => (
					<div
						ref={(node) => {
							// Model a HiDPI scroll offset even when scrollTop rounds to integers.
							if (node && !filtered && mode !== '3D mask')
								Object.defineProperty(
									node,
									horizontal ? 'scrollLeft' : 'scrollTop',
									{
										value: offset,
										configurable: true,
									},
								);
						}}
						style={{
							position: 'absolute',
							inset: 0,
							overflow: 'hidden',
							font: '200px/300px Arial',
							transformOrigin: '0 0',
							transform: inverse
								? 'scale(2)'
								: mode === '3D mask'
									? 'translateZ(1px)'
									: 'none',
						}}
					>
						<div
							ref={(node) => {
								if (node && cancel)
									Object.defineProperty(node, 'scrollTop', {
										value: -offset,
										configurable: true,
									});
							}}
							style={{
								overflow: cancel ? 'auto' : undefined,
								transformOrigin: '0 0',
								transform:
									mode === 'scroll translate' || cancel
										? 'translateY(0.25px)'
										: inverse
											? individual || pivot
												? 'scale(0.5)'
												: 'scale(0.5) translateY(0.25px)'
											: mode.startsWith('horizontal translated')
												? 'translateX(0.25px)'
												: 'none',
								filter: filtered ? 'brightness(1)' : 'none',
								WebkitTextStroke:
									childFilter || filtered || mode === '3D mask'
										? '1px black'
										: undefined,
								backgroundImage: mode.includes('mask')
									? 'linear-gradient(red,red)'
									: 'none',
								backgroundClip: mode.includes('mask') ? 'text' : 'border-box',
								// Mirror the scroll displacement in the measured glyph bounds.
								position: 'relative',
								left: pivot ? -offset : 0,
								top: pivot
									? 0.25
									: scrolling && !cancel && mode !== 'mask'
										? -offset
										: 0,
								translate:
									mode === 'scroll individual' || individual
										? '0 0.25px'
										: undefined,
								opacity: mode === 'opacity group' ? 0.5 : 1,
								color: mode.includes('mask') ? 'transparent' : 'red',
							}}
						>
							<div
								// Keep the mask canvas stationary so both passes use the same origin.
								style={{
									position: 'relative',
									top: mode === 'mask' ? -offset : 0,
									filter: childFilter ? 'brightness(1)' : undefined,
									opacity:
										childFilter || mode === 'filtered opacity mask' ? 0.5 : 1,
								}}
							>
								<span>A</span>
								<span style={{position: 'relative', top: -0.5}}>B</span>
							</div>
						</div>
					</div>
				),
			},
			frame: 0,
			scale: 1,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
	}

	// Check both the mask and the transparent foreground pass.
	const {A: first, B: second} = positionsByLetter;
	const passes = mode.includes('mask') ? 2 : 1;
	if (scrolling) {
		for (const positions of [first, second]) {
			const [start] = positions;
			expect(start % 1).toBe(mode.startsWith('scroll') ? 0.25 : 0);
			expect(positions).toEqual(
				(cancel
					? [start, start, start]
					: [start, start - 0.5, start - 1]
				).flatMap((y) => (passes === 2 ? [y, y] : [y])),
			);
		}

		return;
	}

	if (horizontal) {
		expect(second).toHaveLength(3 * passes);
		// Stroke padding moves the foreground layer origin by whole pixels.
		// Compare the half-pixel offset between A and B in each local surface.
		if (childFilter) {
			expect(second).toEqual(first);
			expect(second).toEqual(Array.from({length: 6}, (_, i) => second[i % 2]));
		} else {
			expect(new Set(second).size).toBe(1);
			if (pivot) {
				expect(new Set(first).size).toBe(1);
				// The outer scale doubles the horizontal displacement.
				expect(xPositions.map((x) => x - xPositions[0])).toEqual([0, -1, -2]);
			}
		}

		return;
	}

	expect(first).toHaveLength(passes);
	expect(second).toEqual(first.map((y) => y - 0.5));
});

test.for([
	'scale',
	'nested scale',
	'masked scale',
	'translate Y',
	'3D translation',
	'3D individual',
	'sticky scale',
	'opacity',
])('preserves fractional text movement under %s', async (mode, t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const positions: number[] = [];
	const movesY = mode === 'opacity' || mode.startsWith('3D');
	const {prototype} = OffscreenCanvasRenderingContext2D;
	const fill = prototype.fillText;
	const paint = vi
		.spyOn(prototype, 'fillText')
		.mockImplementation(
			function (this: OffscreenCanvasRenderingContext2D, text, x, y) {
				if (text === 'A') {
					const point = this.getTransform().transformPoint({x, y});
					positions.push(mode.includes('scale') ? point.x : point.y);
				}

				fill.call(this, text, x, y);
			},
		);
	t.onTestFinished(() => {
		paint.mockRestore();
	});
	for (const offset of [0, 0.5, 1]) {
		await renderStillOnWeb({
			composition: {
				...composition,
				width: 400,
				height: 300,
				component: () => (
					<div
						ref={(node) => {
							if (node && mode === 'sticky scale')
								Object.defineProperty(node, 'scrollTop', {
									value: 1,
									configurable: true,
								});
							if (node && !movesY)
								Object.defineProperty(node, 'scrollLeft', {
									value: offset,
									configurable: true,
								});
						}}
						style={{position: 'absolute', inset: 0, overflow: 'hidden'}}
					>
						<div
							style={{
								position: 'absolute',
								inset: 0,
								backgroundClip: mode === 'masked scale' ? 'text' : 'border-box',
								backgroundImage:
									mode === 'masked scale' ? 'linear-gradient(red,red)' : 'none',
								transform: mode.startsWith('3D') ? 'translateZ(1px)' : 'none',
								opacity:
									mode === 'nested scale' || mode === 'sticky scale' ? 0.5 : 1,
							}}
						>
							<div
								style={
									mode === 'sticky scale'
										? {position: 'sticky', top: 0, height: 220}
										: undefined
								}
							>
								<div
									style={{
										position: 'absolute',
										translate:
											mode === '3D individual'
												? '0 ' + offset / 2 + 'px'
												: undefined,
										left: !movesY ? 100 - offset : 100,
										top: 0,
										width: 180,
										height: 200,
										font: '100px/200px Arial',
										transformOrigin: '0 0',
										transform: !movesY
											? mode === 'translate Y'
												? 'translateY(0.25px)'
												: 'scale(2)'
											: mode === '3D individual'
												? 'none'
												: `translateY(${offset / 2}px)`,
										opacity: mode === 'opacity' ? 0.5 : 1,
									}}
								>
									A
								</div>
							</div>
						</div>
					</div>
				),
			},
			frame: 0,
			scale: 1,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
	}

	const [start] = positions;
	if (mode === 'translate Y') {
		expect(positions).toEqual([start, start, start]);
		expect(start % 1).toBe(0.25);
		return;
	}

	expect(positions).toEqual(
		!movesY
			? [start, start - 0.5, start - 1].flatMap((x) =>
					mode === 'masked scale' ? [x, x] : [x],
				)
			: [start, start + 0.25, start + 0.5],
	);
});

test.for(['sticky', 'fixed', 'nested fixed'] as const)(
	'keeps %s glyphs aligned with their scroller mask',
	async (position, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const paint = vi.spyOn(
			OffscreenCanvasRenderingContext2D.prototype,
			'fillText',
		);
		t.onTestFinished(() => {
			paint.mockRestore();
		});
		for (const value of [0, 0.5]) {
			await renderStillOnWeb({
				composition: {
					...composition,
					width: 400,
					height: 300,
					component: () => (
						<div
							ref={(node) => {
								if (node)
									Object.defineProperty(node, 'scrollTop', {
										value,
										configurable: true,
									});
							}}
							style={{
								position: 'absolute',
								inset: 0,
								overflow: 'auto',
								backgroundImage:
									position === 'nested fixed'
										? undefined
										: 'linear-gradient(red,blue)',
								backgroundClip:
									position === 'nested fixed' ? undefined : 'text',
								font: '200px/300px Arial',
							}}
						>
							<div
								style={
									position === 'nested fixed'
										? {
												height: 300,
												backgroundImage: 'linear-gradient(red,blue)',
												backgroundClip: 'text',
											}
										: undefined
								}
							>
								<div
									style={{
										position: position === 'nested fixed' ? 'fixed' : position,
										top: 0,
									}}
								>
									<span style={{position: 'relative', top: -0.5}}>B</span>
								</div>
							</div>
							<div style={{height: 400}} />
						</div>
					),
				},
				frame: 0,
				scale: 1,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
		}

		const ys = paint.mock.calls
			.filter(([text]) => text === 'B')
			.map(([, , y]) => y);
		expect(ys).toHaveLength(4);
		expect(new Set(ys).size).toBe(1);
	},
);

test.for([
	'opacity',
	'mask',
	'scaled child',
	'scaled opacity child',
	'reduced opacity child',
	'fractional opacity child',
	'horizontal scroll',
	'moving horizontal scroll',
	'vertical scroll',
	'nested opacity',
] as const)(
	'keeps scaled baselines in place across a %s layer',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const childScale =
			mode === 'reduced opacity child'
				? 0.5
				: mode === 'fractional opacity child'
					? 1.5
					: mode === 'scaled opacity child'
						? 2
						: null;
		const render = async (top: number, offset: number | null) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						width: 800,
						height: 600,
						component: () => (
							<div
								ref={(node) => {
									if (node && offset !== null)
										Object.defineProperty(
											node,
											mode === 'vertical scroll' ? 'scrollTop' : 'scrollLeft',
											{
												value: offset,
												configurable: true,
											},
										);
								}}
								style={{
									position: 'absolute',
									overflow: mode.endsWith('scroll') ? 'hidden' : undefined,
									inset: 0,
									left:
										mode === 'moving horizontal scroll' && offset === null
											? -2 * top
											: 0,
									top:
										mode === 'vertical scroll' && offset === null
											? -2 * top
											: 0,
									font: '200px/300px Arial',
									transform: 'scale(2)',
									transformOrigin: '0 0',
								}}
							>
								<div
									style={{
										position: 'relative',
										left:
											mode === 'moving horizontal scroll'
												? 50 - (offset ?? 0)
												: 0,
										top:
											mode === 'moving horizontal scroll'
												? 0.25
												: mode === 'vertical scroll'
													? offset === null
														? 0
														: top - offset
													: top,
										opacity: mode === 'mask' ? 1 : 0.5,
										maskImage:
											mode === 'mask'
												? 'linear-gradient(black, black)'
												: undefined,
										transform: 'scale(0.5)',
										transformOrigin: '0 0',
									}}
								>
									<div
										style={{
											opacity: childScale === null ? 1 : 0.5,
											transformOrigin: '0 0',
											transform:
												childScale !== null
													? 'scale(' + childScale + ')'
													: mode === 'scaled child' ||
														  mode.endsWith('horizontal scroll') ||
														  mode === 'nested opacity'
														? 'scale(2)'
														: undefined,
										}}
									>
										{mode === 'nested opacity' ? (
											<div
												style={{
													transform: 'scale(0.5)',
													transformOrigin: '0 0',
													opacity: 0.5,
													position: 'relative',
													top,
												}}
											>
												A
											</div>
										) : (
											<>
												<span>A</span>
												<span style={{position: 'relative', top: -0.5}}>B</span>
											</>
										)}
									</div>
								</div>
							</div>
						),
					},
					frame: 0,
					scale: 1,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		if (mode === 'vertical scroll' || mode === 'moving horizontal scroll') {
			// Model scroll displacement on displays that round scroll offsets.
			for (const offset of [0, 0.5, 1]) {
				const expected = await render(offset, null);
				const actual = await render(0.25, offset);
				expect(
					(await compareNativePixels(expected, actual)).mismatchedPixels,
				).toBe(0);
			}

			return;
		}

		if (mode === 'horizontal scroll') {
			const stationary = await render(0.25, null);
			for (const offset of [0.5, 1]) {
				expect(
					(await compareNativePixels(stationary, await render(0.25, offset)))
						.mismatchedPixels,
				).toBe(0);
			}

			return;
		}

		const ref = await render(0, null);
		for (const top of mode === 'nested opacity'
			? [0.125]
			: [0.25, 0.375, -0.375]) {
			const actual = await render(top, null);
			expect((await compareNativePixels(ref, actual)).mismatchedPixels).toBe(0);
		}

		// Crossing the next layout pixel must still move the text.
		expect(
			(await countNativePixels(ref, await render(0.5, null))).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test('retains the individual translation when the transform cancels it above opacity', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (shift: number) =>
		(
			await renderStillOnWeb({
				composition: {
					...composition,
					width: 400,
					height: 350,
					component: () => (
						<div
							style={{
								position: 'absolute',
								inset: 0,
								font: '200px/300px Arial',
								translate: '0 ' + shift + 'px',
								transform: 'translateY(' + -shift + 'px)',
							}}
						>
							<div style={{opacity: 0.5}}>A</div>
						</div>
					),
				},
				frame: 0,
				scale: 1,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const ref = await render(0);
	for (const shift of [0.25, -0.25, 0.5])
		expect(
			(await compareNativePixels(ref, await render(shift))).mismatchedPixels,
		).toBe(0);
});

test.for([
	'SVG clip',
	'inner scroll',
	'SVG clip with scroll',
	'opacity with scroll',
	'isolated blend child',
	'nested opacity with scroll',
	'fixed in opacity with scroll',
	'text mask with scroll',
	'blend mode',
] as const)('keeps scaled text on its local baseline (%s)', async (mode, t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// Straight strokes isolate baseline shifts from small differences in
	// how Chromium antialiases diagonal glyph edges.
	const fixed = mode === 'fixed in opacity with scroll';
	const mask = mode === 'text mask with scroll';
	const nested = fixed || mode === 'nested opacity with scroll';
	const opacity = mode.includes('opacity') ? 0.5 : 1;
	const clip = mode.startsWith('SVG');
	const scrolling = mode.endsWith('scroll');
	const setScroll = (value: number) => (node: HTMLDivElement | null) => {
		if (node)
			Object.defineProperty(node, 'scrollTop', {value, configurable: true});
	};

	const render = async (top: number | null, scroll: number) =>
		(
			await renderStillOnWeb({
				composition: {
					...composition,
					width: 400,
					height: 350,
					component: () =>
						top === null ? (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									font: '200px/300px Arial',
									transform: 'translateY(' + (fixed ? 0 : -scroll) + 'px)',
									opacity,
								}}
							>
								{nested ? <div style={{opacity: 0.5}}>H</div> : 'H'}
							</div>
						) : (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									font: '200px/300px Arial',
									transform: 'scale(2)',
									transformOrigin: '0 0',
								}}
							>
								{clip ? (
									<svg width={0} height={0} style={{position: 'absolute'}}>
										<defs>
											<clipPath id="caption-clip">
												<rect width={400} height={350} />
											</clipPath>
										</defs>
									</svg>
								) : null}
								<div
									ref={scrolling && !fixed ? setScroll(scroll) : undefined}
									style={{
										position: 'relative',
										top,
										transform: 'scale(0.5)',
										mixBlendMode:
											mode === 'blend mode' ? 'multiply' : undefined,
										transformOrigin: '0 0',
										clipPath: clip ? 'url(#caption-clip)' : undefined,
										overflow: scrolling && !fixed ? 'hidden' : undefined,
										backgroundImage: mask
											? 'linear-gradient(black,black)'
											: undefined,
										backgroundClip: mask ? 'text' : undefined,
										color: mask ? 'transparent' : undefined,
										opacity,
									}}
								>
									{/* Model the range displacement on displays that round scrollTop. */}
									{mode === 'isolated blend child' ? (
										<div
											style={{
												position: 'absolute',
												width: 1,
												height: 1,
												mixBlendMode: 'multiply',
											}}
										/>
									) : null}
									{fixed ? (
										<div ref={setScroll(scroll)} style={{overflow: 'hidden'}}>
											<div
												style={{
													opacity: 0.5,
													position: 'relative',
													top: -scroll,
													height: 300,
												}}
											>
												<div style={{position: 'fixed', top: 0}}>H</div>
											</div>
										</div>
									) : (
										<div
											style={{
												position: 'relative',
												top: -scroll,
												opacity: nested ? 0.5 : 1,
											}}
										>
											H
										</div>
									)}
								</div>
							</div>
						),
				},
				frame: 0,
				scale: 1,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	for (const scroll of scrolling ? [0, 0.5, 1] : [0]) {
		const ref = await render(null, scroll);
		expect(
			(await compareNativePixels(ref, await render(0.25, scroll)))
				.mismatchedPixels,
		).toBe(0);
	}
});

test.for(['vertical', 'animated', 'fractional'] as const)(
	'preserves the %s scale pivot across opacity',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const baselines: number[] = [];
		const proto = OffscreenCanvasRenderingContext2D.prototype;
		const paint = proto.fillText;
		const spy = vi.spyOn(proto, 'fillText').mockImplementation(function (
			this: OffscreenCanvasRenderingContext2D,
			...args: Parameters<typeof paint>
		) {
			const [text, , y] = args;
			if (text === 'A') {
				const m = this.getTransform();
				baselines.push(m.d * y + m.f);
			}

			paint.apply(this, args);
		});
		t.onTestFinished(() => {
			spy.mockRestore();
		});
		const vertical = mode === 'vertical';
		const render = async (top: number, dy: number) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						width: 640,
						height: 540,
						component: () => (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									font: '200px/300px Arial',
									transform: vertical ? undefined : 'scale(2)',
									transformOrigin: '0 0',
								}}
							>
								<div
									style={{
										position: 'relative',
										top,
										transform: vertical ? 'scaleY(0.5)' : 'scale(0.5)',
										transformOrigin: '0 0',
										opacity: 0.5,
									}}
								>
									<div
										style={{
											opacity: vertical ? 1 : 0.5,
											transform: vertical
												? undefined
												: 'scale(' +
													(mode === 'fractional' ? 1.5 : 2) +
													') translateY(' +
													dy +
													'px)',
											transformOrigin: '0 0',
										}}
									>
										A
									</div>
								</div>
							</div>
						),
					},
					frame: 0,
					scale: 1,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		for (const dy of vertical ? [0] : [0, 0.125, 0.25]) {
			const ref = await render(0, dy);
			expect(
				(await compareNativePixels(ref, await render(0.25, dy)))
					.mismatchedPixels,
			).toBe(0);
		}

		// Matching two stationary frames would also pass the pixel comparison.
		if (!vertical) {
			const step = (mode === 'fractional' ? 1.5 : 2) * 0.125;
			const [first] = baselines;
			expect(baselines).toEqual([
				first,
				first,
				first + step,
				first + step,
				first + 2 * step,
				first + 2 * step,
			]);
		}
	},
);

test.for(['cancel', 'rotated mask', 90, 45, -90, 30, 60, 120] as const)(
	'preserves the nested %s pivot',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (top: number, cancel: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						width: 640,
						height: 540,
						component: () => (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									font: '200px/300px Arial',
									transform: 'scale(2)',
									transformOrigin: '0 0',
								}}
							>
								<div
									style={{
										position: 'relative',
										top,
										opacity: 0.5,
										transform: 'scale(0.5)',
										transformOrigin: '0 0',
									}}
								>
									<div
										style={{
											opacity: 0.5,
											transformOrigin: '0 0',
											scale: cancel ? '2' : undefined,
											transform:
												mode !== 'cancel'
													? 'translate(400px, 180px) rotate(' +
														(mode === 'rotated mask' ? 90 : mode) +
														'deg)'
													: cancel
														? 'scale(0.5)'
														: undefined,
										}}
									>
										{mode === 'rotated mask' ? (
											<div
												style={{
													width: 160,
													font: '96px/120px Arial',
													transform: 'scale(2)',
													transformOrigin: '0 0',
													backgroundImage: 'linear-gradient(red,blue)',
													backgroundClip: 'text',
													color: 'transparent',
													WebkitTextStroke: '2px green',
												}}
											>
												H
											</div>
										) : (
											'H'
										)}
									</div>
								</div>
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		const ref = await render(mode === 'cancel' ? 0.25 : 0, false);
		expect(
			(await compareNativePixels(ref, await render(0.25, mode === 'cancel')))
				.mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(ref, await render(1, mode === 'cancel')))
				.mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.for([
	'inverse',
	'mask',
	'inverse mask',
	'vertical cancellation',
	'reflected',
	'reflected mask',
] as const)(
	'retains the %s caption across a fractional layout shift',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const vertical = mode === 'vertical cancellation';
		const reflected = mode === 'reflected' || mode === 'reflected mask';
		const inverse = mode !== 'mask' && !vertical && !reflected;
		const masked = mode !== 'inverse' && !vertical && mode !== 'reflected';
		// The quarter-pixel shift becomes 32px in the outer layer, larger than the caption.
		const scene = (top: number) => ({
			...composition,
			id: top < 0 ? 'baseline-above' : 'baseline-below',
			width: 360,
			height: inverse ? 28 : 220,
			component: () => (
				<div
					style={{
						position: 'absolute',
						inset: 0,

						font: inverse ? '16px/26px Arial' : '200px/300px Arial',
						transform: vertical
							? 'scale(2)'
							: inverse
								? 'scale(128)'
								: undefined,
						transformOrigin: '0 0',
					}}
				>
					<div
						style={{
							position: 'relative',
							top,
							opacity: masked ? 1 : 0.5,
							transform: reflected
								? 'translateX(360px) scale(-1, 0.5)'
								: vertical
									? 'scale(0.25,0.5)'
									: inverse
										? 'scale(0.0078125)'
										: 'scaleY(0.5)',
							transformOrigin: '0 0',
							backgroundImage: !masked
								? undefined
								: 'linear-gradient(90deg,red,blue)',
							backgroundClip: !masked ? undefined : 'text',
							color: !masked ? 'black' : 'transparent',
							WebkitTextStroke: inverse ? undefined : '2px green',
						}}
					>
						A
					</div>
				</div>
			),
		});
		const render = async (top: number) =>
			(
				await renderStillOnWeb({
					composition: scene(top),
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		if (inverse && !masked) {
			// Compare both sides of the layout origin on a single transparent sheet.
			const grid = makeNativeGrid(
				{
					columns: 2,
					cases: [0.25, -0.25].map((top) => ({
						composition: scene(top),
						frame: 0,
					})),
				},
				'transparent',
			);
			const native = await captureNativeReference(grid, 0, {
				omitBackground: true,
			});
			const sheet = await renderStillOnWeb({
				composition: grid,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			expect(
				(await compareNativePixels(native, await sheet.blob({format: 'png'})))
					.mismatchedPixels,
			).toBe(0);
		}

		const ref = await render(0);
		for (const top of [0.25, -0.25]) {
			const actual = await render(top);
			expect((await compareNativePixels(ref, actual)).mismatchedPixels).toBe(0);
		}

		expect(
			(await compareNativePixels(ref, await render(1))).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.for([90, 45, 30, 'clip', 'mask', 'diagonal mask'] as const)(
	'keeps a rotated %s caption on its local baseline',
	async (mode, t) => {
		const angle =
			typeof mode === 'number' ? mode : mode === 'diagonal mask' ? 45 : 90;
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (
			top: number,
			left: number | null,
			translate: string | null,
		) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						width: 520,
						height: 400,
						component: () => (
							<>
								{mode === 'clip' ? (
									<svg width={0} height={0} style={{position: 'absolute'}}>
										<defs>
											<clipPath id="caption-window">
												<rect width={520} height={400} />
											</clipPath>
										</defs>
									</svg>
								) : null}
								<div
									style={{
										position: 'relative',
										top,
										left: left ?? undefined,
										translate: translate ?? undefined,
										opacity: typeof mode === 'number' ? 0.5 : 1,
										...(mode === 'mask' || mode === 'diagonal mask'
											? {
													backgroundImage: 'linear-gradient(90deg,red,blue)',
													backgroundClip: 'text',
													color: 'transparent',
													WebkitTextStroke: '2px green',
												}
											: {}),
										clipPath:
											mode === 'clip' ? 'url(#caption-window)' : undefined,
										font: '200px/300px Arial',
										transform: 'translateX(400px) rotate(' + angle + 'deg)',
										transformOrigin: '0 0',
									}}
								>
									H
								</div>
							</>
						),
					},
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		const a = await render(0, null, null);
		for (const [y, x] of [
			[-0.25, 0],
			[0.25, 0],
			[0, 0.375],
			[-0.25, -0.25],
			...(mode === 'diagonal mask'
				? [
						[0.4375, 0.3125],
						[-0.375, 0.375],
						[0.125, 0.25],
						[0.1875, -0.4375],
						[-0.46875, -0.125],
					]
				: []),
		])
			expect(
				(await compareNativePixels(a, await render(y, x, null)))
					.mismatchedPixels,
			).toBe(0);
		expect(
			(await compareNativePixels(a, await render(1, null, null)))
				.mismatchedPixels,
		).toBeGreaterThan(0);
		expect(
			(await compareNativePixels(a, await render(0, 0, '0 0.375px')))
				.mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test('carries the rotated pivot past a scroller and nested opacity', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (scroll: number, measured: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...composition,
					width: 520,
					height: 400,
					component: () => (
						<div
							style={{
								position: 'relative',
								top: 0.25,
								opacity: 0.5,
								font: '200px/300px Arial',
								transform: 'translateX(400px) rotate(90deg)',
								transformOrigin: '0 0',
							}}
						>
							<div
								ref={(node) => {
									if (node && measured)
										Object.defineProperty(node, 'scrollTop', {
											value: scroll,
											configurable: true,
										});
								}}
								style={{overflow: 'hidden', height: 300}}
							>
								<div
									style={{
										opacity: 0.5,
										position: 'relative',
										top: measured ? -scroll : 0,
										transform: measured
											? undefined
											: 'translateY(' + -scroll + 'px)',
									}}
								>
									A
								</div>
							</div>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	for (const y of [0, 0.5, 1])
		expect(
			(await compareNativePixels(await render(y, true), await render(y, false)))
				.mismatchedPixels,
		).toBe(0);
});

test.for([
	{frame: 1, scale: 1}, // Enlarged opacity layer
	{frame: 4, scale: 2}, // Fractional layout position with only the export scaled
])(
	'aligns wrapped text at frame $frame and scale $scale',
	async ({frame, scale}, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		// Retain the full flex container and its fractional origin. Only the black margins are trimmed.
		await expectNativePixels({
			composition: cropNativeFixture(scaledWrappedCaption, {
				left: 64,
				top: 48,
				width: 320,
				height: 120,
			}),
			frame,
			scale,
		});
	},
);
