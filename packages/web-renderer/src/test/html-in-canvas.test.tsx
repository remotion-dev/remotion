import {Player, type PlayerRef} from '@remotion/player';
import {createRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {HtmlInCanvas, Internals, useCurrentFrame} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {createScaffold} from '../create-scaffold';
import {getCapturePlan} from '../drawing/capture-plan';
import {prepareFittedCanvases} from '../drawing/prepare-fitted-canvases';
import {
	drawWithHtmlInCanvas,
	setupHtmlInCanvas,
	supportsNativeHtmlInCanvas,
	teardownHtmlInCanvas,
} from '../html-in-canvas';
import {makeInternalState} from '../internal-state';
import {renderMediaOnWeb} from '../render-media-on-web';
import {renderStillOnWeb, renderFramesOnWeb} from '../render-still-on-web';
import {createLayer, type HtmlInCanvasLayerOutcome} from '../take-screenshot';
import {
	expectExactPixels,
	makeNativeGrid,
	type NativeGrid,
} from './expect-native-pixels';
import {backgroundColor} from './fixtures/background-color';
import '../symbol-dispose';
import {
	canvasBackdrop,
	nativeBackdropCases,
} from './fixtures/html-in-canvas-backdrop';
import {htmlInCanvasBlur} from './fixtures/html-in-canvas-blur';
import {
	htmlInCanvasBackends,
	htmlInCanvasFrameMatrix,
	htmlInCanvasNestedFrames,
} from './fixtures/html-in-canvas-frames';
import {
	htmlInCanvasFlowInteraction,
	htmlInCanvasInteraction,
} from './fixtures/html-in-canvas-interaction';
import {
	htmlInCanvasResize,
	htmlInCanvasResizeFrames,
} from './fixtures/html-in-canvas-resize';
import {
	offsetCanvas,
	portraitCanvasFit,
	reducedVideoCanvas,
} from './fixtures/object-position';
import {
	sceneAColor,
	sceneBColor,
	transitionHtmlInCanvasFrames,
} from './fixtures/transition-html-in-canvas-frames';
import {captureNativeReference, compareNativePixels} from './native-reference';

const spyOnNativeDraw = () =>
	vi.spyOn(
		CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
			drawElementImage: (element: HTMLElement) => void;
		},
		'drawElementImage',
	);

const readPixels = (
	source: CanvasImageSource,
	width: number,
	height: number,
) => {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'red';
	ctx.fillRect(0, 0, width, height);
	ctx.drawImage(source, 0, 0);
	return ctx.getImageData(0, 0, width, height).data;
};

const countDifferentPixels = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
	expect(a.length).toBe(b.length);
	let different = 0;
	for (let i = 0; i < a.length; i += 4) {
		if (
			a[i] !== b[i] ||
			a[i + 1] !== b[i + 1] ||
			a[i + 2] !== b[i + 2] ||
			a[i + 3] !== b[i + 3]
		) {
			different++;
		}
	}

	return different;
};

const previewStyles = {
	flow: null,
	ref: null,
	flex: null,
	'percent indefinite': {width: '100%', height: '100%'},
	'percent definite': {width: '100%', height: '100%'},
	'percent calculated': {width: 240, height: 'calc(50% + 10px)'},
	'grid height': {width: 160, height: 'auto'},
	'grid width': {width: 'auto', height: 96},
	'grid both': {width: 'auto', height: 'auto'},
	'grid stretch': {width: 160, height: 'auto', alignSelf: 'stretch'},
	'grid stretch width': {width: 'auto', height: 96, justifySelf: 'stretch'},
	'flex column both': {width: 'auto', height: 'auto'},
	'flex both': {width: 'auto', height: 'auto'},
	'flex stretch': {width: 160, height: 'auto', alignSelf: 'stretch'},
	'flex shrink': {width: 160, height: 48},
	'flex minimum': {width: 160, height: 48},
	'flex column shrink': {width: 80, height: 96},
	'flex row': {width: 160, height: 'auto'},
	'flex column': {width: 'auto', height: 96},
	'inline border': {
		width: 160,
		height: 96,
		border: '12px solid black',
		padding: 0,
		top: 0,
	},
	'inline padding': {
		width: 160,
		height: 96,
		border: '12px solid black',
		padding: 8,
		top: 0,
	},
	transform: {transform: 'translate(24px, 8px) scale(0.8) rotate(10deg)'},
	rounded: {borderRadius: 24},
	bordered: {border: '12px solid black', borderRadius: 24},
	hidden: {visibility: 'hidden'},
	'inherited hidden': null,
	'block auto width': {display: 'block', width: 'auto'},
	'block fixed height': {display: 'block', width: 'auto', height: 144},
	'block constrained': {
		display: 'block',
		width: 'auto',
		height: 144,
		maxWidth: 120,
	},
	'block padded': {
		display: 'block',
		width: 'auto',
		height: 144,
		boxSizing: 'border-box',
		border: '12px solid black',
		padding: 4,
	},
	'block auto': {display: 'block', width: 'auto', height: 'auto'},
	'block auto narrowed': {
		display: 'block',
		width: 'auto',
		height: 'auto',
		maxWidth: 120,
	},
	'both auto max height': {width: 'auto', height: 'auto', maxHeight: 60},
	'both auto min height': {width: 'auto', height: 'auto', minHeight: 120},
	'both auto min width': {width: 'auto', height: 'auto', minWidth: 200},
	'both auto padded': {
		width: 'auto',
		height: 'auto',
		maxHeight: 92,
		boxSizing: 'border-box',
		border: '12px solid black',
		padding: 4,
	},
	'absolute auto height': {
		position: 'absolute',
		top: 0,
		bottom: 0,
		width: 160,
		height: 'auto',
	},
	'absolute auto width': {
		position: 'absolute',
		left: 0,
		right: 0,
		width: 'auto',
		height: 96,
	},
	'absolute both auto': {
		position: 'absolute',
		inset: 0,
		width: 'auto',
		height: 'auto',
	},
	'ratio fallback': {width: 320, height: 'auto', aspectRatio: 'auto 1 / 1'},
	'ratio trailing auto': {
		width: 'auto',
		height: 144,
		aspectRatio: '1 / 1 auto',
	},
	'ratio fallback both': {
		width: 'auto',
		height: 'auto',
		aspectRatio: 'auto 1 / 1',
		maxHeight: 60,
	},
	'ratio explicit': {width: 320, height: 'auto', aspectRatio: '1 / 1'},
	'auto height': {width: 320, height: 'auto'},
	'auto width': {width: 'auto', height: 144},
	'max height': {width: 320, height: 'auto', maxHeight: 100},
	'min height': {width: 320, height: 'auto', minHeight: 220},
	'max width': {width: 'auto', height: 144, maxWidth: 120},
	'min width': {width: 'auto', height: 144, minWidth: 280},
	'constrained border-box': {
		width: 320,
		height: 'auto',
		maxHeight: 100,
		boxSizing: 'border-box',
		border: '12px solid black',
		padding: 4,
	},
	'border-box height': {
		width: 320,
		height: 'auto',
		boxSizing: 'border-box',
		border: '12px solid black',
		padding: 4,
	},
	'border-box width': {
		width: 'auto',
		height: 144,
		boxSizing: 'border-box',
		border: '12px solid black',
		padding: 4,
	},
} as const;
test('paints an earlier positioned overlay above a static custom preview', async (t) => {
	if (!supportsNativeHtmlInCanvas()) return t.skip();
	const click = vi.fn();
	const buttonClick = vi.fn();
	const scene = (custom: boolean) => ({
		id: 'CanvasOverlay',
		width: 120,
		height: 90,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div style={{position: 'relative', background: 'white'}}>
				<button
					type="button"
					aria-label="Overlay"
					onClick={click}
					style={{
						position: 'absolute',
						left: 24,
						top: 12,
						width: 52,
						height: 32,
						background: 'red',
						border: 0,
						padding: 0,
					}}
				/>
				{custom ? (
					<HtmlInCanvas
						width={100}
						height={64}
						style={{position: 'static', background: 'blue'}}
						onPaint={({canvas, elementImage}) => {
							const ctx = canvas.getContext('2d')!;
							ctx.drawElementImage(elementImage, 0, 0);
							ctx.fillStyle = 'blue';
							ctx.fillRect(0, 0, canvas.width, canvas.height);
						}}
					>
						<button
							type="button"
							aria-label="Behind overlay"
							onClick={buttonClick}
							style={{
								position: 'absolute',
								left: 0,
								top: 0,
								width: 100,
								height: 64,
							}}
						>
							Button
						</button>
					</HtmlInCanvas>
				) : (
					<canvas width={100} height={64} style={{background: 'blue'}} />
				)}
			</div>
		),
	});
	const preview = scene(true);
	await expectExactPixels(
		preview,
		await captureNativeReference(scene(false)),
		await captureNativeReference(preview),
	);
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		root.render(
			<Player
				acknowledgeRemotionLicense
				component={preview.component}
				compositionWidth={120}
				compositionHeight={90}
				fps={30}
				durationInFrames={1}
				style={{width: 120, height: 90}}
			/>,
		);
		await vi.waitFor(() =>
			expect(
				container.querySelector('[data-remotion-preview-drawable]'),
			).not.toBeNull(),
		);
		const overlay = container.querySelector('[aria-label="Overlay"]')!;
		const bounds = overlay.getBoundingClientRect();
		const button = container.querySelector('[aria-label="Behind overlay"]')!;
		await vi.waitFor(() =>
			expect(document.elementFromPoint(bounds.left - 10, bounds.top + 15)).toBe(
				button,
			),
		);
		expect(document.elementFromPoint(bounds.left + 20, bounds.top + 15)).toBe(
			overlay,
		);
		await page.getByRole('button', {name: 'Overlay', exact: true}).click();
		expect(click).toHaveBeenCalledTimes(1);
		expect(buttonClick).not.toHaveBeenCalled();
		await page
			.getByRole('button', {name: 'Behind overlay'})
			.click({position: {x: 12, y: 24}});
		expect(buttonClick).toHaveBeenCalledTimes(1);
	} finally {
		root.unmount();
		container.remove();
	}
});

