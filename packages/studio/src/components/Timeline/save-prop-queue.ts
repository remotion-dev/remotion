import type {
	CanUpdateSequencePropsResponse,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {getSourceMutationRevision} from '../../helpers/source-mutation-queue';
import {showNotification} from '../Notifications/NotificationCenter';

type SetPropStatuses = (
	nodePath: SequencePropsSubscriptionKey,
	values: (
		prev: CanUpdateSequencePropsResponse,
	) => CanUpdateSequencePropsResponse,
) => void;

type QueueState = {
	chain: Promise<unknown>;
	cancelled: boolean;
};

const queues = new Map<string, QueueState>();

const getQueue = (nodePath: SequencePropsSubscriptionKey): QueueState => {
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	let q = queues.get(key);
	if (!q) {
		q = {chain: Promise.resolve(), cancelled: false};
		queues.set(key, q);
	}

	return q;
};

const dropQueue = (
	nodePath: SequencePropsSubscriptionKey,
	q: QueueState,
): void => {
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	if (queues.get(key) === q) {
		queues.delete(key);
	}
};

export type UnsavedEdit = {
	previous: CanUpdateSequencePropsResponse;
	optimistic: CanUpdateSequencePropsResponse;
	pending: boolean;
};

type StatusField = string[];

const readField = (
	status: unknown,
	field: StatusField,
): {value: unknown} | null => {
	let value = status;
	for (const key of field) {
		if (typeof value !== 'object' || value === null || !(key in value)) {
			return null;
		}

		value = (value as Record<string, unknown>)[key];
	}

	return {value};
};

const writeField = <T>(
	status: T,
	field: StatusField,
	entry: {value: unknown} | null,
): T => {
	const [key, ...rest] = field;
	const target = (Array.isArray(status) ? [...status] : {...status}) as Record<
		string,
		unknown
	>;
	if (rest.length > 0) {
		target[key] = writeField(target[key], rest, entry);
	} else if (entry === null) {
		delete target[key];
	} else {
		target[key] = entry.value;
	}

	return target as T;
};

const sameField = (a: {value: unknown} | null, b: {value: unknown} | null) =>
	a === null ? b === null : b !== null && a.value === b.value;

const comparesEntries = (field: StatusField, a: unknown, b: unknown) => {
	if (
		typeof a !== 'object' ||
		a === null ||
		typeof b !== 'object' ||
		b === null
	) {
		return false;
	}

	const path = field.join('/');
	return (
		path === 'props' ||
		(path === 'effects' &&
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length) ||
		/^effects\/\d+(\/props)?$/.test(path)
	);
};

const changedFields = (
	previous: unknown,
	optimistic: unknown,
	parent: StatusField,
): StatusField[] =>
	[
		...new Set([
			...Object.keys(previous ?? {}),
			...Object.keys(optimistic ?? {}),
		]),
	].flatMap((key) => {
		const field = [...parent, key];
		const before = readField(previous, [key]);
		const after = readField(optimistic, [key]);
		if (sameField(before, after)) {
			return [];
		}

		return before !== null &&
			after !== null &&
			comparesEntries(field, before.value, after.value)
			? changedFields(before.value, after.value, field)
			: [field];
	});

const changedFieldsOf = (edit: UnsavedEdit) =>
	changedFields(edit.previous, edit.optimistic, []);

const overlaps = (a: StatusField, b: StatusField) =>
	a.slice(0, b.length).every((key, i) => key === b[i]);

const unsavedEdits = new Map<string, UnsavedEdit[]>();

export const trackUnsavedStatus = (
	nodePath: SequencePropsSubscriptionKey,
	previous: CanUpdateSequencePropsResponse,
	optimistic: CanUpdateSequencePropsResponse,
): UnsavedEdit => {
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	const edit: UnsavedEdit = {previous, optimistic, pending: true};
	unsavedEdits.set(key, [...(unsavedEdits.get(key) ?? []), edit]);
	return edit;
};

export const settleUnsavedStatus = ({
	nodePath,
	edit,
	setPropStatuses,
	failed,
}: {
	nodePath: SequencePropsSubscriptionKey;
	edit: UnsavedEdit;
	setPropStatuses: SetPropStatuses;
	failed: boolean;
}): void => {
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	const edits = unsavedEdits.get(key);
	const index = edits === undefined ? -1 : edits.indexOf(edit);
	if (edits === undefined || index === -1) {
		return;
	}

	edit.pending = false;
	if (failed) {
		edits.splice(index, 1);
		const fieldsToRestore: StatusField[] = [];
		for (const field of changedFieldsOf(edit)) {
			const newer = edits
				.slice(index)
				.find((other) =>
					changedFieldsOf(other).some((f) => overlaps(f, field)),
				);
			if (newer === undefined) {
				fieldsToRestore.push(field);
			} else if (newer.pending) {
				newer.previous = writeField(
					newer.previous,
					field,
					readField(edit.previous, field),
				);
			}
		}

		if (fieldsToRestore.length > 0) {
			setPropStatuses(nodePath, (current) =>
				current === undefined || !current.canUpdate
					? current
					: fieldsToRestore.reduce(
							(status, field) =>
								sameField(
									readField(status, field),
									readField(edit.optimistic, field),
								)
									? writeField(status, field, readField(edit.previous, field))
									: status,
							current,
						),
			);
		}
	}

	if (edits.every((other) => !other.pending)) {
		unsavedEdits.delete(key);
	}
};

export type EnqueueSaveOptions<TResponse> = {
	nodePath: SequencePropsSubscriptionKey;
	setPropStatuses: SetPropStatuses;
	applyOptimistic: (
		prev: CanUpdateSequencePropsResponse,
	) => CanUpdateSequencePropsResponse;
	applyServerResponse?: (
		prev: CanUpdateSequencePropsResponse,
		response: TResponse,
	) => CanUpdateSequencePropsResponse;
	apiCall: () => Promise<TResponse>;
	errorLabel: string;
};

export const enqueueSavePropChangeWithResult = <TResponse>({
	nodePath,
	setPropStatuses,
	applyOptimistic,
	applyServerResponse,
	apiCall,
}: EnqueueSaveOptions<TResponse>): Promise<TResponse> => {
	const q = getQueue(nodePath);

	if (q.cancelled) {
		return Promise.reject(new Error('This edit was cancelled'));
	}

	setPropStatuses(nodePath, (prev) => {
		return applyOptimistic(prev);
	});

	const myQueue = q;
	const request = new Promise<TResponse>((resolve) => resolve(apiCall()));
	const revision = getSourceMutationRevision();
	const next = Promise.resolve().then(async () => {
		try {
			const response = await request;
			if (myQueue.cancelled) {
				return response;
			}

			// If nothing more is queued, reset baseline so the next round starts fresh.
			if (myQueue.chain === next) {
				if (applyServerResponse && revision === getSourceMutationRevision()) {
					setPropStatuses(nodePath, (prev) =>
						applyServerResponse(prev, response),
					);
				}

				dropQueue(nodePath, myQueue);
			}

			return response;
		} catch (err) {
			myQueue.cancelled = true;

			dropQueue(nodePath, myQueue);
			throw err;
		}
	});

	myQueue.chain = next;
	return next;
};

// Existing callers display failures through the queue's notification. Gesture
// owners additionally need the result to roll back only their own preview.
export const enqueueSavePropChange = <TResponse>(
	options: EnqueueSaveOptions<TResponse>,
): Promise<void> => {
	let edit: UnsavedEdit | null = null;
	return enqueueSavePropChangeWithResult({
		...options,
		applyOptimistic: (prev) => {
			const optimistic = options.applyOptimistic(prev);
			edit = trackUnsavedStatus(options.nodePath, prev, optimistic);
			return optimistic;
		},
	}).then(
		() => {
			if (edit !== null) {
				settleUnsavedStatus({
					nodePath: options.nodePath,
					edit,
					setPropStatuses: options.setPropStatuses,
					failed: false,
				});
			}
		},
		(err) => {
			if (edit !== null) {
				settleUnsavedStatus({
					nodePath: options.nodePath,
					edit,
					setPropStatuses: options.setPropStatuses,
					failed: true,
				});
			}

			showNotification(
				`${options.errorLabel}: ${err instanceof Error ? err.message : String(err)}`,
				4000,
			);
		},
	);
};
