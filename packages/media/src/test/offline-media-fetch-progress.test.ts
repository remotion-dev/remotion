import {Internals} from 'remotion';
import {afterEach, expect, test, vi} from 'vitest';
import {makeMediaCache} from '../caches';
import {makeOfflineMediaFetch} from '../offline-media-fetch';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('suspends timeout while remote HTTP response bytes are arriving and preserves response.url', async () => {
	const events: boolean[] = [];
	const mockFetch = vi.fn((url: Parameters<typeof fetch>[0]) => {
		const body = new ReadableStream<Uint8Array>({
			async start(controller) {
				controller.enqueue(new Uint8Array([1, 2, 3]));
				await new Promise((resolve) => {
					setTimeout(resolve, 20);
				});
				controller.enqueue(new Uint8Array([4, 5, 6]));
				controller.close();
			},
		});
		const response = new Response(body, {status: 206});
		Object.defineProperty(response, 'url', {
			value: `${String(url)}?redirected=1`,
		});
		return Promise.resolve(response);
	});
	vi.stubGlobal('fetch', mockFetch);

	const {fetchFn} = makeOfflineMediaFetch((waiting) => {
		events.push(waiting);
	});
	const res = await fetchFn('https://example.com/video.mp4');
	expect(res.url).toBe('https://example.com/video.mp4?redirected=1');
	const bytes = await res.arrayBuffer();
	expect(bytes.byteLength).toBe(6);
	expect(events).toEqual([true, false]);
});

test('tracks progress for relative and protocol-relative HTTP URLs', async () => {
	const events: boolean[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn((url: Parameters<typeof fetch>[0]) => {
			const response = new Response(new Uint8Array([1, 2, 3]), {status: 200});
			Object.defineProperty(response, 'url', {
				value: new URL(String(url), 'https://example.com/app/').href,
			});
			return Promise.resolve(response);
		}),
	);

	const {fetchFn} = makeOfflineMediaFetch((waiting) => {
		events.push(waiting);
	});
	const relativeRes = await fetchFn('/video.mp4');
	await relativeRes.arrayBuffer();
	const protoRelativeRes = await fetchFn('//cdn.example.com/video.mp4');
	await protoRelativeRes.arrayBuffer();
	expect(events).toEqual([true, false, true, false]);
});

test('does not suspend timeout for blob URLs', async () => {
	const events: boolean[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(() =>
			Promise.resolve(new Response(new Uint8Array([1, 2, 3]), {status: 200})),
		),
	);

	const {fetchFn} = makeOfflineMediaFetch((waiting) => {
		events.push(waiting);
	});
	const res = await fetchFn('blob:https://example.com/123');
	await res.arrayBuffer();
	expect(events).toEqual([]);
});

test('resumes timeout after 5s with no incoming bytes (stall watchdog)', async () => {
	vi.useFakeTimers();
	const events: boolean[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(() =>
			Promise.resolve(
				new Response(
					new ReadableStream<Uint8Array>({
						start(controller) {
							controller.enqueue(new Uint8Array([1]));
						},
					}),
					{status: 206},
				),
			),
		),
	);

	const {fetchFn} = makeOfflineMediaFetch((waiting) => {
		events.push(waiting);
	});
	const res = await fetchFn('https://example.com/stalled.mp4');
	const reader = res.body!.getReader();
	await reader.read();
	expect(events).toEqual([true]);

	await vi.advanceTimersByTimeAsync(5000);
	expect(events).toEqual([true, false]);
	await reader.cancel();
});

test('clears active wait immediately when sink is disposed mid-stream', async () => {
	const events: boolean[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(() =>
			Promise.resolve(
				new Response(
					new ReadableStream<Uint8Array>({
						start(controller) {
							controller.enqueue(new Uint8Array([1]));
						},
					}),
					{status: 206},
				),
			),
		),
	);

	const {fetchFn, dispose} = makeOfflineMediaFetch((waiting) => {
		events.push(waiting);
	});
	const res = await fetchFn('https://example.com/video.mp4');
	const reader = res.body!.getReader();
	await reader.read();
	expect(events).toEqual([true]);

	dispose();
	expect(events).toEqual([true, false]);
	await reader.cancel();
});

test.each([false, true])(
	'scopes progress suspension to render handles waiting on the same source (sparse: %s)',
	async (isSparseFrameRender) => {
		vi.useFakeTimers();
		const resumedHandles: number[] = [];
		const suspendedHandles: number[] = [];
		vi.spyOn(Internals, 'suspendDelayRenderTimeout').mockImplementation(
			(_scope, handle) => {
				suspendedHandles.push(handle);
				return () => {
					resumedHandles.push(handle);
				};
			},
		);

		const controllers = new Map<
			string,
			ReadableStreamDefaultController<Uint8Array>
		>();
		vi.stubGlobal(
			'fetch',
			vi.fn((url: Parameters<typeof fetch>[0]) => {
				const src = String(url);
				const body = new ReadableStream<Uint8Array>({
					start(controller) {
						controllers.set(src, controller);
						controller.enqueue(new Uint8Array([1]));
					},
				});
				return Promise.resolve(new Response(body, {status: 206}));
			}),
		);

		const mediaCache = makeMediaCache(isSparseFrameRender);
		expect(mediaCache.isSparseFrameRender).toBe(isSparseFrameRender);
		const scope = {} as Parameters<typeof mediaCache.trackRenderHandle>[0];
		const stopA = mediaCache.trackRenderHandle(
			scope,
			1,
			'https://example.com/a.mp4',
		);
		const stopB = mediaCache.trackRenderHandle(
			scope,
			2,
			'https://example.com/b.mp4',
		);

		const leaseA = mediaCache.sinkManager.acquireSink({
			src: 'https://example.com/a.mp4',
			logLevel: 'error',
			credentials: undefined,
			requestInit: undefined,
			maxCacheSize: Infinity,
		});
		const leaseB = mediaCache.sinkManager.acquireSink({
			src: 'https://example.com/b.mp4',
			logLevel: 'error',
			credentials: undefined,
			requestInit: undefined,
			maxCacheSize: Infinity,
		});

		await vi.advanceTimersByTimeAsync(0);
		expect(suspendedHandles).toEqual([1, 2]);
		expect(resumedHandles).toEqual([]);

		// Keep A making progress past 5s while B stalls
		await vi.advanceTimersByTimeAsync(3000);
		controllers.get('https://example.com/a.mp4')?.enqueue(new Uint8Array([2]));
		await vi.advanceTimersByTimeAsync(2500);

		// B's handle should resume after 5s of no bytes, while A stays suspended
		expect(resumedHandles).toEqual([2]);

		stopA();
		stopB();
		leaseA[Symbol.dispose]();
		leaseB[Symbol.dispose]();
		mediaCache.dispose('error');
	},
);
