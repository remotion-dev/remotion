import {Video} from '@remotion/media';
import {Input} from 'mediabunny';
import {AbsoluteFill, HtmlInCanvas, Internals, staticFile} from 'remotion';
import type {MockInstance} from 'vitest';
import {expect, test, vi} from 'vitest';
import {supportsNativeHtmlInCanvas} from '../html-in-canvas';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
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

for (const nested of [false, true]) {
	test(`frame cap preserves fitting, nested=${nested}`, async (t) => {
		if (nested && !supportsNativeHtmlInCanvas()) {
			t.skip();
			return;
		}

		const draw = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
		t.onTestFinished(() => {
			draw.mockRestore();
		});
		const component = () => {
			const video = (
				<Video
					src={staticFile('2997fps.webm')}
					muted
					className="capped-video"
					maxCanvasSinkFrameSize={{width: 64}}
					style={{width: 432, height: 300}}
				/>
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
		expect([canvas.width, canvas.height]).toEqual(
			nested ? [128, 72] : [64, 36],
		);
		expect(Internals.videoCanvasFrameSizes.get(canvas)).toEqual(
			nested ? undefined : {width: 128, height: 72},
		);
	});
}