test('preserves authored alignment when an auto-sized grid preview updates', async (t) => {
	if (!supportsNativeHtmlInCanvas()) return t.skip();
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const onHost = createRef<HTMLCanvasElement>();
	const render = (style: React.CSSProperties) =>
		flushSync(() =>
			root.render(
				<Player
					acknowledgeRemotionLicense
					component={htmlInCanvasFlowInteraction.component}
					compositionWidth={300}
					compositionHeight={300}
					fps={30}
					durationInFrames={1}
					inputProps={{
						onHost,
						flex: false,
						grid: true,
						style: {width: 'auto', height: 'auto', ...style},
						onEvent: () => {},
						onPainted: () => {},
					}}
				/>,
			),
		);
	try {
		render({});
		await vi.waitFor(() =>
			expect(
				onHost.current?.closest('svg')?.parentElement?.parentElement?.style
					.placeSelf,
			).toBe('start'),
		);
		const wrapper =
			onHost.current!.closest('svg')!.parentElement!.parentElement!;
		render({placeSelf: 'center'});
		expect(wrapper.style.placeSelf).toBe('center');
		render({});
		render({alignSelf: 'end'});
		expect(wrapper.style.alignSelf).toBe('end');
		expect(wrapper.style.justifySelf).toBe('start');
		expect(wrapper.offsetWidth).toBe(160);
		render({});
		render({justifySelf: 'start'});
		expect(wrapper.style.justifySelf).toBe('start');
		expect(wrapper.style.alignSelf).toBe('start');
		expect(wrapper.offsetHeight).toBe(96);
		const sheet = document.createElement('style');
		wrapper.parentElement!.classList.add('preview-grid');
		sheet.textContent = '.preview-grid > * {place-self:center}';
		container.append(sheet);
		render({});
		expect(getComputedStyle(wrapper).alignSelf).toBe('center');
		expect(getComputedStyle(wrapper).justifySelf).toBe('center');
		sheet.textContent = '.preview-grid > * {align-self:end}';
		render({});
		expect(getComputedStyle(wrapper).alignSelf).toBe('end');
		expect(getComputedStyle(wrapper).justifySelf).toBe('start');
		sheet.remove();
	} finally {
		root.unmount();
		container.remove();
	}
});
test.for(Object.keys(previewStyles) as (keyof typeof previewStyles)[])(
	'preserves custom preview %s semantics after a preceding sibling',
	async (kind, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const container = document.createElement('div');
		document.body.appendChild(container);
		const root = createRoot(container);
		const reportedHost = createRef<HTMLCanvasElement>();
		let painted: Uint8ClampedArray | null = null;
		const events: string[] = [];
		try {
			root.render(
				<Player
					acknowledgeRemotionLicense
					component={htmlInCanvasFlowInteraction.component}
					compositionWidth={300}
					compositionHeight={300}
					fps={30}
					durationInFrames={1}
					inputProps={{
						onHost: reportedHost,
						flex: kind === 'flex',
						grid: kind.startsWith('grid '),
						style: previewStyles[kind],
						onEvent: (event) => events.push(event),
						onPainted: (canvas) => {
							painted = readPixels(canvas, 160, 96);
						},
					}}
					style={{width: 300, height: 300}}
				/>,
			);
			const visibleCanvas = () =>
				Array.from(container.querySelectorAll('canvas')).find(
					(canvas) => !canvas.hasAttribute('content'),
				)!;
			if (kind === 'hidden' || kind === 'inherited hidden') {
				await vi.waitFor(() => expect(reportedHost.current).not.toBeNull());
				if (kind === 'inherited hidden') container.style.visibility = 'hidden';
				const b = reportedHost.current!.getBoundingClientRect();
				const hiddenButton = container.querySelector('button')!;
				expect(getComputedStyle(hiddenButton).visibility).toBe('hidden');
				expect(document.elementFromPoint(b.left + 60, b.top + 40)).not.toBe(
					hiddenButton,
				);
				return;
			}

			await vi.waitFor(() => {
				expect(painted).not.toBeNull();
				expect(
					countDifferentPixels(readPixels(visibleCanvas(), 160, 96), painted!),
				).toBe(0);
			});
			const button = container.querySelector('button')!;
			if (kind === 'ref') {
				expect(reportedHost.current).not.toBeNull();
				expect(reportedHost.current!.contains(button)).toBe(true);
				const drawable = reportedHost.current as HTMLCanvasElement & {
					updateElementGeometry: (element: Element) => void;
				};
				expect(() =>
					drawable.updateElementGeometry(button.parentElement!),
				).not.toThrow();
			} else {
				const wrapper = visibleCanvas().parentElement!.parentElement!;
				const parent = wrapper.parentElement!;
				if (kind.startsWith('percent ')) {
					parent.style.flex = 'none';
					parent.style.alignSelf = 'flex-start';
					parent.style.width = '320px';
					if (kind !== 'percent definite') parent.style.height = 'auto';
				}

				if (
					kind === 'flex shrink' ||
					kind === 'flex minimum' ||
					kind === 'flex column shrink'
				) {
					(parent.firstElementChild as HTMLElement).style.display = 'none';
					parent.style.width = kind === 'flex minimum' ? '60px' : '100px';
					parent.style.height = '64px';
				}

				if (kind.startsWith('flex ')) {
					parent.style.display = 'flex';
					parent.style.flexDirection = kind.startsWith('flex column')
						? 'column'
						: 'row';
					parent.style.alignItems = 'stretch';
				}

				const label = document.createElement('span');
				if (kind.startsWith('inline ')) {
					label.textContent = 'Text';
					parent.insertBefore(label, wrapper);
				}

				const bounds = visibleCanvas().getBoundingClientRect();
				expect(reportedHost.current!.getBoundingClientRect().toJSON()).toEqual(
					bounds.toJSON(),
				);
				if (kind === 'rounded' || kind === 'bordered') {
					// (5,5) lies outside a radius of 24 but inside a radius of 12.
					const corner = document.elementFromPoint(
						bounds.left + 5,
						bounds.top + 5,
					);
					expect(corner === button).toBe(kind === 'bordered');
					expect(
						document.elementFromPoint(bounds.left + 1, bounds.top + 1),
					).not.toBe(button);
				}

				const style = previewStyles[kind];
				if (style && 'width' in style) {
					const native = document.createElement('canvas');
					native.style.boxSizing = getComputedStyle(wrapper).boxSizing;
					native.width = 160;
					native.height = 96;
					native.style.height = '96px';
					for (const [key, value] of Object.entries(style)) {
						native.style.setProperty(
							key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()),
							typeof value === 'number' ? `${value}px` : value,
						);
					}

					const control = parent.cloneNode(false) as HTMLElement;
					const controlLabel = label.cloneNode(true) as HTMLElement;
					if (kind.startsWith('inline ')) control.append(controlLabel);
					control.append(native);
					document.body.appendChild(control);
					try {
						const expected = native.getBoundingClientRect();
						const box = wrapper.getBoundingClientRect();
						if (kind.startsWith('inline ')) {
							expect(box.bottom - label.getBoundingClientRect().bottom).toBe(
								expected.bottom - controlLabel.getBoundingClientRect().bottom,
							);
						}

						expect([box.width, box.height]).toEqual([
							expected.width,
							expected.height,
						]);
						const inset = 'padding' in style ? 2 * (12 + style.padding) : 0;
						expect([bounds.width, bounds.height]).toEqual([
							expected.width - inset,
							expected.height - inset,
						]);
					} finally {
						control.remove();
					}

					return;
				}

				expect(
					document.elementFromPoint(bounds.left + 60, bounds.top + 40),
				).toBe(button);
				const target = page.getByRole('button', {
					name: 'Flow canvas interaction',
				});
				await target.hover();
				expect(events).toEqual(['enter']);
				await target.click();
				expect(events).toEqual(['enter', 'click']);
				await vi.waitFor(() => {
					const pixels = readPixels(visibleCanvas(), 160, 96);
					expect(
						Array.from(
							pixels.slice((40 * 160 + 60) * 4, (40 * 160 + 60) * 4 + 4),
						),
					).toEqual([0, 255, 0, 255]);
					expect(countDifferentPixels(pixels, painted!)).toBe(0);
				});
			}
		} finally {
			root.unmount();
			container.remove();
		}
	},
);

test('keeps custom preview children interactive at their painted position', async (t) => {
	if (!supportsNativeHtmlInCanvas()) {
		t.skip();
		return;
	}

	const {width, height} = htmlInCanvasInteraction;
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const events: string[] = [];
	let painted: Uint8ClampedArray | null = null;
	try {
		root.render(
			<Player
				acknowledgeRemotionLicense
				component={htmlInCanvasInteraction.component}
				compositionWidth={width}
				compositionHeight={height}
				fps={30}
				durationInFrames={1}
				inputProps={{
					onEvent: (event) => events.push(event),
					onPainted: (canvas) => {
						painted = readPixels(canvas, width, height);
					},
				}}
				style={{width, height}}
			/>,
		);
		const visibleCanvas = () =>
			Array.from(container.querySelectorAll('canvas')).find(
				(canvas) => !canvas.hasAttribute('content'),
			)!;
		await vi.waitFor(() => {
			expect(painted).not.toBeNull();
			expect(
				countDifferentPixels(
					readPixels(visibleCanvas(), width, height),
					painted!,
				),
			).toBe(0);
		});
		const button = container.querySelector('button')!;
		const bounds = visibleCanvas().getBoundingClientRect();
		expect(document.elementFromPoint(bounds.left + 69, bounds.top + 42)).toBe(
			button,
		);
		const target = page.getByRole('button', {name: 'Canvas interaction'});
		await target.hover();
		expect(events).toEqual(['enter']);
		await target.click();
		expect(events).toEqual(['enter', 'click']);
		await vi.waitFor(() => {
			const pixels = readPixels(visibleCanvas(), width, height);
			const offset = (42 * width + 69) * 4;
			expect(Array.from(pixels.slice(offset, offset + 4))).toEqual([
				0, 255, 0, 255,
			]);
			expect(countDifferentPixels(pixels, painted!)).toBe(0);
		});
	} finally {
		root.unmount();
		container.remove();
	}
});

test('preserves the displayed frame while HtmlInCanvas resizes in preview', async (t) => {
	if (!HtmlInCanvas.isSupported()) {
		t.skip();
		return;
	}

	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const playerRef = createRef<PlayerRef>();
	const {component, width, height, fps, durationInFrames} = htmlInCanvasResize;

	try {
		flushSync(() => {
			root.render(
				<Player
					ref={playerRef}
					acknowledgeRemotionLicense
					component={component}
					compositionWidth={width}
					compositionHeight={height}
					fps={fps}
					durationInFrames={durationInFrames}
					style={{width, height}}
				/>,
			);
		});
		const canvas = container.querySelector('canvas')!;
		const child = container.querySelector('[data-testid="resize-content"]');
		expect(child).not.toBeNull();
		const context = canvas.getContext('2d')!;

		for (const [frame, size] of htmlInCanvasResizeFrames.entries()) {
			const sample = 10 + size.growBounds;
			if (frame > 0) {
				flushSync(() => playerRef.current!.seekTo(frame));
				expect(canvas.width).toBe(size.width + 2 * size.growBounds);
				expect(canvas.height).toBe(size.height + 2 * size.growBounds);
				expect(container.querySelector('canvas')).toBe(canvas);
				expect(container.querySelector('[data-testid="resize-content"]')).toBe(
					child,
				);
				expect(
					Array.from(context.getImageData(sample, sample, 1, 1).data),
					`previous image immediately after resizing at frame ${frame}`,
				).toEqual([htmlInCanvasResizeFrames[frame - 1].red, 200, 40, 255]);
				if (size.growBounds > htmlInCanvasResizeFrames[frame - 1].growBounds) {
					expect(context.getImageData(0, sample, 1, 1).data[3]).toBe(0);
				}
			}

			// The first compositor paint can arrive after the default one-second
			// wait on a busy runner. The immediate resize checks above stay synchronous.
			await vi.waitFor(
				() => {
					expect(
						Array.from(context.getImageData(sample, sample, 1, 1).data),
						`completed paint at frame ${frame}`,
					).toEqual([size.red, 200, 40, 255]);
					// The wave moves the top edge down at x=48, measured from the child.
					expect(
						context.getImageData(
							size.growBounds + 48,
							size.growBounds + 3,
							1,
							1,
						).data[3],
					).toBe(0);
					if (size.growBounds > 0) {
						// The opposite crest paints into the padding above the child.
						expect(
							Array.from(
								context.getImageData(
									size.growBounds + 16,
									size.growBounds - 4,
									1,
									1,
								).data,
							),
						).toEqual([size.red, 200, 40, 255]);
						expect(
							Array.from(
								context.getImageData(size.growBounds - 4, sample, 1, 1).data,
							),
						).toEqual([0, 0, 255, 255]);
					}
				},
				frame === 0 ? {timeout: 5000} : undefined,
			);
		}
	} finally {
		root.unmount();
		container.remove();
	}
});

