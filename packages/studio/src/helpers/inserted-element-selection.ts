import type {SequenceNodePath} from 'remotion';
import {
	getActiveSourceMutationRevision,
	getQueuedMutationRevision,
} from './source-mutation-queue';

export type InsertedElementSelectionBaseline = {
	fastRefreshes: number;
	existingSequenceIds: Set<string>;
};

export type PendingInsertedElementSelection = {
	effect: {index: number; selectionRevision: number} | null;
	compositionId: string;
	notification: string | null;
	nodePath: {
		absolutePath: string;
		nodePath: SequenceNodePath;
	} | null;
	// Timeline state from before the source mutation was sent. Fast Refresh may
	// commit the inserted sequence before the API response arrives.
	baseline: InsertedElementSelectionBaseline | null;
};

const insertionTabs = new Map<number, string>();

export const targetInsertedElement = async <T>(
	result: Promise<T>,
	tabId: string | null,
) => {
	const revision = getQueuedMutationRevision(result);
	if (revision === null || tabId === null) {
		return result;
	}

	insertionTabs.set(revision, tabId);
	try {
		return await result;
	} finally {
		insertionTabs.delete(revision);
	}
};

let pendingSelection:
	| (PendingInsertedElementSelection & {tabId: string | null})
	| null = null;
const listeners = new Set<() => void>();
let getBaseline: (() => InsertedElementSelectionBaseline) | null = null;

export const setInsertedElementSelectionBaselineGetter = (
	getter: (() => InsertedElementSelectionBaseline) | null,
) => {
	getBaseline = getter;
};

export const captureInsertedElementSelectionBaseline = () =>
	getBaseline?.() ?? null;

export const requestInsertedElementSelection = (
	selection: PendingInsertedElementSelection,
) => {
	const revision = getActiveSourceMutationRevision();
	pendingSelection = {
		...selection,
		tabId: revision === null ? null : (insertionTabs.get(revision) ?? null),
	};
	for (const listener of listeners) {
		listener();
	}
};

export const clearInsertedElementSelection = (
	selection: PendingInsertedElementSelection,
) => {
	if (pendingSelection !== selection) {
		return;
	}

	pendingSelection = null;
	for (const listener of listeners) {
		listener();
	}
};

export const subscribeToInsertedElementSelection = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

export const getInsertedElementSelection = () => pendingSelection;
