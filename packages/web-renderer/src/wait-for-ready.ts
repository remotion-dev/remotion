/* eslint-disable @typescript-eslint/no-use-before-define */
import {Internals, type DelayRenderScope} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {BackgroundKeepalive} from './background-keepalive';
import type {InternalState} from './internal-state';
import {withResolvers} from './with-resolvers';

export const waitForReady = ({
	timeoutInMilliseconds,
	scope,
	signal,
	apiName,
	internalState,
	keepalive,
}: {
	timeoutInMilliseconds: number;
	scope: DelayRenderScope;
	signal: AbortSignal | null;
	apiName: 'renderMediaOnWeb' | 'renderStillOnWeb' | 'renderFramesOnWeb';
	internalState: InternalState | null;
	keepalive: BackgroundKeepalive;
}) => {
	const start = performance.now();
	const suspensionStart = Internals.getDelayRenderSuspendedTime(scope);
	const {promise, resolve, reject} = withResolvers<void>();

	let settled = false;
	const subscribedFontLoads = new WeakSet<Promise<void>>();
	let fontLoadFailure: {error: unknown} | null = null;
	let frame: number | undefined;
	let deadline: ReturnType<typeof setTimeout> | undefined;

	let wakeup: ReturnType<typeof setTimeout> | undefined;

	// Recheck on the next task so the releasing code can still cancel the
	// render or acquire another hold before we capture the frame.
	const onReady = () => {
		if (wakeup !== undefined) return;
		wakeup = setTimeout(() => {
			wakeup = undefined;
			check();
		}, 0);
	};

	const finish = () => {
		settled = true;
		clearTimeout(deadline);
		clearTimeout(wakeup);
		if (scope.remotion_onRenderReady === onReady) {
			delete scope.remotion_onRenderReady;
		}

		if (frame !== undefined) {
			cancelAnimationFrame(frame);
		}

		signal?.removeEventListener('abort', onAbort);
		internalState?.addWaitForReadyTime(performance.now() - start);
	};

	const onAbort = () => {
		finish();
		reject(new Error(`${apiName}() was cancelled`));
	};

	const timeRemaining = () =>
		timeoutInMilliseconds +
		3000 +
		(Internals.getDelayRenderSuspendedTime(scope) - suspensionStart) -
		(performance.now() - start);

	const check = () => {
		if (settled) {
			return;
		}

		if (signal?.aborted) {
			onAbort();
			return;
		}

		if (scope.remotion_cancelledError !== undefined) {
			finish();
			// No serialization is needed for browser rendering. Reject with the
			// original Error so its identity, cause chain and custom fields survive.
			if (scope.remotion_cancelledErrorObject) {
				reject(scope.remotion_cancelledErrorObject);
				return;
			}

			// Keep accepting cancellations from core versions that only store a stack.
			const stack = scope.remotion_cancelledError;
			const message = stack.split('\n')[0].replace(/^Error: /, '');
			const error = new Error(message);
			error.stack = stack;
			reject(error);
			return;
		}

		const pendingFontLoads = NoReactInternals.getPendingFontLoads();
		for (const fontLoad of pendingFontLoads) {
			if (!subscribedFontLoads.has(fontLoad)) {
				subscribedFontLoads.add(fontLoad);
				fontLoad.catch((error: unknown) => {
					fontLoadFailure ??= {error};
					check();
				});
			}
		}

		if (fontLoadFailure !== null) {
			finish();
			reject(fontLoadFailure.error);
			return;
		}

		if (scope.remotion_renderReady === true && pendingFontLoads.length === 0) {
			finish();
			resolve();
			return;
		}

		if (timeRemaining() <= 0) {
			finish();
			reject(
				new Error(
					[
						...Object.values(scope.remotion_delayRenderTimeouts).map(
							(d) => d.label,
						),
						...(pendingFontLoads.length > 0
							? [`${pendingFontLoads.length} font(s) loaded with loadFont()`]
							: []),
					].join(', '),
				),
			);
		}
	};

	// schedule both raf and worker timer - whichever fires first wins.
	// when tab is visible, raf fires first. when backgrounded, worker wins.
	const scheduleNextCheck = () => {
		const rafTick = withResolvers<void>();
		const id = requestAnimationFrame(() => rafTick.resolve());
		frame = id;

		Promise.race([rafTick.promise, keepalive.waitForTick()]).then(() => {
			if (settled) {
				return;
			}

			cancelAnimationFrame(id);
			frame = undefined;
			check();
			if (!settled) {
				scheduleNextCheck();
			}
		});
	};

	const checkDeadline = () => {
		check();
		if (!settled) {
			deadline = setTimeout(checkDeadline, Math.max(1000, timeRemaining()));
		}
	};

	// check immediately first - if already ready, don't wait for RAF
	check();
	if (!settled) {
		scope.remotion_onRenderReady = onReady;
		signal?.addEventListener('abort', onAbort, {once: true});
		deadline = setTimeout(checkDeadline, timeRemaining());
		scheduleNextCheck();
	}

	return promise;
};