test('can evict WebGL contexts after native capture without crashing', async (t) => {
	if (!supportsNativeHtmlInCanvas()) {
		t.skip();
		return;
	}

	const wrapper = document.createElement('div');
	const element = document.createElement('div');
	element.style.cssText = 'width:100px;height:100px;background:rgb(255,0,0)';
	wrapper.appendChild(element);
	document.body.appendChild(wrapper);
	const contexts: WebGL2RenderingContext[] = [];
	const addContext = () => {
		const canvas = document.createElement('canvas');
		canvas.width = 32;
		canvas.height = 32;
		wrapper.appendChild(canvas);
		const gl = canvas.getContext('webgl2', {preserveDrawingBuffer: true})!;
		gl.clearColor(1, 0, 0, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		contexts.push(gl);
	};

	const htmlInCanvasContext = setupHtmlInCanvas({
		wrapper,
		div: element,
		width: 100,
		height: 100,
		pixelDensity: 1,
	})!;

	try {
		// Fill Chromium's desktop WebGL context budget before compositor commit.
		for (let i = 0; i < 16; i++) {
			addContext();
		}

		await new Promise<void>((resolve) => {
			requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
		});
		const captured = await drawWithHtmlInCanvas({
			scale: null,
			transparent: true,
			htmlInCanvasContext,
			element,
			scaledWidth: 100,
			scaledHeight: 100,
			signal: null,
			timeoutInMilliseconds: null,
		});
		const lostBefore = contexts.filter((gl) => gl.isContextLost()).length;
		// Without a task boundary in waitForPaint, this continuation still runs
		// inside compositor commit. Evicting a texture layer crashes Chromium.
		for (let i = 0; i < 4; i++) {
			addContext();
		}

		expect(contexts.filter((gl) => gl.isContextLost()).length).toBeGreaterThan(
			lostBefore,
		);
		expect(Array.from(captured.getImageData(10, 10, 1, 1).data)).toEqual([
			255, 0, 0, 255,
		]);
	} finally {
		for (const gl of contexts) {
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		}

		teardownHtmlInCanvas({htmlInCanvasContext, wrapper, div: element});
		wrapper.remove();
	}
});

for (const allowHtmlInCanvas of [false, true]) {
	test(
		`captures nested custom paint and effects, native=${allowHtmlInCanvas}`,
		{timeout: 60_000},
		async (t) => {
			if (!HtmlInCanvas.isNestingSupported()) {
				t.skip();
				return;
			}

			let captured = 48;
			await renderMediaOnWeb({
				composition: htmlInCanvasNestedFrames,
				inputProps: {
					backend: '2d',
					preserveDrawingBuffer: false,
					mountAt: 50,
					pixelDensity: 2,
				},
				allowHtmlInCanvas,
				licenseKey: 'free-license',
				logLevel: 'error',
				frameRange: [48, 55],
				container: 'webm',
				videoCodec: 'vp9',
				hardwareAcceleration: 'prefer-software',
				muted: true,
				onFrame: (frame) => {
					const pixels = readPixels(frame, 100, 100);
					const color =
						captured < 50
							? [0, 0, 0, 255]
							: [255 - ((captured * 37 + 17) % 255), 255, 255, 255];
					const index = (10 * 100 + 10) * 4;
					// The invert filter can round a channel by one; a stale frame differs by 37.
					expect(
						Math.max(
							...color.map((value, channel) =>
								Math.abs(pixels[index + channel] - value),
							),
						),
						`nested frame ${captured}`,
					).toBeLessThanOrEqual(1);
					captured++;
					return frame;
				},
			});
			expect(captured).toBe(56);
		},
	);

	for (const mountAt of [0, 50]) {
		test(
			`captures all custom backends at mount ${mountAt}, native=${allowHtmlInCanvas} (#12074)`,
			{timeout: 60_000},
			async (t) => {
				if (!supportsNativeHtmlInCanvas()) {
					t.skip();
					return;
				}

				const start = Math.max(0, mountAt - 2);
				const {width, height} = htmlInCanvasFrameMatrix;
				let captured = start;
				await renderMediaOnWeb({
					composition: htmlInCanvasFrameMatrix,
					inputProps: {mountAt, pixelDensity: 2},
					allowHtmlInCanvas,
					licenseKey: 'free-license',
					logLevel: 'error',
					frameRange: [start, mountAt + 5],
					container: 'webm',
					videoCodec: 'vp9',
					hardwareAcceleration: 'prefer-software',
					muted: true,
					onFrame: (frame) => {
						const pixels = readPixels(frame, width, height);
						const color =
							captured < mountAt
								? [255, 255, 255, 255]
								: [(captured * 37 + 17) % 255, 0, 0, 255];
						for (const [
							column,
							{backend, preserveDrawingBuffer},
						] of htmlInCanvasBackends.entries()) {
							const label = `${backend}, preserve=${preserveDrawingBuffer}, frame ${captured}`;
							const left = column * 100;
							const index = (10 * width + left + 10) * 4;
							expect(Array.from(pixels.slice(index, index + 4)), label).toEqual(
								color,
							);
							if (backend === 'incremental' && captured >= mountAt) {
								const retained = (10 * width + left + 50) * 4;
								expect(
									Array.from(pixels.slice(retained, retained + 4)),
									`retained pixels: ${label}`,
								).toEqual([0, 0, 255, 255]);
							}

							const right = (10 * width + left + 70) * 4;
							expect(
								Array.from(pixels.slice(right, right + 4)),
								`resized frame: ${label}`,
							).toEqual(
								captured >= mountAt && (captured === 1 || captured === 51)
									? backend === 'incremental'
										? [0, 0, 255, 255]
										: color
									: [255, 255, 255, 255],
							);
						}

						captured++;
						return frame;
					},
				});
				expect(captured).toBe(mountAt + 6);
			},
		);
	}

	test(
		`captures current scenes in every HTML-in-canvas transition frame, native=${allowHtmlInCanvas} (#12559)`,
		{timeout: 60_000},
		async (t) => {
			if (!HtmlInCanvas.isSupported()) {
				t.skip();
				return;
			}

			const {width, height} = transitionHtmlInCanvasFrames;
			let captured = 18;
			await renderMediaOnWeb({
				composition: transitionHtmlInCanvasFrames,
				inputProps: {},
				allowHtmlInCanvas,
				licenseKey: 'free-license',
				logLevel: 'error',
				frameRange: [18, 32],
				container: 'webm',
				videoCodec: 'vp9',
				hardwareAcceleration: 'prefer-software',
				muted: true,
				onFrame: (frame) => {
					const pixels = readPixels(frame, width, height);
					const sceneA = [sceneAColor(captured), 0, 0, 255];
					const sceneB = [0, sceneBColor(captured - 20), 0, 255];
					// The transition runs from frame 20 to 29. A stale capture shows
					// the scene of an earlier frame.
					const left = (50 * width + 10) * 4;
					const right = (50 * width + width - 10) * 4;
					expect(
						Array.from(pixels.slice(left, left + 4)),
						`left, frame ${captured}`,
					).toEqual(captured < 20 ? sceneA : sceneB);
					expect(
						Array.from(pixels.slice(right, right + 4)),
						`right, frame ${captured}`,
					).toEqual(captured < 30 ? sceneA : sceneB);
					captured++;
					return frame;
				},
			});
			expect(captured).toBe(33);
		},
	);

	for (const offset of [false, true]) {
		test(
			`captures custom blur in stills and every video frame (#${offset ? 12053 : 9917}, native=${allowHtmlInCanvas})`,
			{timeout: 60_000},
			async (t) => {
				if (!supportsNativeHtmlInCanvas()) {
					t.skip();
					return;
				}

				const {width, height} = htmlInCanvasBlur;
				const container = document.createElement('div');
				document.body.appendChild(container);
				const root = createRoot(container);
				const visibleCanvas = () =>
					Array.from(container.querySelectorAll('canvas')).find(
						(canvas) => !canvas.hasAttribute('content'),
					) ?? null;
				let painted: Uint8ClampedArray | null = null;
				const onPainted = (canvas: OffscreenCanvas) => {
					painted = readPixels(canvas, width, height);
				};

				let preview: Uint8ClampedArray;
				try {
					root.render(
						<Player
							acknowledgeRemotionLicense
							component={htmlInCanvasBlur.component}
							compositionWidth={width}
							compositionHeight={height}
							fps={30}
							durationInFrames={60}
							inputProps={{filter: 'blur(8px)', offset, onPainted}}
							style={{width, height}}
						/>,
					);
					preview = await vi.waitFor(
						() => {
							expect(painted).not.toBeNull();
							expect(
								painted!.filter((value, i) => i % 4 === 0 && value < 250)
									.length,
							).toBeGreaterThan(1000);
							const canvas = visibleCanvas();
							expect(canvas).not.toBeNull();
							const displayed = readPixels(canvas!, width, height);
							expect(countDifferentPixels(displayed, painted!)).toBe(0);
							return displayed;
						},
						{timeout: 5000},
					);
				} finally {
					root.unmount();
					container.remove();
				}

				const options = {
					composition: htmlInCanvasBlur,
					inputProps: {filter: 'blur(8px)', offset, onPainted: null},
					allowHtmlInCanvas,
					licenseKey: 'free-license',
					isProduction: false,
					logLevel: 'error',
					delayRenderTimeoutInMilliseconds: 10_000,
				} as const;
				const unblurred = await renderStillOnWeb({
					...options,
					inputProps: {...options.inputProps, filter: 'none'},
					frame: 0,
				});
				expect(
					countDifferentPixels(
						readPixels(await unblurred.canvas(), width, height),
						preview,
					),
				).toBeGreaterThan(1000);
				const still = await renderStillOnWeb({...options, frame: 0});
				expect(
					countDifferentPixels(
						readPixels(await still.canvas(), width, height),
						preview,
					),
				).toBe(0);

				let frameCount = 0;
				await renderMediaOnWeb({
					...options,
					transparent: true,
					frameRange: [0, 2],
					container: 'webm',
					videoCodec: 'vp9',
					hardwareAcceleration: 'prefer-software',
					muted: true,
					onFrame: (frame) => {
						expect(
							countDifferentPixels(readPixels(frame, width, height), preview),
							`video frame ${frameCount}`,
						).toBe(0);
						frameCount++;
						return frame;
					},
				});
				expect(frameCount).toBe(3);
			},
		);
	}
}

test('uses the DOM composer by default', async () => {
	const contextPrototype =
		CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
			drawElementImage?: () => void;
		};
	const originalDrawElementImage = Object.getOwnPropertyDescriptor(
		contextPrototype,
		'drawElementImage',
	);
	const originalRequestPaint = Object.getOwnPropertyDescriptor(
		HTMLCanvasElement.prototype,
		'requestPaint',
	);
	Object.defineProperty(contextPrototype, 'drawElementImage', {
		configurable: true,
		value: () => undefined,
	});
	Object.defineProperty(HTMLCanvasElement.prototype, 'requestPaint', {
		configurable: true,
		value(this: HTMLCanvasElement) {
			this.dispatchEvent(new Event('paint'));
		},
	});
	const warn = vi
		.spyOn(Internals.Log, 'warn')
		.mockImplementation(() => undefined);

	try {
		const result = await renderStillOnWeb({
			composition: backgroundColor,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
		});
		const canvas = await result.canvas();
		const context = canvas.getContext('2d');
		if (!context) {
			throw new Error('Could not get canvas context');
		}

		expect(Array.from(context.getImageData(100, 100, 1, 1).data)).toEqual([
			255, 0, 0, 255,
		]);
		expect(
			warn.mock.calls.some((call) =>
				call.some(
					(value) =>
						typeof value === 'string' &&
						value.includes('Using Chromium experimental HTML-in-canvas'),
				),
			),
		).toBe(false);
	} finally {
		warn.mockRestore();
		if (originalDrawElementImage) {
			Object.defineProperty(
				contextPrototype,
				'drawElementImage',
				originalDrawElementImage,
			);
		} else {
			Reflect.deleteProperty(contextPrototype, 'drawElementImage');
		}

		if (originalRequestPaint) {
			Object.defineProperty(
				HTMLCanvasElement.prototype,
				'requestPaint',
				originalRequestPaint,
			);
		} else {
			Reflect.deleteProperty(HTMLCanvasElement.prototype, 'requestPaint');
		}
	}
});

test('uses native HTML-in-canvas only when explicitly enabled', async () => {
	if (!supportsNativeHtmlInCanvas()) {
		return;
	}

	const warn = vi
		.spyOn(Internals.Log, 'warn')
		.mockImplementation(() => undefined);

	try {
		const result = await renderStillOnWeb({
			allowHtmlInCanvas: true,
			composition: backgroundColor,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
		});
		await result.canvas();

		expect(
			warn.mock.calls.some((call) =>
				call.some(
					(value) =>
						typeof value === 'string' &&
						value.includes('Using Chromium experimental HTML-in-canvas'),
				),
			),
		).toBe(true);
	} finally {
		warn.mockRestore();
	}
});

