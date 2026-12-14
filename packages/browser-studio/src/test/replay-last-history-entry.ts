import type {BrowserStudioOperations} from '@remotion/studio-shared';

export const replayLastHistoryEntry = (
	operations: BrowserStudioOperations,
	direction: 'undo' | 'redo',
) => {
	const entry = operations.getSourceHistory()[direction].at(-1);
	if (!entry) {
		throw new Error(`Expected a history entry to ${direction}`);
	}

	const replay = operations[direction];
	return replay({expectedEntryId: entry.id});
};
