import type {EventSourceEvent} from '@remotion/studio-shared';
import {Internals} from 'remotion';
import {
	discardSourceRedoHistory,
	retrySourceRedoDiscard,
} from './discard-source-redo-history';
import type {getOptimisticEffectPropHistory} from './optimistic-effect-props';
import {normalizeSourceFileName} from './rebase-source-request';
import {
	getActiveSourceMutationRevision,
	getLastDispatchedSourceMutationRevision,
	getSourceMutationRevision,
} from './source-mutation-queue';

export const sourceHistoryClientId = Math.random().toString(36).slice(2);

type GuideEdit = {undo: () => void; redo: () => void};
type Direction = 'undo' | 'redo';
type BackendEvent = Extract<
	EventSourceEvent,
	{type: 'init' | 'undo-redo-stack-changed'}
>;
type PropHistory = ReturnType<typeof getOptimisticEffectPropHistory>;

type HistoryEntry = {
	type: 'edit' | Direction | 'discard-redo';
	sourceRevision: number | null;
	backendConfirmed: boolean;
	guide: GuideEdit | null;
	files: string[];
	dispatched: boolean;
	status: 'pending' | 'saved' | 'failed';
	changes: {operation: ReturnType<typeof Internals.OptimisticEffects.begin>}[];
	target: HistoryEntry | null;
	dependency: HistoryEntry | null;
	propHistory: PropHistory;
	propRestores: ReturnType<PropHistory[number]['restore']>[];
};

let history: HistoryEntry[] = [];
let baseUndo: HistoryEntry[] = [];
let baseRedo: HistoryEntry[] = [];
let baseBranched = false;
let undo: HistoryEntry[] = [];
let redo: HistoryEntry[] = [];
let receivedInitialHistory = false;
let serverCanUndo = false;
let serverCanRedo = false;
let snapshot = {
	canUndo: false,
	canRedo: false,
	canUndoGuide: false,
	canRedoGuide: false,
};
const listeners = new Set<() => void>();

export const createHistoryEntry = (
	type: HistoryEntry['type'],
	files: string[],
): HistoryEntry => {
	const target =
		type === 'undo' || type === 'redo'
			? ((type === 'undo' ? undo : redo).findLast(
					(item) => item.guide === null,
				) ?? null)
			: null;
	return {
		type,
		sourceRevision: null,
		backendConfirmed: false,
		guide: null,
		files: target?.files ?? files,
		dispatched: false,
		status: 'pending',
		changes: [],
		target,
		dependency:
			target === null
				? null
				: (history.findLast(
						(item) =>
							item.status !== 'failed' &&
							(item === target || item.target === target),
					) ?? null),
		propHistory: [],
		propRestores: [],
	};
};

const buildStacks = (entries: HistoryEntry[], savedOnly: boolean) => {
	const undoStack = [...baseUndo];
	let redoStack = [...baseRedo];
	let branched = baseBranched;
	for (const entry of entries) {
		if (
			entry.changes.some(
				({operation}) =>
					operation.status === 'cancelled' || operation.status === 'failed',
			)
		) {
			entry.status = 'failed';
		}

		if (entry.status === 'failed' || (savedOnly && entry.status !== 'saved'))
			continue;
		if (entry.type === 'edit') {
			undoStack.push(entry);
			redoStack.length = 0;
			branched = true;
			continue;
		}

		if (entry.type === 'discard-redo') {
			redoStack = redoStack.filter((item) => item.guide !== null);
			branched = true;
			continue;
		}

		const from = entry.type === 'undo' ? undoStack : redoStack;
		const to = entry.type === 'undo' ? redoStack : undoStack;
		if (entry.target === null) {
			// An entry already in the backend when Studio opened. Keep its place
			// on the opposite stack so the next replay interleaves with guides.
			if (!from.some((item) => item.guide === null)) to.push(entry);
			else if (!savedOnly) entry.status = 'failed';
			continue;
		}

		const index = from.lastIndexOf(entry.target);
		// Local guide replays have already happened, even if a pending source
		// undo later fails or the source backend was disconnected.
		if (
			index >= 0 &&
			(entry.target.guide !== null ||
				(entry.dependency?.status !== 'failed' &&
					from.findLast((item) => item.guide === null) === entry.target))
		) {
			from.splice(index, 1);
			to.push(entry.target);
			continue;
		}

		if (!savedOnly) {
			entry.status = 'failed';
			for (const {operation} of entry.changes)
				Internals.OptimisticEffects.rollback(operation);
			for (const restore of entry.propRestores) restore.rollback();
		}
	}

	return {undoStack, redoStack, branched};
};