// Screenshots of this scene at the server renderer's deviceScaleFactor.
// A CSS scale on a larger page does not reproduce viewport edge coverage.
test.for([
	{scale: 0.5, kind: 'clipped', url: null},
	{
		scale: 0.5,
		kind: 'overlay',
		url: new URL('./fixtures/stage-overlay-0.5.png', import.meta.url),
	},
	{
		scale: 1.5,
		kind: 'overlay',
		url: new URL('./fixtures/stage-overlay-1.5.png', import.meta.url),
	},
	{
		scale: 0.5,
		kind: 'translucent',
		url: new URL('./fixtures/stage-translucent-0.5.png', import.meta.url),
	},
	{
		scale: 0.5,
		kind: 'plain',
		url: new URL('./fixtures/stage-plain-0.5.png', import.meta.url),
	},
])(
	'captures the $kind stage at $scale without changing its outer alpha',
	async ({kind, scale, url}, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const Scene = () => (
			<div
				style={{
					position: 'absolute',
					clip: kind === 'clipped' ? 'rect(0px, 0px, 0px, 0px)' : undefined,
					width: 217,
					height: 111,
					background:
						kind === 'translucent' ? 'rgba(99,56,140,0.5)' : '#296bcd',
				}}
			>
				{kind !== 'plain' && (
					<div
						style={{
							position: 'absolute',
							left: 120,
							top: 40,
							width: 80,
							height: 60,
							background: 'red',
						}}
					/>
				)}
			</div>
		);
		const composition = {
			id: 'stage-edges',
			width: 217,
			height: 111,
			fps: 30,
			durationInFrames: 1,
			component: Scene,
		};
		const reference = url
			? await (await fetch(url)).blob()
			: await captureNativeReference({...composition, width: 109, height: 56});
		const call = spyOnNativeDraw();
		t.onTestFinished(() => {
			call.mockRestore();
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				scale,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: true,
				transparent: true,
			})
		).blob({format: 'png'});
		expect(call).toHaveBeenCalledOnce();
		expect(call.mock.results[0].type).toBe('return');
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for([0.5, 1.5])(
	'preserves the requested scale %s for odd-sized compositions',
	async (scale, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const Rectangle = () => (
			<div
				style={{
					position: 'absolute',
					left: 120,
					top: 40,
					width: 80,
					height: 60,
					background: 'red',
				}}
			/>
		);
		const composition = {
			id: 'odd-size',
			width: 217,
			height: 111,
			fps: 30,
			durationInFrames: 1,
			component: Rectangle,
		};
		const reference = await captureNativeReference({
			...composition,
			width: Math.ceil(composition.width * scale),
			height: Math.ceil(composition.height * scale),
			component: () => (
				<div
					style={{transform: `scale(${scale})`, transformOrigin: 'top left'}}
				>
					<Rectangle />
				</div>
			),
		});
		const call = spyOnNativeDraw();
		t.onTestFinished(() => {
			call.mockRestore();
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				scale,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: true,
				transparent: true,
			})
		).blob({format: 'png'});
		expect(call).toHaveBeenCalledOnce();
		expect(call.mock.results[0].type).toBe('return');
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('does not create a nested HTML-in-canvas capture before Chrome 157', async () => {
	const userAgent = vi
		.spyOn(navigator, 'userAgent', 'get')
		.mockReturnValue('Chrome/156.0.0.0');
	const element = document.createElement('div');
	const nestedLayoutCanvas = document.createElement(
		'canvas',
	) as HTMLCanvasElement & {
		layoutSubtree?: boolean;
	};
	nestedLayoutCanvas.layoutSubtree = true;
	element.appendChild(nestedLayoutCanvas);
	document.body.appendChild(element);

	const outerLayoutCanvas = document.createElement('canvas');
	const context = outerLayoutCanvas.getContext('2d');
	if (!context) {
		throw new Error('Could not get canvas context');
	}

	const drawElementImage = vi.fn();
	Object.assign(context, {drawElementImage});
	let outcome: HtmlInCanvasLayerOutcome | null = null;
	const internalState = makeInternalState({
		signal: null,
		maskImageTimeoutInMilliseconds: 30_000,
	});

	try {
		await createLayer({
			cssFilterSurface: false,
			transparent: true,
			cutout: new DOMRect(0, 0, 10, 10),
			element,
			htmlInCanvasContext: {
				ctx: context as CanvasRenderingContext2D & {
					drawElementImage: typeof drawElementImage;
				},
				layoutCanvas: outerLayoutCanvas,
				wasDrawable: false,
				paintTimedOut: false,
				beginDomComposition: null,
			},
			internalState,
			logLevel: 'error',
			onHtmlInCanvasLayerOutcome: (newOutcome) => {
				outcome = newOutcome;
			},
			onlyBackgroundClipText: false,
			onlyRoot: false,
			scale: 1,
			waitForPageResponsiveness: null,
		});

		expect(drawElementImage).not.toHaveBeenCalled();
		expect(outcome).toEqual({
			native: false,
			reason:
				'The composition contains an <HtmlInCanvas> element. Nested HTML-in-canvas capture requires Chrome 157 or newer, so the built-in DOM composer is used.',
			shouldWarn: false,
		});
	} finally {
		userAgent.mockRestore();
		internalState[Symbol.dispose]();
		element.remove();
	}
});

test('keeps a scaffold without HTML-in-canvas hidden', () => {
	const scaffold = createScaffold({
		frameRange: null,
		isSparseFrameRender: false,
		sampleRate: null,
		Component: () => null,
		audioEnabled: false,
		defaultCodec: null,
		defaultOutName: null,
		delayRenderTimeoutInMilliseconds: 30_000,
		durationInFrames: 1,
		fps: 30,
		height: 100,
		id: 'html-in-canvas-scaffold-visibility',
		initialFrame: 0,
		logLevel: 'error',
		preferredEffectBackend: 'auto',
		mediaCacheSizeInBytes: null,
		pixelDensity: 1,
		resolvedProps: {},
		schema: null,
		useHtmlInCanvas: false,
		videoEnabled: false,
		width: 100,
	});

	try {
		expect(getComputedStyle(scaffold.div.parentElement!).visibility).toBe(
			'hidden',
		);
		expect(getComputedStyle(scaffold.div.parentElement!).filter).toBe(
			'opacity(0)',
		);
		expect(getComputedStyle(scaffold.div).visibility).toBe('hidden');
	} finally {
		scaffold[Symbol.dispose]();
	}
});

test('keeps the DOM composer scaffold paintable', () => {
	const scaffold = createScaffold({
		frameRange: null,
		isSparseFrameRender: false,
		sampleRate: null,
		Component: () => (
			<canvas
				ref={(node) => {
					if (node) {
						(
							node as HTMLCanvasElement & {layoutSubtree?: boolean}
						).layoutSubtree = true;
					}
				}}
			/>
		),
		audioEnabled: false,
		defaultCodec: null,
		defaultOutName: null,
		delayRenderTimeoutInMilliseconds: 30_000,
		durationInFrames: 1,
		fps: 30,
		height: 100,
		id: 'html-in-canvas-scaffold-visibility',
		initialFrame: 0,
		logLevel: 'error',
		preferredEffectBackend: 'auto',
		mediaCacheSizeInBytes: null,
		pixelDensity: 1,
		resolvedProps: {},
		schema: null,
		useHtmlInCanvas: false,
		videoEnabled: false,
		width: 100,
	});

	try {
		expect(getComputedStyle(scaffold.div.parentElement!).visibility).toBe(
			'hidden',
		);
		expect(getComputedStyle(scaffold.div.parentElement!).filter).toBe(
			'opacity(0)',
		);
		expect(getComputedStyle(scaffold.div).visibility).toBe('visible');
	} finally {
		scaffold[Symbol.dispose]();
	}
});

test('scales and releases the HTML-in-canvas backing store across setup and teardown', () => {
	const contextPrototype =
		CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
			drawElementImage?: () => void;
		};
	const originalDrawElementImage = Object.getOwnPropertyDescriptor(
		contextPrototype,
		'drawElementImage',
	);
	const originalRequestPaint = Object.getOwnPropertyDescriptor(
		HTMLCanvasElement.prototype,
		'requestPaint',
	);
	Object.defineProperty(contextPrototype, 'drawElementImage', {
		configurable: true,
		value: () => undefined,
	});
	Object.defineProperty(HTMLCanvasElement.prototype, 'requestPaint', {
		configurable: true,
		value: () => undefined,
	});

	let scaffold: ReturnType<typeof createScaffold> | null = null;
	const wrapper = document.createElement('div');
	const div = document.createElement('div');
	wrapper.appendChild(div);

	try {
		scaffold = createScaffold({
			frameRange: null,
			isSparseFrameRender: false,
			sampleRate: null,
			Component: () => null,
			audioEnabled: false,
			defaultCodec: null,
			defaultOutName: null,
			delayRenderTimeoutInMilliseconds: 30_000,
			durationInFrames: 1,
			fps: 30,
			height: 53,
			id: 'html-in-canvas-scaffold-backing-store',
			initialFrame: 0,
			logLevel: 'error',
			preferredEffectBackend: 'auto',
			mediaCacheSizeInBytes: null,
			pixelDensity: 0.25,
			resolvedProps: {},
			schema: null,
			useHtmlInCanvas: true,
			videoEnabled: false,
			width: 101,
		});

		expect(scaffold.htmlInCanvasContext).not.toBeNull();
		const {layoutCanvas} = scaffold.htmlInCanvasContext!;
		expect([layoutCanvas.width, layoutCanvas.height]).toEqual([26, 14]);
		expect([layoutCanvas.style.width, layoutCanvas.style.height]).toEqual([
			'101px',
			'53px',
		]);

		scaffold[Symbol.dispose]();
		scaffold = null;
		expect([layoutCanvas.width, layoutCanvas.height]).toEqual([0, 0]);
		expect(layoutCanvas.isConnected).toBe(false);

		Object.defineProperty(HTMLCanvasElement.prototype, 'requestPaint', {
			configurable: true,
			value: undefined,
		});
		const createdCanvases: HTMLCanvasElement[] = [];
		const originalCreateElement = document.createElement.bind(document);
		const createElementSpy = vi
			.spyOn(document, 'createElement')
			.mockImplementation(((
				tagName: string,
				options?: ElementCreationOptions,
			) => {
				const element = originalCreateElement(tagName, options);
				if (tagName.toLowerCase() === 'canvas') {
					createdCanvases.push(element as HTMLCanvasElement);
				}

				return element;
			}) as typeof document.createElement);
		try {
			expect(
				setupHtmlInCanvas({
					wrapper,
					div,
					width: 200,
					height: 100,
					pixelDensity: 0.5,
				}),
			).toBeNull();
		} finally {
			createElementSpy.mockRestore();
		}

		const bailoutCanvas = createdCanvases.find((canvas) =>
			canvas.hasAttribute('content'),
		);
		expect(bailoutCanvas).toBeDefined();
		expect([bailoutCanvas!.width, bailoutCanvas!.height]).toEqual([0, 0]);
	} finally {
		scaffold?.[Symbol.dispose]();
		wrapper.remove();
		if (originalDrawElementImage) {
			Object.defineProperty(
				contextPrototype,
				'drawElementImage',
				originalDrawElementImage,
			);
		} else {
			Reflect.deleteProperty(contextPrototype, 'drawElementImage');
		}

		if (originalRequestPaint) {
			Object.defineProperty(
				HTMLCanvasElement.prototype,
				'requestPaint',
				originalRequestPaint,
			);
		} else {
			Reflect.deleteProperty(HTMLCanvasElement.prototype, 'requestPaint');
		}
	}
});

// Browser screenshots of the same fixture at deviceScaleFactor 0.5.
// CSS object-fit: none still needs filtering when the export scale shrinks.
test.for([
	{frame: 3, url: new URL('./fixtures/video-none-3.png', import.meta.url)},
	{frame: 4, url: new URL('./fixtures/video-none-4.png', import.meta.url)},
])(
	'downsamples cropped video with object-fit none on frame $frame',
	async ({url, frame}, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const reference = await (await fetch(url)).blob();
		const call = spyOnNativeDraw();
		t.onTestFinished(() => {
			call.mockRestore();
		});
		const actual = await (
			await renderStillOnWeb({
				composition: reducedVideoCanvas,
				scale: 0.5,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: true,
			})
		).blob({format: 'png'});
		expect(call).toHaveBeenCalledOnce();
		expect(call.mock.results[0].type).toBe('return');
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

const expectNativeCanvasGrid = async ({cases, columns}: NativeGrid) => {
	const grid = makeNativeGrid({cases, columns}, 'white');
	const reference = await captureNativeReference(grid, 0, {
		omitBackground: false,
	});

	// A sibling of an in-flow canvas forces DOM fallback. Export each overlay
	// in isolation, then compare all of them against one browser screenshot.
	const actual = new OffscreenCanvas(grid.width, grid.height);
	const context = actual.getContext('2d')!;
	context.fillStyle = 'white';
	context.fillRect(0, 0, grid.width, grid.height);
	const draw = spyOnNativeDraw();
	try {
		for (const [index, {composition, frame}] of cases.entries()) {
			draw.mockClear();
			const still = await renderStillOnWeb({
				composition,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: true,
			});
			expect(draw, composition.id).toHaveBeenCalledOnce();
			expect(draw.mock.results[0].type, composition.id).toBe('return');
			context.drawImage(
				await still.canvas(),
				(index % columns) * grid.cellWidth,
				Math.floor(index / columns) * grid.cellHeight,
			);
		}
	} finally {
		draw.mockRestore();
	}

	await expectExactPixels(grid, reference, await actual.convertToBlob());
};

test.for([
	{composition: offsetCanvas, frames: [0, 1, 2, 3, 4, 5], columns: 3},
	{composition: portraitCanvasFit, frames: [0, 1], columns: 1},
	{composition: reducedVideoCanvas, frames: [0, 2, 3, 4], columns: 2},
])(
	'captures $composition.id through native paint',
	async ({composition, frames, columns}, t) => {
		if (
			!supportsNativeHtmlInCanvas() ||
			((composition === portraitCanvasFit || composition === offsetCanvas) &&
				!/Chrom(?:e|ium)\/15[89]\./.test(navigator.userAgent))
		) {
			t.skip();
			return;
		}

		await expectNativeCanvasGrid({
			columns,
			cases: frames.map((frame) => ({composition, frame})),
		});
	},
);

test('preserves paint order, filters and labels on offset fill canvases', async (t) => {
	if (
		!supportsNativeHtmlInCanvas() ||
		!/Chrom(?:e|ium)\/15[89]\./.test(navigator.userAgent)
	) {
		t.skip();
		return;
	}

	const rules = document.createElement('style');
	rules.textContent = `
 .offset-parent.transformed-label::after { content:"";display:block;transform:translateY(-45px);width:70px;height:22px;background:red }
 .offset-parent.filtered-canvas canvas {width:10.25px;height:55px;background:blue;filter:drop-shadow(100px 0 0 red)}
 .offset-parent.covered-label::after { content:"label"; display:block; margin-top:-50px; margin-left:40px }
 .offset-parent.flex-label {display:flex}
 .offset-parent.flex-label canvas {width:280px;min-width:0}
 .offset-parent.flex-label::after { content:"label";display:contents;width:500px }
 .offset-parent.static-label::before { content:"label"; display:block }
 .offset-parent.contents-label::after { content:"label"; display:contents; position:relative }
 .offset-parent.inline-label::after { content:"label" }
 .offset-parent.boxed-label::after { content:"label";display:contents;position:relative;left:13px;padding:7px;background:red;vertical-align:20px;float:left;backdrop-filter:blur(8px) }
 .offset-parent:is(.contents-label,.inline-label,.boxed-label) canvas { display:inline !important; margin-right:-160px }
 .offset-parent.flat-order, .offset-parent.absolute-order,
 .offset-parent.grid-order { display:grid }
 .offset-parent.flex-order { display:flex }
 .offset-parent.grid-order::after, .offset-parent.flex-order::after {
 content:"";position:relative;order:-1;background:orange;width:90px;height:40px;
 }
 .offset-parent.grid-order::after, .offset-parent.grid-order canvas { grid-area:1/1 }
 .offset-parent.flex-order::after { margin-right:-90px }
 .offset-parent.flat-order > div::after {
 content:"";position:relative;order:-1;background:orange;width:90px;height:40px;grid-area:1/1
 }
 .offset-parent.flat-order canvas { grid-area:1/1 }
 .offset-parent.absolute-order::before {order:1}
 .offset-parent:not(.transformed-label,.filtered-canvas,.nested,.grid-order,.flex-order,.flat-order,.contents-label,.static-label,.inline-label,.boxed-label,.flex-label)::before,
 .offset-parent.both::after,
 .offset-parent > .inner::before,
 .offset-parent.nested::after,
 .offset-parent.descendant > div::after {
   content: ""; position: absolute; left: 45px; top: 30px;
   width: 120px; height: 50px; background: orange;
 }
 .offset-parent.positive::before{z-index:1;background:purple}
 .offset-parent.both::after,
 .offset-parent.nested::after,
 .offset-parent.descendant > div::after {left:80px;top:40px;background:green}
 `;
	document.head.append(rules);
	t.onTestFinished(() => rules.remove());
	const modes = [
		'before',
		'both',
		'ancestor',
		'nested',
		'positive',
		'descendant',
		'boxless',
		'grid-order',
		'flex-order',
		'flat-order',
		'absolute-order',
		'transformed-label',
		'filtered-canvas',
		'static-label',
		'covered-label',
		'flex-label',
		'inline-label',
		'boxed-label',
		'contents-label',
	];
	const cases = modes.map((mode) => ({
		frame: 0,
		composition: {
			id: `offset-${mode}`,
			width: 320,
			height: 180,
			fps: 30,
			durationInFrames: 1,
			component: () => {
				const canvas = (
					<canvas
						ref={(el) => {
							const ctx = el?.getContext('2d');
							if (
								ctx &&
								mode !== 'filtered-canvas' &&
								mode !== 'static-label' &&
								mode !== 'covered-label'
							) {
								ctx.fillStyle = 'blue';
								ctx.fillRect(0, 0, 160, 80);
							}
						}}
						width={160}
						height={80}
						style={{display: 'block'}}
					/>
				);
				return (
					<div
						style={{
							position: 'absolute',
							inset: 0,
							padding: 17,
							background: 'white',
						}}
						className={'offset-parent ' + mode}
					>
						{mode === 'boxless' || mode === 'flat-order' ? (
							<div style={{display: 'contents', position: 'relative'}}>
								{canvas}
							</div>
						) : mode === 'ancestor' || mode === 'descendant' ? (
							<div>{canvas}</div>
						) : mode === 'nested' || mode === 'positive' ? (
							<div className="inner" style={{position: 'relative'}}>
								{canvas}
							</div>
						) : (
							canvas
						)}
					</div>
				);
			},
		},
	}));
	await expectNativeCanvasGrid({cases, columns: 4});
});

for (const wrapped of [false, true]) {
	test('keeps slotted fill canvases in flow, wrapped=' + wrapped, (t) => {
		const root = document.createElement('div');
		root.style.cssText = 'position:absolute;inset:0;padding:17px';
		const shadow = root.attachShadow({mode: 'open'});
		const overlay = document.createElement('div');
		overlay.style.cssText =
			'position:absolute;width:80px;height:30px;background:red';
		const slot = document.createElement('slot');
		shadow.append(overlay, slot);
		const canvas = document.createElement('canvas');
		canvas.style.display = 'block';
		const child = wrapped ? document.createElement('div') : canvas;
		if (wrapped) child.append(canvas);
		root.append(child);
		document.body.append(root);
		t.onTestFinished(() => root.remove());
		expect(child.assignedSlot).toBe(slot);
		using _capture = prepareFittedCanvases(root, 1, 'all');
		expect(getComputedStyle(canvas).translate).toBe('none');
		expect(canvas.getAnimations()).toHaveLength(0);
	});
}

for (const [offset, media, mode] of [
	[0, false, 'all'],
	[17, false, 'all'],
	[17, true, 'all'],
	[17, true, 'video'],
] as const) {
	test(`preserves a paused ancestor transition at ${offset}, media=${media}, mode=${mode}`, (t) => {
		const root = document.createElement('div');
		root.style.cssText = 'position:absolute;inset:0';
		const wrapper = document.createElement('div');
		wrapper.style.cssText =
			'opacity:0;transition:opacity 1s linear;padding:' + offset + 'px';
		const canvas = document.createElement('canvas');
		canvas.style.display = 'block';
		wrapper.append(canvas);
		if (media) {
			canvas.className = Internals.OBJECTFIT_CONTAIN_CLASS_NAME;
			canvas.style.objectFit = 'none';
		}

		root.append(wrapper);
		document.body.append(root);
		t.onTestFinished(() => root.remove());
		expect(getComputedStyle(wrapper).opacity).toBe('0');
		wrapper.style.opacity = '1';
		const [transition] = wrapper.getAnimations();
		transition.pause();
		transition.currentTime = 500;
		expect(getComputedStyle(wrapper).opacity).toBe('0.5');
		{
			using _capture = prepareFittedCanvases(root, 1, mode);
			expect(getComputedStyle(wrapper).opacity).toBe('0.5');
			expect(getComputedStyle(canvas).translate).toBe(
				offset && mode === 'all' ? '0px' : 'none',
			);
		}

		expect(wrapper.getAnimations()[0]).toBe(transition);
		expect(transition.currentTime).toBe(500);
		expect(getComputedStyle(wrapper).opacity).toBe('0.5');
		expect(canvas.getAnimations()).toHaveLength(0);
	});
}

test('restores the generated label and canvas after positioning', (t) => {
	const rules = document.createElement('style');
	rules.textContent =
		'.capture-label::after {content:"label"; display:contents;position:relative;left:13px}';
	const root = document.createElement('div');
	root.className = 'capture-label';
	root.style.cssText = 'position:absolute;inset:0;padding:17px';
	const canvas = document.createElement('canvas');
	root.append(canvas);
	document.head.append(rules);
	document.body.append(root);
	t.onTestFinished(() => {
		rules.remove();
		root.remove();
	});
	const label = getComputedStyle(root, '::after');
	// Firefox computes display: contents on ::after as inline even before capture.
	const originalDisplay = label.display;
	{
		using _capture = prepareFittedCanvases(root, 1, 'all');
		expect(label.display).toBe('inline');
		expect(getComputedStyle(canvas).translate).toBe('0px');
	}

	expect(label.display).toBe(originalDisplay);
	expect(label.left).toBe('13px');
	expect(root.getAnimations({subtree: true})).toHaveLength(0);
});

test('keeps a transformed static pseudo-element above an offset canvas', (t) => {
	const rules = document.createElement('style');
	rules.textContent =
		'.static-overlay::before { content:""; display:block; width:80px; height:30px; transform:translateY(20px); background:red }';
	const root = document.createElement('div');
	root.className = 'static-overlay';
	root.style.cssText = 'position:absolute;inset:0;padding:17px';
	const canvas = document.createElement('canvas');
	canvas.style.display = 'block';
	root.append(canvas);
	document.head.append(rules);
	document.body.append(root);
	t.onTestFinished(() => {
		rules.remove();
		root.remove();
	});
	{
		using _capture = prepareFittedCanvases(root, 1, 'all');
		expect(getComputedStyle(canvas).translate).toBe('0px');
		expect(getComputedStyle(root, '::before').zIndex).toBe('1');
	}

	expect(getComputedStyle(root, '::before').position).toBe('static');
	expect(getComputedStyle(root, '::before').zIndex).toBe('auto');
	expect(root.getAnimations({subtree: true})).toHaveLength(0);
	expect(getComputedStyle(canvas).translate).toBe('none');
});

test('keeps viewport-attached backgrounds on transparent fill canvases', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;inset:0;width:320px;height:180px';
	const canvas = document.createElement('canvas');
	canvas.style.cssText =
		'position:absolute;left:42px;top:24px;background-image:none,linear-gradient(to right,red 90px,blue 90px)';
	root.append(canvas);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	for (const attachment of ['fixed', 'scroll, fixed', 'scroll']) {
		canvas.style.backgroundAttachment = attachment;
		using _capture = prepareFittedCanvases(root, 1, 'all');
		expect(getComputedStyle(canvas).translate).toBe(
			attachment === 'scroll' ? '0px' : 'none',
		);
	}
});

test('corrects a fill canvas without matching inline style selectors or replacing its bitmap', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;inset:0';
	const source = document.createElement('canvas');
	const rules = document.createElement('style');
	rules.textContent =
		'.offset-fill {position:absolute;left:17px;top:17px} .offset-fill[style]{visibility:hidden}';
	source.className = 'offset-fill';
	root.append(rules, source);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	{
		using _capture = prepareFittedCanvases(root, 1, 'all');
		expect(root.lastChild).toBe(source);
		expect(getComputedStyle(source).visibility).toBe('visible');
		expect(getComputedStyle(source).translate).toBe('0px');
	}

	expect(source.hasAttribute('style')).toBe(false);
	expect(source.getAnimations()).toHaveLength(0);
});

test('cleans up earlier fill canvases when a later placement is blocked', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;inset:0';
	const first = document.createElement('canvas');
	first.style.cssText = 'position:absolute;left:17px';
	const second = first.cloneNode(false) as HTMLCanvasElement;
	second.style.setProperty('translate', 'none', 'important');
	root.append(first, second);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	const authored = first.animate({opacity: [1, 0.5]}, {duration: 1000});
	authored.pause();
	expect(() => prepareFittedCanvases(root, 1, 'all')).toThrow(
		'Cannot position a fill canvas for capture',
	);
	expect(first.getAnimations()).toEqual([authored]);
	expect(authored.playState).toBe('paused');
	expect(second.getAnimations()).toHaveLength(0);
	expect(second.style.getPropertyPriority('translate')).toBe('important');
});

