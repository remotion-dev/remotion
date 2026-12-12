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

// Overlap reads across clips without starting a read for every mounted clip.
const CONCURRENCY = 6;

const waiters: Waiter[] = [];
const running = new Set<Waiter>();
let horizonTimer: ReturnType<typeof setTimeout> | null = null;

export const processNext = (): void => {
	if (horizonTimer !== null) {
		clearTimeout(horizonTimer);
		horizonTimer = null;
	}

	for (const waiter of running) {
		if (waiter.getPriority() === null) {
			running.delete(waiter);
		}
	}

	if (running.size >= CONCURRENCY) {
		return;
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

	// A single timer or premount change can make several clips ready at once.
	while (running.size < CONCURRENCY && waiters.length > 0) {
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

		if (bestPriority > 2) {
			// Wake when the closest waiter enters the scheduling horizon. Premounted
			// content can stay frozen for longer than two seconds, so it may not get
			// another frame update before becoming active.
			horizonTimer = setTimeout(
				processNext,
				Math.max(1, Math.ceil((bestPriority - 2) * 1000)),
			);
			return;
		}

		const [next] = waiters.splice(bestIndex, 1);
		running.add(next);

		// A stale read can settle after another clip has taken its slot.
		next.fn().then(
			(value) => {
				if (running.delete(next)) {
					next.onDone(value, processNext);
				}
			},
			(err) => {
				if (running.delete(next)) {
					next.onError(err);
					processNext();
				}
			},
		);
	}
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
