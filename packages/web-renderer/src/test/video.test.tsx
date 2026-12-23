import {invert} from '@remotion/effects/invert';
import {Video} from '@remotion/media';
import {TransitionSeries, linearTiming} from '@remotion/transitions';
import {Input} from 'mediabunny';
import {createPortal} from 'react-dom';
import {AbsoluteFill, HtmlInCanvas, Internals, staticFile} from 'remotion';
import type {MockInstance} from 'vitest';
import {expect, test, vi} from 'vitest';
import {supportsNativeHtmlInCanvas} from '../html-in-canvas';
import {renderStillOnWeb} from '../render-still-on-web';
import {halves} from './fixtures/transition-html-in-canvas-frames';
import '../symbol-dispose';
import {compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('can extract a video frame', async (t) => {
	if (t.task.file.projectName === 'chromium') {
		// Chromium in CI doesn't support video codec decoding in this test environment
		t.skip();
		return;
	}

	const Component: React.FC = () => {
		return (
			<AbsoluteFill>
				<Video style={{height: '100%'}} src={staticFile('video.mp4')} />
			</AbsoluteFill>
		);
	};

	const disposeSpy = vi.spyOn(Input.prototype, 'dispose');
	const render = () =>
		renderStillOnWeb({
			licenseKey: 'free-license',
			composition: {
				component: Component,
				id: 'video-test',
				width: 1920 / 3,
				height: 1080 / 3,
				fps: 25,
				durationInFrames: 100,
				calculateMetadata: () => Promise.resolve({}),
			},
			frame: 20,
			inputProps: {},
			delayRenderTimeoutInMilliseconds: 5000,
		});

	try {
		const blob = await (await render()).blob({format: 'png'});

		await testImage({
			blob,
			testId: 'video-tag',
			allowedMismatchedPixelRatio: 0.01,
		});

		expect(disposeSpy).toHaveBeenCalled();
		const disposedInputsAfterFirstRender = disposeSpy.mock.calls.length;

		await render();
		expect(disposeSpy.mock.calls.length).toBeGreaterThan(
			disposedInputsAfterFirstRender,
		);
	} finally {
		disposeSpy.mockRestore();
	}
});

test('cannot render inside an svg tag', async () => {
	const Component: React.FC = () => {
		return (
			<AbsoluteFill>
				<svg
					viewBox="0 0 100 100"
					width="100"
					height="100"
					style={{transform: 'rotate(45deg)'}}
				>
					<Video src={staticFile('video.mp4')} />
				</svg>
			</AbsoluteFill>
		);
	};

	try {
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: {
				component: Component,
				width: 100,
				height: 100,
				fps: 30,
				durationInFrames: 100,
				id: 'video-test',
				calculateMetadata: () => Promise.resolve({}),
			},
			frame: 20,
			inputProps: {},
			delayRenderTimeoutInMilliseconds: 5000,
		});
		throw new Error('Expected an error');
	} catch (error) {
		expect((error as Error).message).toMatch(
			'Canvas does not have .getContext() method available',
		);
	}
});

test('closes the decoded frame when onVideoFrame throws', async ({
	onTestFinished,
}) => {
	const failure = new Error('Frame callback failed');
	// cancelRender also rethrows the callback error from the extraction promise.
	const rethrow = new Promise<unknown>((resolve) => {
		const onRejection = (event: PromiseRejectionEvent) => {
			event.preventDefault();
			resolve(event.reason);
		};

		window.addEventListener('unhandledrejection', onRejection);
		onTestFinished(() =>
			window.removeEventListener('unhandledrejection', onRejection),
		);
	});

	let close: MockInstance<ImageBitmap['close']> | undefined;
	const Component: React.FC = () => (
		<Video
			src={staticFile('2997fps.webm')}
			muted
			onVideoFrame={(frame) => {
				if (!(frame instanceof ImageBitmap)) {
					throw new Error('Expected a decoded ImageBitmap');
				}

				close = vi.spyOn(frame, 'close');
				throw failure;
			}}
		/>
	);

	await expect(
		renderStillOnWeb({
			licenseKey: 'free-license',
			composition: {
				component: Component,
				id: 'frame-cleanup',
				width: 64,
				height: 64,
				fps: 30,
				durationInFrames: 2,
			},
			frame: 1,
		}),
	).rejects.toBe(failure);
	await expect(rethrow).resolves.toBe(failure);
	expect(close).toHaveBeenCalledTimes(1);
});