test('restores fitted canvases after native paint, cancellation and draw errors', async (t) => {
	if (!supportsNativeHtmlInCanvas()) {
		t.skip();
		return;
	}

	const ua = vi
		.spyOn(navigator, 'userAgent', 'get')
		.mockReturnValue('Chrome/159.0.0.0');
	t.onTestFinished(() => {
		ua.mockRestore();
	});
	const wrapper = document.createElement('div');
	const element = document.createElement('div');
	element.style.cssText = 'width:80px;height:100px';
	const canvas = document.createElement('canvas');
	canvas.width = 90;
	canvas.height = 160;
	canvas.style.cssText =
		'display:block;width:80px;height:100px;object-fit:cover';
	const original = canvas.getContext('2d')!;
	original.fillStyle = 'red';
	original.fillRect(0, 0, 90, 160);
	original.fillStyle = 'blue';
	original.fillRect(0, 0, 90, 20);
	element.appendChild(canvas);
	wrapper.appendChild(element);
	document.body.appendChild(wrapper);
	t.onTestFinished(() => wrapper.remove());
	const htmlInCanvasContext = setupHtmlInCanvas({
		wrapper,
		div: element,
		width: 80,
		height: 100,
		pixelDensity: 2,
	})!;
	t.onTestFinished(() =>
		teardownHtmlInCanvas({wrapper, div: element, htmlInCanvasContext}),
	);
	const capture = (signal: AbortSignal | null) =>
		drawWithHtmlInCanvas({
			element,
			htmlInCanvasContext,
			signal,
			scale: 2,
			scaledWidth: 160,
			scaledHeight: 200,
			transparent: true,
			timeoutInMilliseconds: null,
		});
	const restored = () => {
		expect(element.firstChild).toBe(canvas);
		expect(canvas.getContext('2d')).toBe(original);
		expect(Array.from(original.getImageData(4, 4, 1, 1).data)).toEqual([
			0, 0, 255, 255,
		]);
	};

	const controller = new AbortController();
	const pending = capture(controller.signal);
	const temporary = element.querySelector('canvas')!;
	expect(temporary).not.toBe(canvas);
	expect([temporary.width, temporary.height]).toEqual([160, 200]);
	controller.abort(new Error('cancel capture'));
	await expect(pending).rejects.toThrow('cancel capture');
	expect(temporary.width).toBe(0);
	restored();
	const output = await capture(null);
	expect(Array.from(output.getImageData(10, 10, 1, 1).data)).toEqual([
		255, 0, 0, 255,
	]);
	restored();
	const draw = vi
		.spyOn(htmlInCanvasContext.ctx, 'drawElementImage')
		.mockImplementationOnce(() => {
			throw new Error('draw failed');
		});
	t.onTestFinished(() => {
		draw.mockRestore();
	});
	await expect(capture(null)).rejects.toThrow('draw failed');
	restored();
});

