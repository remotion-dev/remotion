import {callApi} from '../components/call-api';
import {getBrowserStudioOperations} from './browser-studio-operations';
import {getPreviewServerConnectionState} from './preview-server-events';
import {
	getConfirmedSourceHistory,
	invalidateObservedSourceRedoMoves,
	getSourceHistoryView,
	receiveSourceHistory,
	reserveHistoryPosition,
	subscribeToSourceHistory,
	type HistoryDirection,
} from './source-history';
import {runAfterSourceMutations} from './source-mutation-queue';

type GuideEdit = {undo: () => void; redo: () => void};
type GuideEntry = {type: 'guide'; edit: GuideEdit; position: number};
type ReplayTarget = GuideEntry | {type: 'source'; id: string; position: number};
type RedoBranch = {
	sessionId: string;
	revision: number;
	moves: Set<string>;
	offline: boolean;
};
const guides: Record<HistoryDirection, GuideEntry[]> = {undo: [], redo: []};
const listeners = new Set<() => void>();
let pendingDiscard: RedoBranch | null = null;
let guideRevision = 0;
let cached: {
	source: ReturnType<typeof getSourceHistoryView>;
	guideRevision: number;
	undo: ReplayTarget | null;
	redo: ReplayTarget | null;
	guideUndo: GuideEntry | null;
	guideRedo: GuideEntry | null;
} | null = null;

const notify = () => {
	guideRevision++;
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

export const getStudioHistorySnapshot = () => {
	const source = getSourceHistoryView();
	if (cached?.source === source && cached.guideRevision === guideRevision)
		return cached;
	const guideUndo = guides.undo.at(-1) ?? null;
	const undoneGuide = guides.redo.at(-1);
	const guideRedo =
		undoneGuide && undoneGuide.position > source.lastEditPosition
			? undoneGuide
			: null;
	const next = (
		direction: HistoryDirection,
		guide: GuideEntry | null,
	): ReplayTarget | null => {
		const entry = source[direction].at(-1);
		if (!entry || (guide !== null && guide.position > entry.position)) {
			return guide;
		}

		return {type: 'source', ...entry};
	};

	cached = {
		source,
		guideRevision,
		undo: next('undo', guideUndo),
		redo: next('redo', guideRedo),
		guideUndo,
		guideRedo,
	};
	return cached;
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
	guides.undo.push({type: 'guide', edit, position: reserveHistoryPosition()});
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

export const getReplayTarget = (
	state: ReturnType<typeof getStudioHistorySnapshot>,
	direction: HistoryDirection,
	sourceAvailable: boolean,
) =>
	sourceAvailable
		? state[direction]
		: direction === 'undo'
			? state.guideUndo
			: state.guideRedo;

export const replayStudioHistory = (
	direction: HistoryDirection,
	sourceAvailable: boolean,
	replaySource: (id: string) => void,
) => {
	const target = getReplayTarget(
		getStudioHistorySnapshot(),
		direction,
		sourceAvailable,
	);
	if (!target) return;
	if (target.type === 'source') {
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