for (const {mode, cap = {width: 64}, expected} of [
	{mode: 'plain', expected: [64, 36]},
	{mode: 'height only', cap: {height: 35}, expected: [62, 35]},
	{mode: 'both limits', cap: {width: 64, height: 27}, expected: [48, 27]},
	{mode: 'nested'},
	{mode: 'shadow root', cap: {width: 65}},
	{mode: 'frame callback'},
	{mode: 'effect'},
	{mode: 'visible overflow'},
	{mode: 'fixed background'},
]) {
	test(`frame cap preserves fitting for ${mode} video`, async (t) => {
		const nested = mode === 'nested';
		const onFrame = vi.fn();
		if (nested && !supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
		t.onTestFinished(() => {
			draw.mockRestore();
		});
		const host = mode === 'shadow root' ? document.createElement('div') : null;
		const shadow = host?.attachShadow({mode: 'open'});

		const component = () => {
			const video = (
				<Video
					src={staticFile('2997fps.webm')}
					muted
					className="capped-video"
					objectFit={mode === 'visible overflow' ? 'cover' : undefined}
					onVideoFrame={mode === 'frame callback' ? onFrame : undefined}
					effects={mode === 'effect' ? [invert()] : undefined}
					maxCanvasSinkFrameSize={cap}
					style={{
						width: 432,
						height: 300,
						overflow: mode === 'visible overflow' ? 'visible' : undefined,
						background:
							mode === 'fixed background'
								? 'linear-gradient(red, blue) fixed'
								: undefined,
					}}
				/>
			);
			if (shadow && host)
				return (
					<div
						ref={(node) => {
							node?.append(host);
						}}
					>
						{createPortal(video, shadow)}
					</div>
				);
			return nested ? (
				<HtmlInCanvas width={432} height={300}>
					{video}
				</HtmlInCanvas>
			) : (
				video
			);
		};

		await (
			await renderStillOnWeb({
				composition: {
					component,
					width: 432,
					height: 300,
					fps: 30,
					durationInFrames: 2,
					id: 'cap-fit',
				},
				frame: 1,
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const canvas = (draw.mock.contexts as HTMLCanvasElement[]).find((c) =>
			c.classList.contains('capped-video'),
		)!;
		expect([canvas.width, canvas.height]).toEqual(expected ?? [128, 72]);
		expect(Internals.videoCanvasFrameSizes.get(canvas)).toEqual(
			expected ? {width: 128, height: 72} : undefined,
		);
		if (mode === 'frame callback') expect(onFrame).toHaveBeenCalled();
	});
}

test.for([64, 65])(
	'frame cap of %ipx retains animated video and generated overlays',
	async (maxWidth, t) => {
		if (!supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const native = vi.spyOn(
			CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & {
				drawElementImage: () => void;
			},
			'drawElementImage',
		);
		t.onTestFinished(() => {
			native.mockRestore();
		});
		const render = async (capped: boolean) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'animated-cap',
					fps: 30,
					durationInFrames: 2,
					width: 128,
					height: 72,
					component: () => (
						<AbsoluteFill style={{backgroundColor: 'white'}}>
							<style>{`
								@keyframes video-fade {from{opacity:0}to{opacity:1}}
								.video-overlay::after {content:"";position:absolute;inset:0 auto auto 0;width:40px;height:16px;background:lime}
							`}</style>
							<Video
								muted
								src={staticFile('2997fps.webm')}
								maxCanvasSinkFrameSize={capped ? {width: maxWidth} : null}
								style={{
									width: 128,
									height: 72,
									animation: 'video-fade 1s linear -0.5s paused',
								}}
							/>
							<div className="video-overlay" />
						</AbsoluteFill>
					),
				},
				frame: 1,
				licenseKey: 'free-license',
				allowHtmlInCanvas: true,
			});
			const canvas = await result.canvas();
			const overlay = canvas.getContext('2d')!.getImageData(0, 0, 40, 16);
			expect(
				new Uint32Array(overlay.data.buffer).every(
					(pixel) => pixel === 0xff00ff00,
				),
			).toBe(true);
			return result.blob({format: 'png'});
		};

		const reference = await render(false);
		const actual = await render(true);
		expect(native).toHaveBeenCalledTimes(2);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('frame cap keeps decoded dimensions inside an active canvas transition', async (t) => {
	if (!supportsNativeHtmlInCanvas()) {
		t.skip();
		return;
	}

	const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
	t.onTestFinished(() => {
		draw.mockRestore();
	});
	const render = async (capped: boolean) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'cap-transition',
				width: 128,
				height: 72,
				durationInFrames: 6,
				fps: 30,
				component: () => (
					<TransitionSeries>
						<TransitionSeries.Sequence durationInFrames={4}>
							<Video
								className="transition-video"
								muted
								src={staticFile('2997fps.webm')}
								style={{width: 128, height: 72}}
								maxCanvasSinkFrameSize={capped ? {width: 65} : null}
							/>
						</TransitionSeries.Sequence>
						<TransitionSeries.Transition
							presentation={halves({})}
							timing={linearTiming({durationInFrames: 2})}
						/>
						<TransitionSeries.Sequence durationInFrames={4}>
							<AbsoluteFill style={{backgroundColor: 'lime'}} />
						</TransitionSeries.Sequence>
					</TransitionSeries>
				),
			},
			frame: 3,
			licenseKey: 'free-license',
			allowHtmlInCanvas: true,
		});
		return result.blob({format: 'png'});
	};

	const reference = await render(false);
	draw.mockClear();
	const actual = await render(true);
	const canvas = (draw.mock.contexts as HTMLCanvasElement[]).find((c) =>
		c.classList.contains('transition-video'),
	)!;
	expect([canvas.width, canvas.height]).toEqual([128, 72]);
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});
