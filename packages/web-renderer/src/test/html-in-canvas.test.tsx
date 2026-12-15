import {Player, type PlayerRef} from '@remotion/player';
import {createRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {HtmlInCanvas, Internals} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {createScaffold} from '../create-scaffold';
import {prepareFittedCanvases} from '../drawing/prepare-fitted-canvases';
import {
	drawWithHtmlInCanvas,
	setupHtmlInCanvas,
	supportsNativeHtmlInCanvas,
	teardownHtmlInCanvas,
} from '../html-in-canvas';
import {makeInternalState} from '../internal-state';
import {renderMediaOnWeb} from '../render-media-on-web';
import {renderStillOnWeb} from '../render-still-on-web';
import {createLayer, type HtmlInCanvasLayerOutcome} from '../take-screenshot';
import {backgroundColor} from './fixtures/background-color';
import '../symbol-dispose';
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
import {portraitCanvasFit} from './fixtures/object-position';
import {
	sceneAColor,
	sceneBColor,
	transitionHtmlInCanvasFrames,
} from './fixtures/transition-html-in-canvas-frames';
import {captureNativeReference, compareNativePixels} from './native-reference';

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
				const wrapper = visibleCanvas().parentElement!;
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
				// The original still failure was intermittent; each capture mounts anew.
				for (let attempt = 0; attempt < 6; attempt++) {
					const still = await renderStillOnWeb({...options, frame: 0});
					expect(
						countDifferentPixels(
							readPixels(await still.canvas(), width, height),
							preview,
						),
						`still ${attempt}`,
					).toBe(0);
				}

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

test.for([0, 1])(
	'captures fitted portrait canvases through native paint at frame %i',
	async (frame, t) => {
		if (
			!supportsNativeHtmlInCanvas() ||
			!/Chrom(?:e|ium)\/15[89]\./.test(navigator.userAgent)
		) {
			t.skip();
			return;
		}

		const reference = await captureNativeReference(portraitCanvasFit, frame, {
			omitBackground: false,
		});
		const call = vi.spyOn(
			CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
				drawElementImage: () => void;
			},
			'drawElementImage',
		);
		t.onTestFinished(() => {
			call.mockRestore();
		});
		const actual = await (
			await renderStillOnWeb({
				composition: portraitCanvasFit,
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
		using _capture = prepareFittedCanvases(root, 1);
		expect(root.firstChild).toBe(outer);
		expect(outer.firstChild).toBe(child);
		expect(root.children[1]).toBe(layout);
		expect(root.lastChild).not.toBe(leaf);
	}

	expect(root.lastChild).toBe(leaf);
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
		using _retained = prepareFittedCanvases(row, 1);
		expect(row.firstChild).toBe(source);
		expect(sibling.getBoundingClientRect().width).toBe(100);
	}

	source.style.objectPosition = '0.25px 0px';
	const before = sibling.getBoundingClientRect();
	expect(before.width).toBe(100);
	using _capture = prepareFittedCanvases(row, 1);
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
		using _capture = prepareFittedCanvases(root, 1);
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
		using _retained = prepareFittedCanvases(root, 1);
		expect(parent.firstChild).toBe(canvas);
		expect(parent.getBoundingClientRect().width).toBe(90);
	}

	canvas.style.objectPosition = '0px 0.25px';
	expect(() => prepareFittedCanvases(root, 1)).toThrow(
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
		expect(() => prepareFittedCanvases(root, scale)).toThrow(
			'Fitted canvas exceeds the capture size limit',
		);
		expect(clone).not.toHaveBeenCalled();
		expect(root.firstChild).toBe(first);
		expect(root.lastChild).toBe(oversized);
	},
);

test.for([
	['webgl', 80, 100, 'contain'],
	['webgl2', 80, 100, 'contain'],
	['webgl', 40, 100, 'contain'],
	['webgl2', 40, 100, 'contain'],
	['webgl', 80, 200, 'contain'],
	['webgl2', 20, 50, 'contain'],
	['webgl', 120, 100, 'cover'],
	['webgl2', 240, 200, 'cover'],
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
		using _capture = prepareFittedCanvases(root, 1);
		const fitted = root.querySelector('canvas')!;
		expect(fitted).not.toBe(canvas);
		expect(
			Array.from(fitted.getContext('2d')!.getImageData(39, 50, 2, 1).data),
		).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
	}

	expect(root.firstChild).toBe(canvas);
});
