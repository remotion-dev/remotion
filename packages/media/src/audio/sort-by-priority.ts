type Waiter = {
	getPriority: () => number | null;
	fn: () => Promise<unknown>;
	onDone: (result: unknown, triggerNext: () => void) => void;
	onError: (err: unknown) => void;
};

export class StaleWaiterError extends Error {
	constructor() {
		super('Waiter became stale before it got its turn');
		this.name = 'StaleWaiterError';
	}
}

const CONCURRENCY = 1;

export const SCHEDULING_HORIZON_SECONDS = 2;
// The queue reaches up to the scheduling horizon ahead, and a keep-alive wait
// can play all of it out unheard. One extra second lets a resync or short
// seek back reach audio that ended just before the queue.
export const KEEP_PLAYED_AUDIO_SECONDS = SCHEDULING_HORIZON_SECONDS + 1;

const waiters: Waiter[] = [];
let running = 0;
let horizonTimer: ReturnType<typeof setTimeout> | null = null;
let runningEntry: {
	waiter: Waiter;
	cancel: () => void;
	settle: () => void;
} | null = null;

export const processNext = (): void => {
	if (horizonTimer !== null) {
		clearTimeout(horizonTimer);
		horizonTimer = null;
	}

	if (running >= CONCURRENCY) {
		if (runningEntry?.waiter.getPriority() === null) {
			// Running entry went stale: free its slot so a fresh waiter can run
			// instead of deadlocking behind work nobody needs anymore.
			runningEntry.cancel();
		} else {
			return;
		}
	}

	// Collect stale waiters first, remove them from the queue,
	// and only then fire their onError callbacks. onError may synchronously
	// re-enter processNext, which would otherwise shrink `waiters` from under
	// the iteration and leave `waiters[i]` undefined on the next `i--`.
	const staleWaiters: Waiter[] = [];
	for (let i = waiters.length - 1; i >= 0; i--) {
		if (waiters[i].getPriority() === null) {
			const [stale] = waiters.splice(i, 1);
			staleWaiters.push(stale);
		}
	}

	for (const stale of staleWaiters) {
		stale.onError(new StaleWaiterError());
	}

	if (waiters.length === 0) {
		return;
	}

	let bestIndex = 0;
	let bestPriority = waiters[0].getPriority();
	if (bestPriority === null) {
		throw new Error('Stale waiter should have been removed');
	}

	for (let i = 1; i < waiters.length; i++) {
		const priority = waiters[i].getPriority();
		if (priority === null) {
			throw new Error('Stale waiter should have been removed');
		}

		if (priority < bestPriority) {
			bestPriority = priority;
			bestIndex = i;
		}
	}

	if (bestPriority > SCHEDULING_HORIZON_SECONDS) {
		// Wake when the closest waiter enters the scheduling horizon. Premounted
		// content can stay frozen for longer than two seconds, so it may not get
		// another frame update before becoming active.
		horizonTimer = setTimeout(
			processNext,
			Math.max(
				1,
				Math.ceil((bestPriority - SCHEDULING_HORIZON_SECONDS) * 1000),
			),
		);
		return;
	}

	const [next] = waiters.splice(bestIndex, 1);
	running++;

	let settled = false;
	let cancelled = false;
	const entry = {
		waiter: next,
		cancel: () => {
			cancelled = true;
			entry.settle();
		},
		settle: () => {
			if (settled) {
				return;
			}

			settled = true;
			running--;
			if (runningEntry === entry) {
				runningEntry = null;
			}
		},
	};
	runningEntry = entry;

	next.fn().then(
		(value) => {
			entry.settle();
			if (cancelled) {
				return;
			}

			next.onDone(value, processNext);
		},
		(err) => {
			entry.settle();
			if (cancelled) {
				return;
			}

			next.onError(err);
			// A failed read does not end playback when its clip can't be heard, so
			// hand the slot to the next waiter.
			processNext();
		},
	);
};

export const waitForTurn = <T>({
	getPriority,
	fn,
	onDone,
	onError,
}: {
	getPriority: () => number | null;
	fn: () => Promise<T>;
	onDone: (result: T, triggerNext: () => void) => void;
	onError: (err: unknown) => void;
}): void => {
	waiters.push({
		getPriority,
		fn,
		onDone: onDone as (result: unknown, triggerNext: () => void) => void,
		onError: onError as (err: unknown) => void,
	});
	processNext();
};