export const publishHistory = () => {
	const {undoStack, redoStack, branched} = buildStacks(history, false);
	undo = undoStack;
	redo = redoStack;
	if (
		(history.length > 200 || undo.length + redo.length > 100) &&
		history.every((entry) => entry.status !== 'pending')
	) {
		const retained = new Set([...undo, ...[...redo].reverse()].slice(-100));
		undo = undo.filter((entry) => retained.has(entry));
		redo = redo.filter((entry) => retained.has(entry));
		baseUndo = undo;
		baseRedo = redo;
		baseBranched = branched;
		history = [];
	}

	snapshot = {
		canUndo: undo.length > 0 || serverCanUndo,
		canRedo: redo.length > 0 || (!branched && serverCanRedo),
		canUndoGuide: undo.some((entry) => entry.guide !== null),
		canRedoGuide: redo.some((entry) => entry.guide !== null),
	};
	for (const listener of listeners) listener();
};

export const recordHistoryEntry = (entry: HistoryEntry) => {
	history.push(entry);
	publishHistory();
};

export const recordGuideEdit = (guide: GuideEdit) => {
	if (
		serverCanRedo ||
		redo.some((item) => item.guide === null) ||
		history.some((item) => item.status === 'pending')
	) {
		discardSourceRedoHistory();
	}

	const entry = createHistoryEntry('edit', []);
	entry.guide = guide;
	entry.status = 'saved';
	recordHistoryEntry(entry);
};

export const getStudioHistorySnapshot = () => snapshot;
export const subscribeToStudioHistory = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const canReplayStudioHistory = (
	state: typeof snapshot,
	direction: Direction,
	sourceAvailable: boolean,
) => {
	if (!sourceAvailable)
		return direction === 'undo' ? state.canUndoGuide : state.canRedoGuide;
	return direction === 'undo' ? state.canUndo : state.canRedo;
};

export const replayStudioHistory = (
	direction: Direction,
	sourceAvailable: boolean,
	replaySource: () => void,
) => {
	if (!canReplayStudioHistory(snapshot, direction, sourceAvailable)) return;
	const stack = direction === 'undo' ? undo : redo;
	const target = sourceAvailable
		? stack.at(-1)
		: stack.findLast((item) => item.guide !== null);
	if (!target?.guide) {
		replaySource();
		return;
	}

	target.guide[direction]();
	const entry = createHistoryEntry('edit', []);
	entry.type = direction;
	entry.target = target;
	entry.status = 'saved';
	recordHistoryEntry(entry);
};

export const clearSourceHistory = () => {
	const {undoStack, redoStack} = buildStacks(history, true);
	for (const entry of history) {
		if (entry.guide === null && !entry.target?.guide) entry.status = 'failed';
	}

	baseUndo = undoStack.filter((entry) => entry.guide !== null);
	baseRedo = redoStack.filter((entry) => entry.guide !== null);
	baseBranched = false;
	history = [];
	publishHistory();
};

