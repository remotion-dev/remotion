import {afterEach, expect, test, vi} from 'vitest';
import type {WebRenderScope} from '../create-scaffold';
import {waitForReady} from '../wait-for-ready';
const scope = (): WebRenderScope => ({
	afterCommit: null,
	errorHolder: null,
	remotion_renderReady: true,
	remotion_delayRenderHandles: [],
	remotion_delayRenderTimeouts: {},
	remotion_puppeteerTimeout: 30000,
	remotion_attempt: 1,
});
const wait = (state: WebRenderScope, signal: AbortSignal | null) =>
	waitForReady({
		timeoutInMilliseconds: 30000,
		scope: state,
		signal,
		apiName: 'renderStillOnWeb',
		internalState: null,
		keepalive: {
			waitForTick: () => new Promise(() => {}),
			[Symbol.dispose]: () => {},
		},
	});
afterEach(() => vi.unstubAllGlobals());
test('stored cancellation rejects an already-ready wait with the original error and cause', async () => {
	const state = scope();
	const failure = new Error('fatal before wait', {
		cause: new Error('original cause'),
	});
	state.remotion_cancelledError = failure.stack!;
	state.remotion_cancelledErrorObject = failure;
	await expect(wait(state, null)).rejects.toBe(failure);
});
test('a defined empty legacy cancellation stack takes priority over readiness', async () => {
	const state = scope();
	state.remotion_cancelledError = '';
	await expect(wait(state, null)).rejects.toMatchObject({
		message: '',
		stack: '',
	});
});
test('a cancellation observed while waiting takes priority over a simultaneous ready transition', async () => {
	const ticks: FrameRequestCallback[] = [];
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		ticks.push(callback);
		return ticks.length;
	});
	const state = scope();
	state.remotion_renderReady = false;
	const waiting = wait(state, null);
	const failure = new Error('fatal before pending tick');
	state.remotion_cancelledError = failure.stack!;
	state.remotion_cancelledErrorObject = failure;
	state.remotion_renderReady = true;
	ticks.splice(0).forEach((callback) => callback(performance.now()));
	await expect(waiting).rejects.toBe(failure);
});
test('ordinary ready waits resolve and later cancellation does not undo a completed wait', async () => {
	const state = scope();
	const completed = wait(state, null);
	await expect(completed).resolves.toBeUndefined();
	const failure = new Error('later cancellation');
	state.remotion_cancelledError = failure.stack!;
	state.remotion_cancelledErrorObject = failure;
	await expect(completed).resolves.toBeUndefined();
	await expect(wait(state, null)).rejects.toBe(failure);
});
test('an already-aborted signal retains priority over stored cancellation and readiness', async () => {
	const state = scope();
	state.remotion_cancelledError = 'Error: renderer failure';
	const controller = new AbortController();
	controller.abort();
	await expect(wait(state, controller.signal)).rejects.toThrow(
		'renderStillOnWeb() was cancelled',
	);
});
test('aborting while waiting rejects immediately and cancels pending timers and animation frames', async () => {
	const cancelRaf = vi.fn();
	vi.stubGlobal('requestAnimationFrame', () => 42);
	vi.stubGlobal('cancelAnimationFrame', cancelRaf);
	const state = scope();
	state.remotion_renderReady = false;
	const controller = new AbortController();
	const removeAbortListener = vi.spyOn(
		controller.signal,
		'removeEventListener',
	);
	const waiting = wait(state, controller.signal);
	state.remotion_renderReady = true;
	state.remotion_onRenderReady?.();
	controller.abort();
	expect(state.remotion_onRenderReady).toBeUndefined();
	await expect(waiting).rejects.toThrow('renderStillOnWeb() was cancelled');
	expect(cancelRaf).toHaveBeenCalledWith(42);
	expect(removeAbortListener).toHaveBeenCalledWith(
		'abort',
		expect.any(Function),
	);
});
test('times out via deadline timer even when requestAnimationFrame and keepalive stall', async () => {
	vi.useFakeTimers();
	try {
		const cancelRaf = vi.fn();
		vi.stubGlobal('requestAnimationFrame', () => 99);
		vi.stubGlobal('cancelAnimationFrame', cancelRaf);
		const state = scope();
		state.remotion_renderReady = false;
		state.remotion_delayRenderTimeouts = {
			1: {
				label: 'stuck-handle',
				timeout: 1000,
				startTime: 0,
			},
		};
		const waiting = waitForReady({
			timeoutInMilliseconds: 1000,
			scope: state,
			signal: null,
			apiName: 'renderStillOnWeb',
			internalState: null,
			keepalive: {
				waitForTick: () => new Promise(() => {}),
				[Symbol.dispose]: () => {},
			},
		});
		const rejected = expect(waiting).rejects.toThrow('stuck-handle');
		await vi.advanceTimersByTimeAsync(4000);
		await rejected;
		expect(cancelRaf).toHaveBeenCalledWith(99);
	} finally {
		vi.useRealTimers();
	}
});

test('rechecks holds acquired during release before resolving', async () => {
	vi.useFakeTimers();
	try {
		const state = scope();
		state.remotion_renderReady = false;
		const done = vi.fn();
		const waiting = wait(state, null).then(done);
		state.remotion_renderReady = true;
		state.remotion_onRenderReady?.();
		state.remotion_renderReady = false;
		await vi.advanceTimersByTimeAsync(1);
		expect(done).not.toHaveBeenCalled();
		state.remotion_renderReady = true;
		state.remotion_onRenderReady?.();
		await vi.advanceTimersByTimeAsync(1);
		expect(done).toHaveBeenCalledOnce();
		await waiting;
		expect(state.remotion_onRenderReady).toBeUndefined();
	} finally {
		vi.useRealTimers();
	}
});

test('an animation tick cannot capture a pending React update', async () => {
	const ticks: FrameRequestCallback[] = [];
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
		ticks.push(callback),
	);
	const commits: Array<() => void> = [];
	const state = {
		...scope(),
		remotion_renderReady: false,
		afterCommit: (notify: () => void) => commits.push(notify),
	};
	const done = vi.fn();
	const waiting = wait(state, null).then(done);
	state.remotion_renderReady = true;
	state.remotion_onRenderReady?.();
	await Promise.resolve();
	expect(commits).toHaveLength(1);
	ticks[0](0);
	// A second tick is only requested if the wait is still pending.
	await vi.waitFor(() => expect(ticks).toHaveLength(2));
	expect(done).not.toHaveBeenCalled();
	commits[0]();
	await waiting;
	expect(done).toHaveBeenCalledOnce();
});
