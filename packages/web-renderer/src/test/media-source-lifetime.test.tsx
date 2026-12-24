import {Input} from 'mediabunny';
import {assert, expect, test, vi} from 'vitest';
import {createBackgroundKeepalive} from '../background-keepalive';
import {checkForError, createScaffold} from '../create-scaffold';
import '../symbol-dispose';
import {waitForReady} from '../wait-for-ready';
import {mediaSourceLifetime} from './fixtures/media-source-lifetime';

test('shares the input across overlapping tags and a same-commit cut, then evicts it after the last unmount', async () => {
	const timeoutInMilliseconds = 10_000;
	const formats = vi.spyOn(Input.prototype, 'getFormat');
	try {
		using keepalive = createBackgroundKeepalive({fps: 30, logLevel: 'error'});
		using scaffold = createScaffold({
			frameRange: null,
			captionFrameDuration: null,
			isSparseFrameRender: false,
			...mediaSourceLifetime,
			Component: mediaSourceLifetime.component,
			initialFrame: 0,
			audioEnabled: true,
			videoEnabled: true,
			sampleRate: 48000,
			delayRenderTimeoutInMilliseconds: timeoutInMilliseconds,
			logLevel: 'error',
			preferredEffectBackend: 'auto',
			mediaCacheSizeInBytes: null,
			pixelDensity: 1,
			resolvedProps: {},
			schema: null,
			defaultCodec: null,
			defaultOutName: null,
			useHtmlInCanvas: false,
		});

		const renderFrame = async (frame: number) => {
			scaffold.timeUpdater.current!.update(frame);
			await waitForReady({
				timeoutInMilliseconds,
				scope: scaffold.delayRenderScope,
				signal: null,
				apiName: 'renderMediaOnWeb',
				internalState: null,
				keepalive,
			});
			checkForError(scaffold.errorHolder);
		};

		await renderFrame(0);
		const inputs = () => [...new Set(formats.mock.contexts)];
		expect(inputs()).toHaveLength(1);
		const [original] = inputs();
		assert(original instanceof Input);
		expect(original.disposed).toBe(false);
		expect(
			scaffold.collectAssets
				.current!.collectAssets()
				.some((asset) => asset.type === 'inline-audio'),
		).toBe(true);

		// Video unmounts while Audio is still using the same source.
		await renderFrame(1);
		expect(original.disposed).toBe(false);

		// The last Audio unmounts and a new Video mounts in the same commit.
		await renderFrame(2);
		expect(original.disposed).toBe(false);
		expect(inputs()).toHaveLength(1);

		await renderFrame(3);
		expect(original.disposed).toBe(true);

		await renderFrame(4);
		expect(inputs()).toHaveLength(2);
		const [, reopened] = inputs();
		assert(reopened instanceof Input);
		expect(reopened.disposed).toBe(false);

		await renderFrame(5);
		expect(reopened.disposed).toBe(true);
	} finally {
		formats.mockRestore();
	}
});
