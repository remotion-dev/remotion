type ControllerEvent = 'pause' | 'resume' | 'abort';

export type WebRendererController = {
	readonly signal: AbortSignal;
	pause: () => void;
	resume: () => void;
	abort: () => void;
	isPaused: () => boolean;
	addEventListener: (event: ControllerEvent, callback: () => void) => void;
	removeEventListener: (event: ControllerEvent, callback: () => void) => void;
};

export type RenderControls = {
	signal: AbortSignal;
	isPauseRequested: () => boolean;
	waitForResume: () => Promise<void>;
	[Symbol.dispose]: () => void;
};

const controllers = new WeakMap<
	WebRendererController,
	(signal: AbortSignal | null) => RenderControls
>();

export const webRendererController = (): WebRendererController => {
	const events = new EventTarget();
	const abortController = new AbortController();
	let finished = false;
	let pauseRequested = false;
	let wake: (() => void) | null = null;

	const abort = (reason: unknown) => {
		if (finished || abortController.signal.aborted) {
			return;
		}

		pauseRequested = false;
		wake?.();
		wake = null;
		abortController.abort(reason);
		events.dispatchEvent(new Event('abort'));
	};

	const controller: WebRendererController = {
		get signal() {
			return abortController.signal;
		},
		pause: () => {
			if (!finished && !abortController.signal.aborted) {
				pauseRequested = true;
			}
		},
		resume: () => {
			pauseRequested = false;
			if (wake === null) {
				return;
			}

			wake();
			wake = null;
			events.dispatchEvent(new Event('resume'));
		},
		abort: () => abort(undefined),
		isPaused: () => wake !== null,
		addEventListener: (event, callback) =>
			events.addEventListener(event, callback),
		removeEventListener: (event, callback) =>
			events.removeEventListener(event, callback),
	};

	controllers.set(controller, (signal) => {
		const onAbort = () => abort(signal?.reason);
		if (signal?.aborted) {
			onAbort();
		} else {
			signal?.addEventListener('abort', onAbort, {once: true});
		}

		return {
			signal: abortController.signal,
			isPauseRequested: () => pauseRequested,
			waitForResume: () =>
				new Promise<void>((resolve) => {
					wake = resolve;
					events.dispatchEvent(new Event('pause'));
				}),
			[Symbol.dispose]: () => {
				finished = true;
				signal?.removeEventListener('abort', onAbort);
			},
		};
	});

	return controller;
};

export const attachWebRendererController = (
	controller: WebRendererController,
	signal: AbortSignal | null,
): RenderControls => {
	const attach = controllers.get(controller);
	if (!attach) {
		throw new Error(
			'Create a new webRendererController() for each renderMediaOnWeb() call.',
		);
	}

	controllers.delete(controller);
	return attach(signal);
};
