import {Img} from 'remotion';
import {expect, test, vi} from 'vitest';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {gradientOrigin} from './fixtures/gradient-origin';
import {captureNativeReference, compareNativePixels} from './native-reference';

const frames = Array.from(
	{length: gradientOrigin.durationInFrames},
	(_, frame) => frame,
);

// WebKit on macOS 26 dithers repeated gradients differently between
// CSS and Canvas. Keep the mixed clip screenshots there and also check
// native pixels for the fractional tile fixture on macOS 27.
const compareGradient = (project: string | undefined, frame: number) =>
	project === 'chromium' ||
	(project === 'webkit' &&
		(frame === 33 || frame === 34) &&
		process.env.REMOTION_TEST_DARWIN_MAJOR === '27');

test.for(frames)(
	'positions linear gradient tiles independently of the painting clip at frame %i',
	async (frame, t) => {
		if (!compareGradient(t.task.file.projectName, frame)) {
			t.skip();
			return;
		}

		const [result] = await renderFramesOnWeb({
			composition: gradientOrigin,
			frames: [frame],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const reference = await captureNativeReference(gradientOrigin, frame, {
			omitBackground: false,
		});
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for(frames.slice(15))(
	'preserves fractional gradient edges and transformed child paint at 2× at frame %i',
	async (frame, t) => {
		if (!compareGradient(t.task.file.projectName, frame)) {
			t.skip();
			return;
		}

		const {width, height, component: Content} = gradientOrigin;
		const [result] = await renderFramesOnWeb({
			composition: gradientOrigin,
			frames: [frame],
			scale: 2,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const reference = await captureNativeReference(
			{
				...gradientOrigin,
				width: width * 2,
				height: height * 2,
				component: () => (
					<div
						style={{
							position: 'absolute',
							width,
							height,
							transform: 'scale(2)',
							transformOrigin: 'top left',
						}}
					>
						<Content />
					</div>
				),
			},
			frame,
			{omitBackground: false},
		);
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('hidden subtrees do not expand the filter surface for stacked gradients', (t) => {
	const group = document.createElement('div');
	group.style.cssText =
		'position:fixed;left:1800px;top:900px;width:100px;height:100px;background-image:linear-gradient(red,blue),linear-gradient(white,black);filter:brightness(1)';
	const hidden = document.createElement('div');
	hidden.style.display = 'none';
	hidden.appendChild(document.createElement('span'));
	group.appendChild(hidden);
	document.body.appendChild(group);
	t.onTestFinished(() => group.remove());
	const bounds = () =>
		getBiggestBoundingClientRect(group, 'subtree', true, 'stacked-gradient');
	expect(bounds().width).toBe(100);
	expect(bounds().height).toBe(100);

	// Skipping the hidden subtree must still visit its painted sibling.
	const visible = document.createElement('div');
	visible.style.cssText =
		'position:absolute;left:90px;width:40px;height:10px;background:red';
	const contents = document.createElement('div');
	contents.style.cssText =
		'display:contents;overflow:hidden;outline:80px solid red;box-shadow:0 0 60px blue';
	group.appendChild(contents);
	expect(bounds().width).toBe(100);
	expect(bounds().height).toBe(100);
	contents.appendChild(visible);
	expect(bounds().width).toBe(130);

	// Text nodes have no element for the tree walker to visit.
	group.style.font = '20px monospace';
	contents.append('MMMMMMMMMMMMMMMMMMMM');
	expect(bounds().width).toBeGreaterThan(200);
	expect(bounds().width).toBeLessThan(500);
});

test.for([
	'absolute',
	'viewport',
	'viewport-half',
	'contained',
	'sticky',
] as const)(
	'fractional scrolling respects the gradient containing block %s',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const scene = (modelScroll: boolean) => ({
			...gradientOrigin,
			width: 120,
			height: 80,
			component: () => (
				<div
					ref={(node) => {
						if (!node || !modelScroll || Object.hasOwn(node, 'scrollLeft'))
							return;

						// Model fractional compositor offsets on a 1x display.
						Object.defineProperties(node, {
							scrollLeft: {value: 0.5},
							scrollTop: {value: mode === 'sticky' ? 10.5 : 0.25},
						});
						if (mode === 'viewport' || mode === 'viewport-half') return;

						const child = node.firstElementChild!;
						const bounds = child.getBoundingClientRect.bind(child);
						child.getBoundingClientRect = () => {
							const r = bounds();
							return new DOMRect(
								r.left - node.scrollLeft,
								mode === 'sticky' ? r.top : r.top - node.scrollTop,
								r.width,
								r.height,
							);
						};
					}}
					style={{
						position: 'absolute',
						inset: 0,
						background: 'white',
						overflow: 'hidden',
						contain: mode === 'contained' ? 'layout' : undefined,
					}}
				>
					<div
						style={{
							position:
								mode === 'sticky'
									? 'sticky'
									: mode === 'absolute'
										? 'absolute'
										: 'fixed',
							left: mode === 'sticky' ? 'auto' : 10.375,
							top: mode === 'sticky' ? 20 : 12.125,
							width: 60.375,
							height: mode === 'sticky' ? 40 : 40.25,
							translate:
								mode === 'viewport'
									? '0.25px 0.25px'
									: modelScroll || mode === 'viewport-half'
										? '0.25px 0.5px'
										: mode === 'sticky'
											? '-0.25px 0.5px'
											: '-0.25px 0.25px',
							backgroundImage: 'linear-gradient(90deg,red 50%,blue 50%)',
						}}
					/>
				</div>
			),
		});
		const render = async (modelScroll: boolean) => {
			const [rendered] = await renderFramesOnWeb({
				composition: scene(modelScroll),
				frames: [0],
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return rendered.blob({format: 'png'});
		};

		// At a half-pixel edge Chromium can round alpha differently across GPUs.
		// Check that scrolling leaves every fixed pixel unchanged there, and
		// compare the quarter-pixel case directly to the browser.
		const reference =
			mode === 'viewport-half'
				? await render(false)
				: await captureNativeReference(scene(false), 0, {
						omitBackground: false,
					});
		const actual = await render(true);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('filtered gradient layers retain offscreen shadow sources without capturing distant children', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const scene = (filter: string, distant: boolean) => ({
		...gradientOrigin,
		width: 160,
		height: 100,
		component: () => (
			<div style={{position: 'absolute', inset: 0, backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 50,
						top: 20,
						width: 80,
						height: 60,
						backgroundImage:
							'linear-gradient(transparent,transparent),linear-gradient(red,red)',
						filter,
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: -65,
							top: 0,
							width: 10,
							height: 20,
							background: 'green',
						}}
					/>
					{distant ? (
						<div
							style={{
								position: 'absolute',
								left: 100000,
								top: 0,
								width: 100,
								height: 10,
								background: 'blue',
							}}
						/>
					) : null}
				</div>
			</div>
		),
	});
	vi.stubGlobal(
		'OffscreenCanvas',
		class extends OffscreenCanvas {
			constructor(width: number, height: number) {
				if (width > 1024 || height > 1024)
					throw new Error('Excessive filter surface ' + width + 'x' + height);
				super(width, height);
			}
		},
	);
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	for (const filter of [
		'brightness(1)',
		'drop-shadow(24px 0 0 blue)',
		'blur(3px)',
	]) {
		const reference = await captureNativeReference(scene(filter, false), 0, {
			omitBackground: false,
		});
		const [rendered] = await renderFramesOnWeb({
			composition: scene(filter, true),
			frames: [0],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = await rendered.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			filter,
		).toBe(0);
	}
});

test.for(['fractional origin', 'scaleX', 'scaleY'] as const)(
	'filtered stacked gradients preserve layout and resolution with %s',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const gradient =
			mode === 'scaleY'
				? 'linear-gradient(180deg,red 50%,blue 50%)'
				: 'linear-gradient(90deg,red 50%,blue 50%)';
		// Compare the fractional position to its snapped layout position under
		// the same filter. For stretched boxes the control paints directly.
		const render = async (underTest: boolean) => {
			const [result] = await renderFramesOnWeb({
				composition: {
					...gradientOrigin,
					width: 320,
					height: 320,
					component: () => (
						<div style={{position: 'absolute', inset: 0, background: 'white'}}>
							<div
								style={{
									position: 'absolute',
									left:
										mode === 'fractional origin'
											? underTest
												? 12.625
												: 13
											: 0,
									top: 0,
									width: mode === 'fractional origin' ? 20 : 100,
									height: 100,
									backgroundImage: gradient + ', ' + gradient,
									transformOrigin: 'top left',
									transform:
										mode === 'fractional origin' ? 'none' : mode + '(3)',
									filter:
										underTest || mode === 'fractional origin'
											? 'brightness(1)'
											: 'none',
								}}
							/>
						</div>
					),
				},
				scale: mode === 'fractional origin' ? 1.5 : 1,
				frames: [0],
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return result.blob({format: 'png'});
		};

		const reference = await render(false);
		const actual = await render(true);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for(['canvas', 'img'])(
	'filters the gradient and opaque %s together',
	async (kind) => {
		const source = document.createElement('canvas');
		source.width = 48;
		source.height = 48;
		const ctx = source.getContext('2d')!;
		ctx.fillStyle = 'blue';
		ctx.fillRect(0, 0, 48, 48);
		const src = source.toDataURL();
		const style = {
			display: 'block',
			backgroundImage: 'conic-gradient(red, yellow)',
			filter: 'opacity(0.4)',
		};
		const composition = {
			...gradientOrigin,
			width: 48,
			height: 48,
			component: () => (
				<div style={{background: 'black'}}>
					{kind === 'canvas' ? (
						<canvas
							ref={(el) => {
								el?.getContext('2d')?.drawImage(source, 0, 0);
							}}
							style={style}
							width={48}
							height={48}
						/>
					) : (
						<Img style={style} src={src} />
					)}
				</div>
			),
		};

		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const [result] = await renderFramesOnWeb({
			composition,
			frames: [0],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('composites filtered bitmaps against the backdrop in accelerated Chromium', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges()) {
		t.skip();
		return;
	}

	const source = document.createElement('canvas');
	source.width = 32;
	source.height = 32;
	const c = source.getContext('2d')!;
	c.fillStyle = 'blue';
	c.fillRect(0, 0, 32, 32);
	c.fillStyle = '#8cc154';
	c.fillRect(16, 0, 16, 32);
	const src = source.toDataURL();
	const opacities = [
		0.05, 0.1, 0.125, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.875, 0.9,
		0.95, 1,
	];
	const composition = {
		...gradientOrigin,
		width: 32 * opacities.length,
		height: 192,
		component: () => (
			<div>
				{['black', 'white', '#795eac'].flatMap((background) =>
					[false, true].map((image) => (
						<div
							key={`${background}-${image}`}
							style={{display: 'flex', background}}
						>
							{opacities.map((alpha) => {
								const style = {
									backgroundImage: 'conic-gradient(red, yellow)',
									filter: `opacity(${alpha})`,
								};
								return image ? (
									<Img key={alpha} style={style} src={src} />
								) : (
									<canvas
										key={alpha}
										ref={(el) => {
											el?.getContext('2d')?.drawImage(source, 0, 0);
										}}
										width={32}
										height={32}
										style={style}
									/>
								);
							})}
						</div>
					)),
				)}
			</div>
		),
	};
	const ref = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const [result] = await renderFramesOnWeb({
		composition,
		frames: [0],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const actual = await result.blob({format: 'png'});
	expect((await compareNativePixels(ref, actual)).mismatchedPixels).toBe(0);
});

test.for(['scale(4)', 'scale(4,2)', 'scale(1.5)'])(
	'magnified radial gradient %s',
	async (transform) => {
		const composition = {
			...gradientOrigin,
			width: 400,
			height: 400,
			component: () => (
				<div style={{width: 400, height: 400, background: 'white'}}>
					<div
						style={{
							width: 400,
							height: 400,
							filter: 'opacity(0.5)',
							background: 'conic-gradient(red, red)',
						}}
					>
						<div
							style={{
								width: 100,
								height: 100,
								boxSizing: 'border-box',
								border: '4px solid transparent',
								transform,
								transformOrigin: 'top left',
								backgroundImage: 'radial-gradient(circle,blue 50%,lime 50%)',
							}}
						/>
					</div>
				</div>
			),
		};
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const [result] = await renderFramesOnWeb({
			composition,
			frames: [0],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);
