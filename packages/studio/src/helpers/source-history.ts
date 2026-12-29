import type {ApiRoutes, SourceHistorySnapshot} from '@remotion/studio-shared';
import {retireUndoneCompositionOperations} from './optimistic-composition-operations';
import {reconcileOptimisticEffectHistory} from './optimistic-effect-mutations';

export type StudioSourceOperation = keyof ApiRoutes | '/api/write-static-file';
export type HistoryDirection = 'undo' | 'redo';
type PositionedEntry = {id: string; operationId: string; position: number};
type PendingOperation = {
	kind: 'edit' | HistoryDirection;
	target: string | null;
	actionLabel: string | null;
	position: number;
	confirmed: boolean;
};

let clock = 0;
export const reserveHistoryPosition = () => ++clock;
let backend: SourceHistorySnapshot = {
	sessionId: null,
	revision: 0,
	lastEditRevision: 0,
	lastEditId: null,
	undo: [],
	redo: [],
	undoLabel: null,
	redoLabel: null,
};
let positions = new Map<string, number>();
let lastCommittedEdit = 0;
const pending = new Map<string, PendingOperation>();
const invalidatedRedoMoves = new Set<string>();
const listeners = new Set<() => void>();
let view = {
	undo: [] as PositionedEntry[],
	redo: [] as PositionedEntry[],
	lastEditPosition: 0,
};

export const getSourceHistoryView = () => view;
export const getConfirmedSourceHistory = () => backend;

export const getSourceHistoryLabel = (id: string) => {
	// An optimistic undo or redo can already have moved the entry to the other stack.
	if (backend.undo.at(-1)?.id === id) return backend.undoLabel;
	if (backend.redo.at(-1)?.id === id) return backend.redoLabel;
	return pending.get(id)?.actionLabel ?? null;
};

const getObservedSourceRedoMoves = () => {
	const moves = new Set(backend.redo.map((entry) => entry.operationId));
	for (const [id, operation] of pending) {
		if (operation.kind === 'undo' && !operation.confirmed) moves.add(id);
	}

	return moves;
};

export const subscribeToSourceHistory = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

const publish = () => {
	const undo = backend.undo.map(({id, operationId}) => ({
		id,
		operationId,
		position: positions.get(operationId)!,
	}));
	const redo = backend.redo.map(({id, operationId}) => ({
		id,
		operationId,
		position: positions.get(operationId)!,
	}));
	let lastEditPosition = lastCommittedEdit;
	for (const [id, operation] of pending) {
		if (operation.confirmed) continue;
		const {kind, target, position} = operation;
		if (kind === 'edit') {
			undo.push({id, operationId: id, position});
			redo.length = 0;
			lastEditPosition = Math.max(lastEditPosition, position);
		} else {
			const from = kind === 'undo' ? undo : redo;
			const to = kind === 'undo' ? redo : undo;
			if (target !== null && from.at(-1)?.id === target) {
				from.pop();
				to.push({id: target, operationId: id, position});
			}
		}
	}

	if (invalidatedRedoMoves.size > 0) {
		const liveMoves = getObservedSourceRedoMoves();
		for (const id of invalidatedRedoMoves) {
			if (!liveMoves.has(id)) invalidatedRedoMoves.delete(id);
		}

		const invalidated = redo.findLastIndex((entry) =>
			invalidatedRedoMoves.has(entry.operationId),
		);
		redo.splice(0, invalidated + 1);
	}

	view = {undo, redo, lastEditPosition};
	reconcileOptimisticEffectHistory(
		new Set([
			...backend.undo.map(({id}) => id),
			...backend.redo.map(({id}) => id),
			...pending.keys(),
		]),
	);
	for (const listener of listeners) listener();
};

export const invalidateObservedSourceRedoMoves = () => {
	const moves = getObservedSourceRedoMoves();
	const {size} = invalidatedRedoMoves;
	for (const id of moves) invalidatedRedoMoves.add(id);
	if (invalidatedRedoMoves.size !== size) publish();
	return moves;
};

const acceptSnapshot = (snapshot: SourceHistorySnapshot, initial: boolean) => {
	const nextPositions = new Map<string, number>();
	for (const entry of [...snapshot.undo, ...snapshot.redo].sort(
		(a, b) => a.order - b.order,
	)) {
		const operation = pending.get(entry.operationId);
		const creation = pending.get(entry.id);
		if (creation?.kind === 'edit') creation.confirmed = true;
		const position =
			positions.get(entry.operationId) ??
			operation?.position ??
			(initial ? 0 : reserveHistoryPosition());
		nextPositions.set(entry.operationId, position);
		if (operation) operation.confirmed = true;
		if (
			entry.id === entry.operationId &&
			entry.order > backend.lastEditRevision
		) {
			lastCommittedEdit = Math.max(lastCommittedEdit, position);
		}
	}

	if (
		!initial &&
		snapshot.lastEditId !== null &&
		snapshot.lastEditRevision > backend.lastEditRevision
	) {
		const creation = pending.get(snapshot.lastEditId);
		if (creation?.kind === 'edit') creation.confirmed = true;
		lastCommittedEdit = Math.max(
			lastCommittedEdit,
			creation?.position ??
				nextPositions.get(snapshot.lastEditId) ??
				reserveHistoryPosition(),
		);
	}

	positions = nextPositions;
	backend = snapshot;
	retireUndoneCompositionOperations(snapshot.redo);
	publish();
};

export const startSourceHistorySession = (snapshot: SourceHistorySnapshot) => {
	if (snapshot.sessionId === backend.sessionId) {
		if (snapshot.revision > backend.revision) acceptSnapshot(snapshot, false);
		return;
	}

	if (backend.sessionId !== null) {
		pending.clear();
		invalidatedRedoMoves.clear();
	}

	positions.clear();
	acceptSnapshot(snapshot, true);
};

export const receiveSourceHistory = (snapshot: SourceHistorySnapshot) => {
	if (
		snapshot.sessionId === backend.sessionId &&
		snapshot.revision > backend.revision
	) {
		acceptSnapshot(snapshot, false);
	}
};

export const reserveSourceHistory = (
	id: string,
	kind: PendingOperation['kind'],
	target: string | null,
	actionLabel: string | null,
) => {
	pending.set(id, {
		kind,
		target,
		actionLabel,
		position: reserveHistoryPosition(),
		confirmed: false,
	});
	publish();
};

export const settleSourceHistory = (id: string) => {
	if (pending.delete(id)) publish();
};
