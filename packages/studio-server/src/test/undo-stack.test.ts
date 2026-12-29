import {expect, test} from 'bun:test';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {SequenceNodePathMutation} from '@remotion/studio-shared';
import {
	createFileWatcherRegistry,
	setFileWatcherRegistry,
	subscribeToStudioSourceWrites,
} from '../file-watcher';
import {setLiveEventsListener} from '../preview-server/live-events';
import {withSourceMutationGuard} from '../preview-server/source-mutation-guard';
import {
	clearUndoStackForTests,
	getSourceHistorySnapshot,
	discardRedoHistory,
	replaySourceHistory,
	pushTransactionToUndoStack,
} from '../preview-server/undo-stack';

const writes = ['first', 'last'];

test.each(writes)('two-file replay conflict after the %s write', (after) => {
	clearUndoStackForTests();
	const cleanupFileWatcher = setFileWatcherRegistry(
		createFileWatcherRegistry(),
	);
	const publishedMutations: SequenceNodePathMutation[] = [];
	const cleanupLiveEvents = setLiveEventsListener({
		getClientIds: () => [],
		addNewClientListener: () => () => undefined,
		closeConnections: () => Promise.resolve(),
		router: () => Promise.resolve(),
		sendEventToClient: (event) => {
			if (event.type === 'sequence-node-paths-remapped')
				publishedMutations.push(event.mutation);
		},
		sendEventToClientId: () => true,
	});
	const dir = mkdtempSync(join(tmpdir(), 'remotion-undo-stack-'));
	const firstFile = join(dir, 'first.tsx');
	const secondFile = join(dir, 'second.tsx');

	try {
		writeFileSync(firstFile, 'new first');
		writeFileSync(secondFile, 'new second');

		pushTransactionToUndoStack({
			snapshots: [
				{
					filePath: firstFile,
					oldContents: 'old first',
					newContents: 'new first',
					logLine: 1,
					nodePathRemappings: [
						{oldNodePath: ['body', 0], newNodePath: ['body', 1]},
					],
				},
				{
					filePath: secondFile,
					oldContents: 'old second',
					newContents: 'new second',
					logLine: 1,
					nodePathRemappings: [
						{oldNodePath: ['body', 1], newNodePath: ['body', 2]},
					],
				},
			],
			logLevel: 'error',
			remotionRoot: dir,
			actionLabel: 'Test transaction',
			entryType: 'sequence-props',
			suppressHmrOnFileRestore: true,
			undoRedoNavigation: {
				undoRoute: '/Before',
				redoRoute: '/After',
			},
		});
		const history = getSourceHistorySnapshot();
		const {id} = history.undo[0];
		expect(history.undo).toEqual([{id, operationId: id, order: 1}]);
		expect(history.undoLabel).toBe('Test transaction');
		expect(history.redoLabel).toBeNull();
		expect(history.lastEditRevision).toBe(1);
		expect(replaySourceHistory('undo', 'different edit').success).toBe(false);
		expect(getSourceHistorySnapshot()).toEqual(history);
		expect(
			withSourceMutationGuard(null, 'undo', () =>
				replaySourceHistory('undo', id),
			),
		).toEqual({
			success: true,
			nodePathMutation: expect.objectContaining({
				applyWithoutFastRefresh: true,
			}),
			route: '/Before',
		});
		expect(readFileSync(firstFile, 'utf-8')).toBe('old first');
		expect(readFileSync(secondFile, 'utf-8')).toBe('old second');

		const undone = getSourceHistorySnapshot();
		expect(undone.redo).toEqual([{id, operationId: 'undo', order: 2}]);
		expect(undone.undoLabel).toBeNull();
		expect(undone.redoLabel).toBe('Test transaction');
		expect(undone.lastEditRevision).toBe(1);
		discardRedoHistory('other session', undone.revision);
		discardRedoHistory(undone.sessionId!, history.revision);
		expect(getSourceHistorySnapshot()).toEqual(undone);
		expect(
			withSourceMutationGuard(null, 'redo', () =>
				replaySourceHistory('redo', id),
			),
		).toEqual({
			success: true,
			nodePathMutation: expect.objectContaining({
				applyWithoutFastRefresh: true,
			}),
			route: '/After',
		});
		expect(readFileSync(firstFile, 'utf-8')).toBe('new first');
		expect(readFileSync(secondFile, 'utf-8')).toBe('new second');

		expect(getSourceHistorySnapshot().undo).toEqual([
			{id, operationId: 'redo', order: 3},
		]);
		expect(getSourceHistorySnapshot().undoLabel).toBe('Test transaction');
		expect(replaySourceHistory('undo', id).success).toBe(true);
		expect(publishedMutations).toHaveLength(3);
		publishedMutations.length = 0;
		const triggerFile = after === 'first' ? firstFile : secondFile;
		const externalFile = after === 'first' ? secondFile : firstFile;
		const stopEditing = subscribeToStudioSourceWrites((file, contents) => {
			if (file === triggerFile && contents.startsWith('new')) {
				writeFileSync(externalFile, 'external edit');
			}
		});
		try {
			expect(replaySourceHistory('redo', id).success).toBe(false);
		} finally {
			stopEditing();
		}

		expect(readFileSync(firstFile, 'utf-8')).toBe(
			after === 'first' ? 'old first' : 'external edit',
		);
		expect(readFileSync(secondFile, 'utf-8')).toBe(
			after === 'first' ? 'external edit' : 'old second',
		);
		expect(publishedMutations).toEqual([]);
		expect(getSourceHistorySnapshot()).toEqual({
			...history,
			revision: 5,
			undo: [],
			redo: [],
			undoLabel: null,
			redoLabel: null,
		});
	} finally {
		clearUndoStackForTests();
		cleanupLiveEvents();
		cleanupFileWatcher();
		rmSync(dir, {force: true, recursive: true});
	}
});