export const invalidateSourceHistory = (
	file: string,
	resetSavedHistory: boolean,
) => {
	const touchesFile = (entry: HistoryEntry) =>
		entry.files.some((name) => normalizeSourceFileName(name, '') === file);
	const {undoStack, redoStack} = buildStacks(history, true);

	// An in-flight write may already be committed. Let the server supply its
	// remaining history when its acknowledgement has not reached this client.
	const uncertainHistory = history.some(
		(entry) =>
			entry.status === 'pending' && entry.dispatched && touchesFile(entry),
	);
	const retained = new Set([
		...undoStack.filter((entry) => entry.guide !== null),
		...redoStack.filter((entry) => entry.guide !== null),
		...(uncertainHistory || resetSavedHistory
			? []
			: [
					...undoStack.slice(undoStack.findLastIndex(touchesFile) + 1),
					...redoStack.slice(redoStack.findLastIndex(touchesFile) + 1),
				]),
	]);
	baseUndo = baseUndo.filter((entry) => retained.has(entry));
	baseRedo = baseRedo.filter((entry) => retained.has(entry));
	history = history.filter((entry) => {
		if (entry.status === 'saved') return retained.has(entry.target ?? entry);
		if (entry.status === 'failed') return false;
		if (touchesFile(entry)) {
			entry.status = 'failed';
			for (const {operation} of entry.changes)
				Internals.OptimisticEffects.rollback(operation);
			for (const restore of entry.propRestores) restore.rollback();
			return false;
		}

		return true;
	});
	publishHistory();
};

const isIdle = () =>
	history.every((entry) => entry.status !== 'pending') &&
	getActiveSourceMutationRevision() === null &&
	getLastDispatchedSourceMutationRevision() === getSourceMutationRevision();

export const receiveBackendHistory = (event: BackendEvent) => {
	serverCanUndo = event.undoFile !== null;
	serverCanRedo = event.redoFile !== null;
	if (event.type === 'init') {
		if (
			!receivedInitialHistory &&
			serverCanRedo &&
			(snapshot.canUndoGuide || snapshot.canRedoGuide)
		) {
			// Guide edits made before the first connection already started a new branch.
			baseBranched = true;
			discardSourceRedoHistory();
		} else {
			retrySourceRedoDiscard(event.sourceVersionSessionId, serverCanRedo);
		}

		receivedInitialHistory = true;
	}

	const action =
		event.type === 'undo-redo-stack-changed' ? event.historyAction : null;
	if (
		action?.originatorClientId === sourceHistoryClientId &&
		action.revision !== null
	) {
		const entry = history.find(
			(item) => item.sourceRevision === action.revision,
		);
		if (entry) {
			entry.backendConfirmed = true;
			const file = action.type === 'undo' ? event.redoFile : event.undoFile;
			if (
				file &&
				action.type !== 'discard-last-undo' &&
				!entry.files.includes(file)
			) {
				entry.files.push(file);
			}
		}
	} else if (action && action.originatorClientId !== sourceHistoryClientId) {
		// Backend commits precede source requests this tab has queued but the
		// backend hasn't applied yet. Insert them at that point in the journal.
		const pending = history.findIndex(
			(entry) => entry.status === 'pending' && !entry.backendConfirmed,
		);
		const index = pending < 0 ? history.length : pending;
		const {undoStack, redoStack} = buildStacks(history.slice(0, index), false);
		const from = action.type === 'redo' ? redoStack : undoStack;
		const target = from.findLast((item) => item.guide === null) ?? null;
		if (action.type === 'discard-last-undo') {
			if (target) target.status = 'failed';
			baseUndo = baseUndo.filter((entry) => entry !== target);
		} else {
			const entry = createHistoryEntry(
				'edit',
				event.undoFile ? [event.undoFile] : [],
			);
			entry.type = action.type;
			entry.status = 'saved';
			if (action.type === 'undo' || action.type === 'redo') {
				entry.target = target;
				const file = action.type === 'undo' ? event.redoFile : event.undoFile;
				entry.files = target?.files ?? (file ? [file] : []);
			}

			history.splice(index, 0, entry);
		}
	}

	if (!serverCanUndo && !serverCanRedo && isIdle()) {
		clearSourceHistory();
	} else {
		publishHistory();
	}
};

export const clearOptimisticEffectHistoryIfIdle = () => {
	if (!isIdle()) return;
	// A refresh can replace compiled effect identities without invalidating
	// the source undo entries that are interleaved with guide edits.
	if (snapshot.canUndoGuide || snapshot.canRedoGuide) {
		for (const entry of [...baseUndo, ...baseRedo, ...history]) {
			entry.changes = [];
			entry.propHistory = [];
			entry.propRestores = [];
		}

		return;
	}

	clearSourceHistory();
};
