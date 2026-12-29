import {callApi} from '../components/call-api';
import {getBrowserStudioOperations} from './browser-studio-operations';
import {getPreviewServerConnectionState} from './preview-server-events';
import {
	getConfirmedSourceHistory,
	getSourceHistoryLabel,
	invalidateObservedSourceRedoMoves,
	getSourceHistoryView,
	receiveSourceHistory,
	reserveHistoryPosition,
	subscribeToSourceHistory,
	type HistoryDirection,
} from './source-history';
import {runAfterSourceMutations} from './source-mutation-queue';

type GuideEdit = {
	getActionLabel: () => string;
	undo: () => void;
	redo: () => void;
};
type GuideEntry = {edit: GuideEdit; position: number};
type RedoBranch = {
	sessionId: string;
	revision: number;
	moves: Set<string>;
	offline: boolean;
};
const guides: Record<HistoryDirection, GuideEntry[]> = {undo: [], redo: []};
const listeners = new Set<() => void>();
let pendingDiscard: RedoBranch | null = null;

const notify = () => {
	for (const listener of listeners) listener();
};

export const subscribeToStudioHistory = (listener: () => void) => {
	listeners.add(listener);
	const unsubscribe = subscribeToSourceHistory(listener);
	return () => {
		listeners.delete(listener);
		unsubscribe();
	};
};

const discardObservedRedo = (branch: RedoBranch) => {
	runAfterSourceMutations(async () => {
		if (pendingDiscard !== branch) return;
		const state = getConfirmedSourceHistory();
		const stillObserved =
			state.sessionId === branch.sessionId &&
			(!branch.offline || state.revision === branch.revision) &&
			state.redo.length > 0 &&
			state.redo.every((entry) => branch.moves.has(entry.operationId));
		if (stillObserved) {
			if (getPreviewServerConnectionState().type !== 'connected') {
				branch.offline = true;
				branch.revision = state.revision;
				return;
			}

			const request = {
				sessionId: branch.sessionId,
				expectedRevision: state.revision,
			};
			const browser = getBrowserStudioOperations();
			try {
				if (browser === null) {
					receiveSourceHistory(
						await callApi('/api/discard-redo-history', request),
					);
				} else {
					await browser.discardRedoHistory(request);
					receiveSourceHistory(browser.getSourceHistory());
				}
			} catch {
				branch.offline = true;
				branch.revision = request.expectedRevision;
				return;
			}
		}

		if (pendingDiscard === branch) pendingDiscard = null;
	});
};

export const retryGuideRedoDiscard = () => {
	if (pendingDiscard?.offline) discardObservedRedo(pendingDiscard);
};

export const recordGuideEdit = (edit: GuideEdit) => {
	guides.redo.length = 0;
	guides.undo.push({edit, position: reserveHistoryPosition()});
	if (guides.undo.length > 100) guides.undo.shift();

	const source = getConfirmedSourceHistory();
	const moves = invalidateObservedSourceRedoMoves();
	if (source.sessionId !== null && moves.size > 0) {
		pendingDiscard = {
			sessionId: source.sessionId,
			revision: source.revision,
			moves,
			offline: getPreviewServerConnectionState().type !== 'connected',
		};
		discardObservedRedo(pendingDiscard);
	}

	notify();
};

const getReplayTarget = (
	direction: HistoryDirection,
	sourceAvailable: boolean,
) => {
	const source = getSourceHistoryView();
	const guide = guides[direction].at(-1);
	const currentGuide =
		guide && (direction === 'undo' || guide.position > source.lastEditPosition)
			? guide
			: null;
	const entry = sourceAvailable ? source[direction].at(-1) : null;
	if (entry && (!currentGuide || entry.position >= currentGuide.position)) {
		return entry;
	}

	return currentGuide;
};

export const canReplayStudioHistory = (
	direction: HistoryDirection,
	sourceAvailable: boolean,
) => getReplayTarget(direction, sourceAvailable) !== null;

export const getStudioHistoryLabel = (
	direction: HistoryDirection,
	sourceAvailable: boolean,
) => {
	const target = getReplayTarget(direction, sourceAvailable);
	if (!target) return null;
	return 'edit' in target
		? target.edit.getActionLabel()
		: getSourceHistoryLabel(target.id);
};

export const replayStudioHistory = (
	direction: HistoryDirection,
	sourceAvailable: boolean,
	replaySource: (id: string) => void,
) => {
	const target = getReplayTarget(direction, sourceAvailable);
	if (!target) return;
	if ('id' in target) {
		replaySource(target.id);
		return;
	}

	target.edit[direction]();
	guides[direction].pop();
	guides[direction === 'undo' ? 'redo' : 'undo'].push({
		...target,
		position: reserveHistoryPosition(),
	});
	notify();
};
