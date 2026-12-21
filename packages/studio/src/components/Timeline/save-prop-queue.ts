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

// A field is either a top-level status field or one entry of `props`.
type StatusField = {prop: boolean; key: string};

const readField = (
	status: CanUpdateSequencePropsResponse,
	field: StatusField,
): {value: unknown} | null => {
	const source = (
		field.prop ? (status as {props?: Record<string, unknown>}).props : status
	) as Record<string, unknown> | undefined;
	return source !== undefined && field.key in source
		? {value: source[field.key]}
		: null;
};

const writeField = (
	status: CanUpdateSequencePropsResponse,
	field: StatusField,
	entry: {value: unknown} | null,
): CanUpdateSequencePropsResponse => {
	const target: Record<string, unknown> = field.prop
		? {...(status as {props: Record<string, unknown>}).props}
		: {...status};
	if (entry === null) {
		delete target[field.key];
	} else {
		target[field.key] = entry.value;
	}

	return (
		field.prop ? {...status, props: target} : target
	) as CanUpdateSequencePropsResponse;
};

const sameField = (a: {value: unknown} | null, b: {value: unknown} | null) =>
	a === null ? b === null : b !== null && a.value === b.value;

const changedFields = ({previous, optimistic}: UnsavedEdit): StatusField[] => {
	const keysOf = (a: object | undefined, b: object | undefined) => [
		...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]),
	];
	const previousProps = readField(previous, {prop: false, key: 'props'});
	const optimisticProps = readField(optimistic, {prop: false, key: 'props'});
	// Compare props one by one so that edits to different props stay separate.
	const fields =
		previousProps !== null && optimisticProps !== null
			? [
					...keysOf(previous, optimistic)
						.filter((key) => key !== 'props')
						.map((key) => ({prop: false, key})),
					...keysOf(
						previousProps.value as object,
						optimisticProps.value as object,
					).map((key) => ({prop: true, key})),
				]
			: keysOf(previous, optimistic).map((key) => ({prop: false, key}));
	return fields.filter(
		(field) =>
			!sameField(readField(previous, field), readField(optimistic, field)),
	);
};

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

// A failed edit reverts only the fields it changed. If a newer edit on the
// same layer changed a field too, that edit's value stays and, should it fail
// later, it reverts to the value from before the failed edit.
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
		for (const field of changedFields(edit)) {
			const newer = edits
				.slice(index)
				.find((other) =>
					changedFields(other).some(
						(f) => f.prop === field.prop && f.key === field.key,
					),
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
				fieldsToRestore.reduce(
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