test('leaves authored drawable canvases and their nested fitted children intact', (t) => {
	const root = document.createElement('div');
	const outer = document.createElement('canvas');
	outer.setAttribute('content', 'drawable');
	outer.style.cssText = 'width:90px;height:100px;object-fit:cover';
	const child = outer.cloneNode(false) as HTMLCanvasElement;
	child.removeAttribute('content');
	outer.appendChild(child);
	root.appendChild(outer);
	const layout = child.cloneNode(false) as HTMLCanvasElement & {
		layoutSubtree?: boolean;
	};
	layout.layoutSubtree = true;
	root.appendChild(layout);
	const leaf = child.cloneNode(false) as HTMLCanvasElement;
	leaf.style.position = 'relative';
	leaf.style.objectPosition = '0.25px 0px';
	root.appendChild(leaf);
	document.body.appendChild(root);
	t.onTestFinished(() => root.remove());
	{
		using _capture = prepareFittedCanvases(root, 1, 'all');
		expect(root.firstChild).toBe(outer);
		expect(outer.firstChild).toBe(child);
		expect(root.children[1]).toBe(layout);
		expect(root.lastChild).not.toBe(leaf);
	}

	expect(root.lastChild).toBe(leaf);
});

test('only replaces an intrinsic crop during reduced video capture', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;inset:0';
	const source = document.createElement('canvas');
	source.style.cssText =
		'display:block;width:200px;height:100px;object-fit:none';
	root.appendChild(source);
	document.body.appendChild(root);
	t.onTestFinished(() => root.remove());
	const getContext = vi.spyOn(source, 'getContext');
	t.onTestFinished(() => {
		getContext.mockRestore();
	});
	{
		using _capture = prepareFittedCanvases(root, 0.5, 'all');
		expect(root.firstChild).toBe(source);
		expect(getContext).not.toHaveBeenCalled();
	}

	source.className = Internals.OBJECTFIT_CONTAIN_CLASS_NAME;
	{
		using _capture = prepareFittedCanvases(root, 1, 'all');
		expect(root.firstChild).toBe(source);
	}

	let proxy: HTMLCanvasElement;
	{
		using _capture = prepareFittedCanvases(root, 0.5, 'video');
		proxy = root.querySelector('canvas')!;
		expect(proxy).not.toBe(source);
		expect([proxy.width, proxy.height]).toEqual([100, 50]);
	}

	expect(root.firstChild).toBe(source);
	expect([source.width, source.height]).toEqual([300, 150]);
	expect([proxy.width, proxy.height]).toEqual([0, 0]);
});

test('downsamples intrinsic-size video below positioned overlays at half scale', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;inset:0';
	const title = document.createElement('div');
	title.style.cssText = 'position:absolute;inset:0;background:white';
	const video = document.createElement('canvas');
	video.className = Internals.OBJECTFIT_CONTAIN_CLASS_NAME;
	video.style.cssText = 'display:block;width:300px;height:150px';
	root.append(title, video);
	document.body.appendChild(root);
	t.onTestFinished(() => root.remove());
	{
		using _capture = prepareFittedCanvases(root, 0.5, 'video');
		const proxy = root.querySelector('canvas')!;
		expect(proxy.width).toBe(150);
		expect(proxy.height).toBe(75);
		expect(getComputedStyle(proxy).translate).toBe('none');
	}

	expect(root.lastChild).toBe(video);
});

const makeVideoRow = () => {
	const row = document.createElement('div');
	row.style.cssText = 'position:fixed;inset:0;width:400px';
	const video = document.createElement('canvas');
	video.className = Internals.OBJECTFIT_CONTAIN_CLASS_NAME;
	video.style.cssText = 'display:block;width:150px;height:75px';
	row.append(video);
	document.body.append(row);
	return {row, video};
};

for (const depth of [0, 1, 2])
	test(`video fitting preserves fractional flex growth through ${depth} display contents wrappers`, (t) => {
		const {row, video} = makeVideoRow();
		t.onTestFinished(() => row.remove());
		row.style.display = 'flex';
		const sibling = document.createElement('div');
		let parent = row;
		for (let level = 0; level < depth; level++) {
			const wrapper = document.createElement('div');
			wrapper.style.display = 'contents';
			parent.append(wrapper);
			parent = wrapper;
		}

		parent.append(sibling);
		for (const item of [video, sibling])
			item.style.cssText =
				'width:100px;min-width:0;height:75px;flex:0.25 1 100px';
		expect(sibling.getBoundingClientRect().width).toBe(150);
		expect(() => prepareFittedCanvases(row, 1, 'video')).toThrow(
			'Fitting a canvas changed the capture layout',
		);
		expect(row.firstChild).toBe(video);
		expect(sibling.getBoundingClientRect().width).toBe(150);
	});

test('video fitting positions a retained off-origin animated canvas and restores its style', (t) => {
	const {row, video} = makeVideoRow();
	t.onTestFinished(() => row.remove());
	Object.assign(video.style, {
		position: 'absolute',
		left: '100px',
		objectFit: 'contain',
	});
	const animation = video.animate(
		[{backgroundColor: 'black'}, {backgroundColor: 'white'}],
		1000,
	);
	animation.pause();
	animation.currentTime = 500;
	const before = getComputedStyle(video).backgroundColor;
	{
		using _capture = prepareFittedCanvases(row, 1, 'video');
		expect(row.firstChild).toBe(video);
		expect(video.style.translate).toBe('0px');
		expect(video.style.getPropertyPriority('translate')).toBe('important');
		expect(getComputedStyle(video).backgroundColor).toBe(before);
	}

	expect(video.style.translate).toBe('');
	expect(video.getAnimations()).toContain(animation);
});

test('video fitting preserves a paused opacity animation', (t) => {
	const {row, video} = makeVideoRow();
	t.onTestFinished(() => row.remove());
	const animation = video.animate([{opacity: 0}, {opacity: 1}], 1000);
	animation.pause();
	animation.currentTime = 500;
	{
		using _capture = prepareFittedCanvases(row, 1, 'video');
		expect(getComputedStyle(row.querySelector('canvas')!).opacity).toBe('0.5');
		expect(row.firstChild).toBe(video);
	}

	expect(video.getAnimations()).toContain(animation);
});

for (const [parentZoom, zoom] of [
	[1, 2],
	[2, 1],
	[1.25, 1.6],
	[1, 1.5],
])
	test(`video fitting preserves detail at parent zoom ${parentZoom} and canvas zoom ${zoom}`, (t) => {
		const {row, video} = makeVideoRow();
		t.onTestFinished(() => row.remove());
		row.style.zoom = String(parentZoom);
		video.style.zoom = String(zoom);
		{
			using _capture = prepareFittedCanvases(row, 1, 'video');
			const fitted = row.querySelector('canvas')!;
			expect(fitted.width).toBe(Math.ceil(150 * parentZoom * zoom));
			expect(fitted.height).toBe(Math.ceil(75 * parentZoom * zoom));
			if (parentZoom * zoom === 2) expect(fitted).toBe(video);
		}

		expect(row.firstChild).toBe(video);
	});

test('fitting preserves flex shrink and sibling positions during capture', (t) => {
	const row = document.createElement('div');
	row.style.cssText = 'display:flex;width:200px';
	const source = document.createElement('canvas');
	source.style.cssText =
		'position:relative;width:200px;height:100px;min-width:0;object-fit:cover';
	const sibling = document.createElement('div');
	sibling.style.cssText = 'width:200px;min-width:0';
	row.append(source, sibling);
	document.body.appendChild(row);
	t.onTestFinished(() => row.remove());
	{
		using _retained = prepareFittedCanvases(row, 1, 'all');
		expect(row.firstChild).toBe(source);
		expect(sibling.getBoundingClientRect().width).toBe(100);
	}

	source.style.objectPosition = '0.25px 0px';
	const before = sibling.getBoundingClientRect();
	expect(before.width).toBe(100);
	using _capture = prepareFittedCanvases(row, 1, 'all');
	expect(row.firstChild).not.toBe(source);
	expect(sibling.getBoundingClientRect().toJSON()).toEqual(before.toJSON());
});

test('snaps fitted pixels before fractional translations on the canvas and its parent', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;top:0;left:0';
	const source = document.createElement('canvas');
	source.width = 90;
	source.height = 160;
	source.style.cssText =
		'display:block;width:160px;height:200px;object-fit:cover';
	const ctx = source.getContext('2d')!;
	for (let y = 0; y < 160; y += 2) ctx.fillRect(0, y, 90, 1);
	root.appendChild(source);
	document.body.appendChild(root);
	t.onTestFinished(() => root.remove());
	const capture = () => {
		using _capture = prepareFittedCanvases(root, 1, 'all');
		return root.querySelector('canvas')!.toDataURL();
	};

	const reference = capture();
	for (const node of [source, root]) {
		node.style.transform = 'translateY(0.5px)';
		const result = capture();
		expect(node.style.transform).toBe('translateY(0.5px)');
		expect(result === reference).toBe(true);
		node.style.transform = '';
		node.style.translate = '0px 0.5px';
		expect(capture() === reference).toBe(true);
		expect(node.style.translate).toBe('0px 0.5px');
		node.style.translate = '';
	}
});

