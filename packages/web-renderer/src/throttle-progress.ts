import type {RenderMediaOnWebProgressCallback} from './render-media-on-web';

const DEFAULT_THROTTLE_MS = 250;

export type ThrottledProgressResult = {
	throttled: RenderMediaOnWebProgressCallback;
	flush: () => void;
	[Symbol.dispose]: () => void;
};

/**
 * Creates a throttled version of a progress callback that ensures it's not called
 * more frequently than the specified interval (default: 250ms)
 */
export const createThrottledProgressCallback = (
	callback: RenderMediaOnWebProgressCallback | null,
	throttleMs: number = DEFAULT_THROTTLE_MS,
): ThrottledProgressResult | null => {
	if (!callback) {
		return null;
	}

	let lastCallTime = 0;
	let pendingUpdate: Parameters<RenderMediaOnWebProgressCallback>[0] | null =
		null;
	let timeoutId: ReturnType<typeof setTimeout> | null = null;

	const cleanup = () => {
		if (timeoutId !== null) {
			clearTimeout(timeoutId);
			timeoutId = null;
		}

		pendingUpdate = null;
	};

	const flush = () => {
		if (pendingUpdate === null) {
			return;
		}

		const progress = pendingUpdate;
		cleanup();
		lastCallTime = Date.now();
		callback(progress);
	};

	const throttled: RenderMediaOnWebProgressCallback = (progress) => {
		const timeSinceLastCall = Date.now() - lastCallTime;
		pendingUpdate = progress;

		if (timeSinceLastCall >= throttleMs) {
			flush();
		} else if (timeoutId === null) {
			timeoutId = setTimeout(flush, throttleMs - timeSinceLastCall);
		}
	};

	return {throttled, flush, [Symbol.dispose]: cleanup};
};
