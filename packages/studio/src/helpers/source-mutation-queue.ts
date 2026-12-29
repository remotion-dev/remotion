export type SourceMutationOperation = {
	readonly id: string;
	readonly revision: number;
};

const operations = new WeakMap<Promise<unknown>, SourceMutationOperation>();
export const getSourceMutationId = (result: Promise<unknown>) =>
	operations.get(result)?.id ?? null;

export const getQueuedMutationRevision = (result: Promise<unknown>) =>
	operations.get(result)?.revision ?? null;

let revision = 0;
const clientId = Math.random().toString(36).slice(2);
let lastDispatchedRevision = 0;
let activeRevision: number | null = null;
let chain: Promise<unknown> = Promise.resolve();

export const getSourceMutationRevision = () => revision;
export const getLastDispatchedSourceMutationRevision = () =>
	lastDispatchedRevision;
export const getActiveSourceMutationRevision = () => activeRevision;
export const cancelActiveSourceMutation = (cancelledRevision: number) => {
	if (activeRevision === cancelledRevision) activeRevision = null;
};

export const waitForSourceMutationQueue = (): Promise<unknown> => chain;

export const runAfterSourceMutations = <T>(run: () => Promise<T>) => {
	const next = chain.then(run);
	chain = next.then(
		() => undefined,
		() => undefined,
	);
	return next;
};

// Reserve the revision synchronously, in user action order. A response may finish
// after a newer intent was queued, even though persistence runs serially.
export const enqueueSourceMutation = <T>(
	run: (operation: SourceMutationOperation) => Promise<T>,
	onQueued: ((operation: SourceMutationOperation) => void) | null = null,
): Promise<T> => {
	const operation = {id: `${clientId}/${++revision}`, revision};
	const next = runAfterSourceMutations(async () => {
		lastDispatchedRevision = operation.revision;
		activeRevision = operation.revision;
		try {
			return await run(operation);
		} finally {
			activeRevision = null;
		}
	});
	operations.set(next, operation);
	onQueued?.(operation);
	return next;
};