test.for([false, true])(
	'preserves inline overlay order and shrink-to-fit layout, intrinsic=%s',
	async (intrinsic, t) => {
		if (
			!supportsNativeHtmlInCanvas() ||
			!/Chrom(?:e|ium)\/15[89]\./.test(navigator.userAgent)
		) {
			t.skip();
			return;
		}

		const composition = {
			...portraitCanvasFit,
			width: 240,
			height: 180,
			component: () => (
				<div
					style={{
						background: 'white',
						width: 240,
						height: 180,
						paddingLeft: 12,
					}}
				>
					<div
						style={{
							display: 'inline-block',
							background: 'orange',
							verticalAlign: 'top',
						}}
					>
						<canvas
							ref={(node) => {
								if (node) {
									const ctx = node.getContext('2d')!;
									ctx.fillStyle = 'red';
									ctx.fillRect(0, 0, 90, 160);
								}
							}}
							width={90}
							height={160}
							style={{
								position: intrinsic ? 'relative' : 'static',
								display: intrinsic ? 'block' : 'inline-block',
								width: intrinsic ? '50%' : 120,
								height: 160,
								verticalAlign: 'top',
								objectFit: 'contain',
							}}
						/>
						{intrinsic ? null : (
							<span
								style={{
									display: 'inline-block',
									verticalAlign: 'top',
									width: 70,
									height: 80,
									background: 'green',
									marginLeft: -70,
								}}
							/>
						)}
					</div>
					<span
						style={{
							display: 'inline-block',
							verticalAlign: 'top',
							width: 20,
							height: 160,
							background: 'blue',
						}}
					/>
				</div>
			),
		};
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: true,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('restores the original canvas before falling back on intrinsic reflow', (t) => {
	const root = document.createElement('div');
	const parent = document.createElement('div');
	parent.style.display = 'inline-block';
	const canvas = document.createElement('canvas');
	canvas.width = 90;
	canvas.height = 160;
	canvas.style.cssText =
		'display:block;width:50%;height:160px;object-fit:contain';
	parent.appendChild(canvas);
	root.appendChild(parent);
	document.body.appendChild(root);
	t.onTestFinished(() => root.remove());
	expect(parent.getBoundingClientRect().width).toBe(90);
	{
		using _retained = prepareFittedCanvases(root, 1, 'all');
		expect(parent.firstChild).toBe(canvas);
		expect(parent.getBoundingClientRect().width).toBe(90);
	}

	canvas.style.objectPosition = '0px 0.25px';
	expect(() => prepareFittedCanvases(root, 1, 'all')).toThrow(
		'Fitting a canvas changed the capture layout',
	);
	expect(parent.firstChild).toBe(canvas);
	expect(parent.getBoundingClientRect().width).toBe(90);
	expect(canvas.getBoundingClientRect().width).toBe(45);
});

test.for([false, true])(
	'preserves single pixel stripes during native canvas magnification, ancestor=%s',
	async (ancestor, t) => {
		if (
			!supportsNativeHtmlInCanvas() ||
			!/Chrom(?:e|ium)\/15[89]\./.test(navigator.userAgent)
		) {
			t.skip();
			return;
		}

		const transform = {transform: 'scale(2)', transformOrigin: '0 0'};
		const composition = {
			...portraitCanvasFit,
			width: 320,
			height: 400,
			component: () => (
				<div style={{width: 160, height: 200, ...(ancestor ? transform : {})}}>
					<canvas
						ref={(node) => {
							if (!node) return;
							const ctx = node.getContext('2d')!;
							ctx.fillStyle = 'white';
							ctx.fillRect(0, 0, 320, 400);
							ctx.fillStyle = 'black';
							for (let i = 0; i < 320; i += 2) ctx.fillRect(i, 0, 1, 400);
						}}
						width={320}
						height={400}
						style={{
							display: 'block',
							width: 160,
							height: 200,
							objectFit: 'contain',
							...(ancestor ? {} : transform),
						}}
					/>
				</div>
			),
		};
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const draw = vi.spyOn(
			CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
				drawElementImage: () => void;
			},
			'drawElementImage',
		);
		t.onTestFinished(() => {
			draw.mockRestore();
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: true,
			})
		).blob({format: 'png'});
		expect(draw).toHaveBeenCalledOnce();
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for(['auto auto', '145px 155px'])(
	'keeps adjacent grid items in their original tracks when fitting a stretched canvas with %s',
	async (columns, t) => {
		if (
			!supportsNativeHtmlInCanvas() ||
			!/Chrom(?:e|ium)\/15[89]\./.test(navigator.userAgent)
		) {
			t.skip();
			return;
		}

		const composition = {
			...portraitCanvasFit,
			width: 300,
			height: 160,
			component: () => (
				<div
					style={{
						display: 'grid',
						gridTemplateColumns: columns,
						width: 300,
						height: 160,
						background: 'white',
					}}
				>
					<canvas
						ref={(node) => {
							if (!node) return;
							const ctx = node.getContext('2d')!;
							ctx.fillStyle = 'red';
							ctx.fillRect(0, 0, 90, 160);
						}}
						width={90}
						height={160}
						style={{
							height: 160,
							justifySelf: 'stretch',
							position: 'relative',
							objectFit: 'contain',
						}}
					/>
					<div style={{width: 100, height: 160, background: 'blue'}} />
				</div>
			),
		};
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const draw = vi.spyOn(
			CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
				drawElementImage: () => void;
			},
			'drawElementImage',
		);
		t.onTestFinished(() => {
			draw.mockRestore();
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: true,
			})
		).blob({format: 'png'});
		expect(draw).toHaveBeenCalledTimes(columns === 'auto auto' ? 0 : 1);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for([
	[100000, 32, 1],
	[32, 100000, 1],
	[2500, 2000, 2],
	[100000, 100000, 1],
])(
	'rejects oversized fitted canvas before allocation %j',
	([width, height, scale], t) => {
		const root = document.createElement('div');
		root.style.cssText =
			'position:relative;overflow:hidden;width:320px;height:180px';
		const first = document.createElement('canvas');
		first.style.cssText =
			'position:absolute;object-fit:contain;width:80px;height:40px';
		const oversized = first.cloneNode(false) as HTMLCanvasElement;
		oversized.style.width = width + 'px';
		oversized.style.height = height + 'px';
		root.append(first, oversized);
		document.body.appendChild(root);
		t.onTestFinished(() => root.remove());
		const clone = vi.spyOn(oversized, 'cloneNode').mockImplementation(() => {
			throw new Error('Unexpected proxy allocation');
		});
		t.onTestFinished(() => {
			clone.mockRestore();
		});
		expect(() => prepareFittedCanvases(root, scale, 'all')).toThrow(
			'Fitted canvas exceeds the capture size limit',
		);
		expect(clone).not.toHaveBeenCalled();
		expect(root.firstChild).toBe(first);
		expect(root.lastChild).toBe(oversized);
	},
);

test.for([
	['webgl', 80, 100, 'contain'],
	['webgl2', 40, 100, 'contain'],
	['webgl', 80, 200, 'contain'],
	['webgl', 120, 100, 'cover'],
	['webgl', 60, 50, 'cover'],
	['webgl2', 160, 200, 'scale-down'],
] as const)(
	'retains %s canvas %ix%i with %s across native captures',
	async ([backend, columns, rows, fit], t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const ua = vi
			.spyOn(navigator, 'userAgent', 'get')
			.mockReturnValue('Chrome/159.0.0.0');
		t.onTestFinished(() => {
			ua.mockRestore();
		});
		const reference = await captureNativeReference({
			...portraitCanvasFit,
			width: 100,
			height: 100,
			component: () => (
				<div style={{position: 'relative', width: 100, height: 100}}>
					<canvas
						ref={(node) => {
							if (!node) return;
							const ctx = node.getContext('2d')!;
							ctx.fillStyle = 'red';
							ctx.fillRect(0, 0, columns / 2, rows);
							ctx.fillStyle = 'blue';
							ctx.fillRect(columns / 2, 0, columns / 2, rows);
						}}
						width={columns}
						height={rows}
						style={{
							position: 'absolute',
							left: 10,
							width: 80,
							height: 100,
							objectFit: fit,
						}}
					/>
				</div>
			),
		});
		const wrapper = document.createElement('div');
		const element = document.createElement('div');
		element.style.cssText = 'position:relative;width:100px;height:100px';
		const canvas = document.createElement('canvas');
		canvas.width = columns;
		canvas.height = rows;
		canvas.style.cssText =
			'position:absolute;left:10px;width:80px;height:100px;object-fit:' + fit;
		element.appendChild(canvas);
		wrapper.appendChild(element);
		document.body.appendChild(wrapper);
		t.onTestFinished(() => wrapper.remove());
		const htmlInCanvasContext = setupHtmlInCanvas({
			wrapper,
			div: element,
			width: 100,
			height: 100,
			pixelDensity: 1,
		})!;
		t.onTestFinished(() =>
			teardownHtmlInCanvas({wrapper, div: element, htmlInCanvasContext}),
		);
		const gl = canvas.getContext(backend) as WebGLRenderingContext | null;
		if (!gl) {
			t.skip();
			return;
		}

		expect(gl.getContextAttributes()?.preserveDrawingBuffer).toBe(false);
		gl.clearColor(1, 0, 0, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(columns / 2, 0, columns / 2, rows);
		gl.clearColor(0, 0, 1, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.disable(gl.SCISSOR_TEST);
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
		);
		const originalTranslate = canvas.style.translate;
		for (let frame = 0; frame < 2; frame++) {
			if (frame === 1 && columns === 80 && rows === 100)
				canvas.style.objectPosition = '0% 0%';
			const pending = drawWithHtmlInCanvas({
				element,
				htmlInCanvasContext,
				signal: null,
				scale: 1,
				scaledWidth: 100,
				scaledHeight: 100,
				transparent: true,
				timeoutInMilliseconds: null,
			});
			const during = element.firstChild;
			const output = await pending;
			expect(during === canvas).toBe(true);
			expect(canvas.style.translate).toBe(originalTranslate);
			const actual = await output.canvas.convertToBlob();
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
			).toBe(0);
		}

		expect(element.firstChild).toBe(canvas);
	},
);

test('keeps a hard edge when enlarging pixelated content in an aligned box', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;top:0;left:0';
	const canvas = document.createElement('canvas');
	canvas.width = 20;
	canvas.height = 50;
	canvas.style.cssText =
		'position:absolute;left:10px;width:80px;height:100px;object-fit:contain;image-rendering:pixelated';
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'red';
	ctx.fillRect(0, 0, 10, 50);
	ctx.fillStyle = 'blue';
	ctx.fillRect(10, 0, 10, 50);
	root.append(canvas);
	document.body.appendChild(root);
	t.onTestFinished(() => root.remove());
	{
		using _capture = prepareFittedCanvases(root, 1, 'all');
		const fitted = root.querySelector('canvas')!;
		expect(fitted).not.toBe(canvas);
		expect(
			Array.from(fitted.getContext('2d')!.getImageData(39, 50, 2, 1).data),
		).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
	}

	expect(root.firstChild).toBe(canvas);
});

test.runIf(HtmlInCanvas.isNestingSupported())(
	'keeps nested canvas paintable during hidden backface fallback',
	async () => {
		const Component = () => {
			const frame = useCurrentFrame();
			return (
				<>
					<div
						style={{
							position: 'absolute',
							backfaceVisibility: frame === 1 ? 'hidden' : 'visible',
						}}
					/>
					<HtmlInCanvas width={32} height={32}>
						<div
							style={{
								width: 32,
								height: 32,
								backgroundColor: ['blue', 'red', 'lime'][frame],
							}}
						/>
					</HtmlInCanvas>
				</>
			);
		};

		const frames = await renderFramesOnWeb({
			licenseKey: 'free-license',
			allowHtmlInCanvas: true,
			frames: [0, 1, 2],
			composition: {
				component: Component,
				id: 'nested-backface',
				width: 32,
				height: 32,
				fps: 30,
				durationInFrames: 3,
			},
		});
		for (const [i, frame] of frames.entries()) {
			const pixels = (await frame.canvas())
				.getContext('2d')!
				.getImageData(0, 0, 32, 32).data;
			const color = [
				[0, 0, 255, 255],
				[255, 0, 0, 255],
				[0, 255, 0, 255],
			][i];
			expect(Array.from(pixels.slice(0, 4)), 'frame ' + i).toEqual(color);
			expect(pixels.every((value, index) => value === color[index % 4])).toBe(
				true,
			);
		}
	},
);

// The DOM composer covers the filter variants. Here the regression is
// switching between native capture and fallback as a panel becomes visible.
test.for(
	nativeBackdropCases.filter(
		({mode}) => mode === 'visibility' || mode === 'cardRounded',
	),
)(
	'matches the browser for $mode with HTML-in-Canvas enabled',
	async ({mode, composition}, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const draw = spyOnNativeDraw();
		t.onTestFinished(() => {
			draw.mockRestore();
		});
		for (const frame of mode === 'visibility' ? [0, 1] : [1]) {
			const reference = await captureNativeReference(composition, frame, {
				omitBackground: false,
			});
			draw.mockClear();
			const actual = await (
				await renderStillOnWeb({
					composition,
					frame,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: true,
				})
			).blob({format: 'png'});
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
			).toBe(0);
			expect(draw).toHaveBeenCalledTimes(
				mode === 'visibility' && frame === 0 ? 1 : 0,
			);
		}
	},
);

