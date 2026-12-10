import {afterEach, expect, test, vi} from 'vitest';
import {makeOfflineMediaFetch} from '../offline-media-fetch';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('suspends timeout while remote HTTP response bytes are arriving and preserves response.url', async () => {
	const events: boolean[] = [];
	const mockFetch = vi.fn(async (url: Parameters<typeof fetch>[0]) => {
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
		const res = new Response(body, {status: 206});
		Object.defineProperty(res, 'url', {
			value: `${String(url)}?redirected=1`,
		});
		return res;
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

test('does not suspend timeout for blob URLs', async () => {
	const events: boolean[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), {status: 200})),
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
		vi.fn(
			async () =>
				new Response(
					new ReadableStream<Uint8Array>({
						start(controller) {
							controller.enqueue(new Uint8Array([1]));
						},
					}),
					{status: 206},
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
		vi.fn(
			async () =>
				new Response(
					new ReadableStream<Uint8Array>({
						start(controller) {
							controller.enqueue(new Uint8Array([1]));
						},
					}),
					{status: 206},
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