test('keeps native capture when another panel needs a filter chain', async (t) => {
	if (!supportsNativeHtmlInCanvas()) {
		t.skip();
		return;
	}

	const draw = spyOnNativeDraw();
	t.onTestFinished(() => {
		draw.mockRestore();
	});
	const scene = nativeBackdropCases[0].composition;
	const Card = scene.component;
	await renderStillOnWeb({
		composition: {
			...scene,
			component: () => (
				<>
					<Card />
					<div
						style={{
							position: 'absolute',
							inset: 12,
							backdropFilter: 'blur(4px) saturate(2)',
						}}
					/>
				</>
			),
		},
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: true,
	});
	expect(draw).toHaveBeenCalledTimes(1);
});

test.for([1, 2, 4, 5])(
	'preserves rounded canvas pixels and stacking with a blur panel at frame %i',
	async (frame, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const reference = await captureNativeReference(canvasBackdrop, frame, {
			omitBackground: false,
		});
		const draw = spyOnNativeDraw();
		t.onTestFinished(() => {
			draw.mockRestore();
		});
		const actual = await (
			await renderStillOnWeb({
				composition: canvasBackdrop,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: true,
			})
		).blob({format: 'png'});
		expect(draw).toHaveBeenCalledTimes(frame < 3 ? 1 : 0);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for(['canvas', 'div', 'div with failed native draw'])(
	'retries native capture over a %s when the blur image is blocked',
	async (background, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const prototype =
			CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
				drawElementImage: (element: HTMLElement) => void;
			};
		const original = prototype.drawElementImage;
		const visibility: string[] = [];
		const animations: number[] = [];
		const draw = spyOnNativeDraw().mockImplementation(function (
			this: CanvasRenderingContext2D,
			...args
		) {
			const [element] = args;
			if (background === 'div with failed native draw')
				throw new Error('Native draw failed');
			if (background === 'div') return original.apply(this, args);
			const panel = element.firstElementChild!.lastElementChild!;
			visibility.push(getComputedStyle(panel).visibility);
			animations.push(element.getAnimations({subtree: true}).length);
			return original.apply(this, args);
		});
		const {decode} = HTMLImageElement.prototype;
		const blocked = vi
			.spyOn(HTMLImageElement.prototype, 'decode')
			.mockImplementation(async function (this: HTMLImageElement) {
				if (this.src.startsWith('data:image/svg+xml,'))
					throw new Error('Blocked SVG');
				await decode.call(this);
			});
		t.onTestFinished(() => {
			draw.mockRestore();
			blocked.mockRestore();
		});
		const options = {
			composition:
				background === 'canvas'
					? canvasBackdrop
					: nativeBackdropCases.find(({mode}) => mode === 'cardRounded')!
							.composition,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license' as const,
		};
		const result = await renderStillOnWeb({
			...options,
			allowHtmlInCanvas: true,
		});
		expect(blocked).toHaveBeenCalled();
		if (background !== 'canvas') {
			if (background === 'div with failed native draw') {
				expect(blocked).toHaveBeenCalledOnce();
				const expected = await renderStillOnWeb({
					...options,
					allowHtmlInCanvas: false,
				});
				expect(
					(
						await compareNativePixels(
							await expected.blob({format: 'png'}),
							await result.blob({format: 'png'}),
						)
					).mismatchedPixels,
				).toBe(0);
			}

			expect(draw).toHaveBeenCalledOnce();
			return;
		}

		expect(visibility).toEqual(['hidden', 'visible']);
		expect(animations).toEqual([2, 0]);
	},
);

test('restores the blur panel before falling back after a failed native draw', async (t) => {
	if (!supportsNativeHtmlInCanvas()) {
		t.skip();
		return;
	}

	const draw = spyOnNativeDraw();
	let hidden = false;
	const animations: Animation[] = [];
	draw.mockImplementationOnce((element) => {
		const panel = element.firstElementChild!.lastElementChild!;
		hidden = getComputedStyle(panel).visibility === 'hidden';
		animations.push(...element.getAnimations({subtree: true}));
		throw new Error('Intentional capture failure');
	});
	t.onTestFinished(() => {
		draw.mockRestore();
	});
	const options = {
		composition: canvasBackdrop,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license' as const,
	};
	const actual = await (
		await renderStillOnWeb({...options, allowHtmlInCanvas: true})
	).blob({format: 'png'});
	expect(hidden).toBe(true);
	expect(animations.map((animation) => animation.playState)).toEqual([
		'idle',
		'idle',
	]);
	const expected = await (
		await renderStillOnWeb({...options, allowHtmlInCanvas: false})
	).blob({format: 'png'});
	expect((await compareNativePixels(expected, actual)).mismatchedPixels).toBe(
		0,
	);
});

test.for([
	'transparent',
	'panel',
	'ancestor',
	'zoom',
	'parent-zoom',
	'clip',
	'ancestor-clip',
	'will-change-opacity',
	'will-change-filter',
	'blend',
	'clipped',
])('keeps native blur with %s', async (mode, t) => {
	if (!supportsNativeHtmlInCanvas()) {
		t.skip();
		return;
	}

	const draw = spyOnNativeDraw();
	t.onTestFinished(() => {
		draw.mockRestore();
	});
	const motion = {
		offsetPath: 'path("M 80 80 L 90 80")',
		offsetRotate: '90deg',
	};
	const composition = {
		id: 'blur-constraint',
		width: 160,
		height: 160,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div
				style={{
					position: 'absolute',
					inset: 0,
					clip:
						mode === 'ancestor-clip' ? 'rect(0px, 30px, 60px, 0px)' : undefined,
					willChange:
						mode === 'will-change-opacity'
							? 'opacity'
							: mode === 'will-change-filter'
								? 'filter'
								: undefined,
					zoom: mode === 'parent-zoom' ? 2 : 1,
					overflow: mode === 'clipped' ? 'hidden' : 'visible',
					border: mode === 'clipped' ? '10px solid black' : 'none',
					backgroundColor: mode === 'transparent' ? 'transparent' : 'white',
					...(mode === 'ancestor' ? motion : {}),
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: mode === 'clipped' ? -5 : 10,
						top: 10,
						width: 30,
						height: 60,
						backgroundColor: 'red',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: mode === 'clipped' ? -5 : 10,
						top: 10,
						width: 60,
						height: 60,
						borderRadius:
							mode.startsWith('will-change') || mode === 'ancestor-clip'
								? 0
								: 8,
						clip: mode === 'clip' ? 'rect(0px, 30px, 60px, 0px)' : undefined,
						zoom: mode === 'zoom' ? 2 : 1,
						backdropFilter: 'blur(6px)',
						...(mode === 'panel' ? motion : {}),
					}}
				>
					{mode === 'blend' ? (
						<div
							style={{
								width: 30,
								height: 30,
								background: 'blue',
								mixBlendMode: 'multiply',
							}}
						/>
					) : null}
				</div>
			</div>
		),
	};
	await renderStillOnWeb({
		composition,
		frame: 0,
		transparent: true,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: true,
	});
	expect(draw).toHaveBeenCalledOnce();
});

test('keeps an overlay inside the padding-box clip of its stage', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;inset:0;width:160px;height:160px';
	const stage = document.createElement('div');
	stage.style.cssText =
		'position:absolute;inset:0;background:white;overflow:hidden';
	const source = document.createElement('canvas');
	source.style.position = 'absolute';
	const panel = document.createElement('div');
	panel.style.cssText =
		'position:absolute;width:60px;height:60px;left:5px;top:10px;border-radius:8px;backdrop-filter:blur(6px)';
	stage.append(source, panel);
	root.append(stage);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	expect(getCapturePlan(root, 1)?.overlay).toBeTypeOf('function');
	// Simulate classic scrollbar gutters even on overlay-scrollbar hosts.
	stage.style.overflow = 'scroll';
	panel.style.left = '95px';
	const width = vi.spyOn(stage, 'clientWidth', 'get').mockReturnValue(145);
	expect(getCapturePlan(root, 1)).toBeNull();
	width.mockRestore();
	stage.style.overflow = 'hidden';
	panel.style.left = '5px';
	panel.style.top = '95px';
	const height = vi.spyOn(stage, 'clientHeight', 'get').mockReturnValue(145);
	expect(getCapturePlan(root, 1)).toBeNull();
	height.mockRestore();
	panel.style.top = '10px';
	stage.style.border = '10px solid black';
	panel.style.left = '-5px';
	expect(getCapturePlan(root, 1)).toBeNull();
});

for (const mode of ['panel', 'zero-height', 'zero-width']) {
	test('keeps native overflow clipping for blur inside ' + mode, (t) => {
		const root = document.createElement('div');
		root.style.cssText = 'position:absolute;inset:0;width:160px;height:160px';
		const stage = document.createElement('div');
		stage.style.cssText =
			'position:relative;width:80px;height:80px;overflow:hidden';
		const panel = document.createElement('div');
		panel.style.cssText = 'width:60px;height:60px;backdrop-filter:blur(6px)';
		const child = document.createElement('div');
		child.style.cssText = 'width:100px;height:100px;background:red';
		panel.append(child);
		stage.append(panel);
		root.append(stage);
		document.body.append(root);
		t.onTestFinished(() => root.remove());
		expect(getCapturePlan(root, 1)).not.toBeNull();
		if (mode === 'panel') {
			for (const overflow of ['clip', 'scroll', 'auto', 'visible clip']) {
				panel.style.overflow = overflow;
				expect(getCapturePlan(root, 1)).toBeNull();
			}
		} else {
			stage.style[mode === 'zero-height' ? 'height' : 'width'] = '0px';
			expect(getCapturePlan(root, 1)).toBeNull();
		}
	});
}

test('retains native blur when containment or positioning changes the clip chain', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;inset:0;width:160px;height:160px';
	const stage = document.createElement('div');
	stage.style.cssText = 'width:80px;height:80px;overflow:hidden';
	const panel = document.createElement('div');
	panel.style.cssText = 'width:60px;height:60px;backdrop-filter:blur(6px)';
	const child = document.createElement('div');
	child.style.cssText = 'width:100px;height:100px;background:red';
	panel.append(child);
	stage.append(panel);
	root.append(stage);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	expect(getCapturePlan(root, 1)).not.toBeNull();
	for (const contain of ['paint', 'content', 'strict', 'layout paint']) {
		panel.style.contain = contain;
		expect(getCapturePlan(root, 1)).toBeNull();
	}

	panel.style.contain = 'none';
	panel.style.left = '45px';
	for (const position of ['fixed', 'absolute']) {
		panel.style.position = position;
		expect(getCapturePlan(root, 1)).toBeNull();
	}

	stage.style.position = 'relative';
	expect(getCapturePlan(root, 1)).not.toBeNull();
});

test('keeps the gutter between fragmented backdrop panels unpainted', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;inset:0;width:320px;height:180px';
	const columns = document.createElement('div');
	columns.style.cssText =
		'columns:2;column-gap:20px;column-fill:auto;height:80px;width:220px';
	const panel = document.createElement('div');
	panel.style.cssText =
		'height:60px;backdrop-filter:blur(6px);background:rgba(255,255,255,0.4)';
	columns.append(panel);
	root.append(columns);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	expect(panel.getClientRects()).toHaveLength(1);
	expect(getCapturePlan(root, 1)).not.toBeNull();
	panel.style.height = '120px';
	expect(panel.getClientRects()).toHaveLength(2);
	expect(getCapturePlan(root, 1)).toBeNull();
});

test('keeps rectangular backdrop blur inside native overflow clips', (t) => {
	const root = document.createElement('div');
	root.style.cssText = 'position:absolute;inset:0;width:160px;height:160px';
	const stage = document.createElement('div');
	stage.style.cssText = 'position:absolute;width:80px;height:80px';
	const panel = document.createElement('div');
	panel.style.cssText =
		'position:absolute;width:60px;height:60px;left:45px;top:10px;backdrop-filter:blur(6px)';
	stage.append(panel);
	root.append(stage);
	document.body.append(root);
	t.onTestFinished(() => root.remove());
	for (const overflow of ['visible', 'hidden']) {
		stage.style.overflow = overflow;
		expect(getCapturePlan(root, 1)).not.toBeNull();
	}

	for (const overflow of [
		'clip',
		'scroll',
		'auto',
		'hidden visible',
		'visible clip',
	]) {
		stage.style.overflow = overflow;
		expect(getCapturePlan(root, 1)).toBeNull();
	}

	stage.style.overflow = 'hidden';
	stage.style.border = '10px solid black';
	panel.style.left = '-5px';
	expect(getCapturePlan(root, 1)).toBeNull();
	stage.style.border = 'none';
	stage.style.padding = '10px';
	stage.style.backgroundClip = 'content-box';
	expect(getCapturePlan(root, 1)).toBeNull();
});
