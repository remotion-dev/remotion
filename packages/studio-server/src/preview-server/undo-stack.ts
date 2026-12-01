import {randomUUID} from 'node:crypto';
import {existsSync, rmSync, readFileSync} from 'node:fs';
import type {LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import type {
	SequenceNodePathRemapping,
	SourceHistoryEntry,
	SourceHistorySnapshot,
	UndoRedoNavigation,
	UndoResponse,
} from '@remotion/studio-shared';
import {parseAst} from '../codemods/parse-ast';
import {readVisualControlValues} from '../codemods/read-visual-control-values';
import {
	installFileWatcher,
	getSourceVersionSessionId,
	getFileWatcherRegistry,
	subscribeToExternalSourceChanges,
	writeFileAndNotifyFileWatchers,
} from '../file-watcher';
import {formatLogFileLocation} from './format-log-file-location';
import {getLiveEventsListener, waitForLiveEventsListener} from './live-events';
import {finishHistoryAfterSourceWrite} from './routes/source-file-write-queue';
import {publishCommittedSequenceNodePathMutation} from './sequence-node-path-mutation';
import {
	getRequestHistoryId,
	validateSourceMutation,
	withSourceMutationGuard,
} from './source-mutation-guard';
import {
	notifyBundlerOfFileChange,
	prepareBundlerForFileWrite,
	suppressBundlerUpdateForFile,
} from './watch-ignore-next-change';

export interface UndoEntryDescription {
	undoMessage: string;
	redoMessage: string;
}

const shouldSkipSequencePropsUpdate = (
	remappings: readonly SequenceNodePathRemapping[] | null,
) => {
	return (
		remappings !== null &&
		!remappings.every(
			({oldNodePath, newNodePath, sourceLocations}) =>
				sourceLocations &&
				JSON.stringify(oldNodePath) === JSON.stringify(newNodePath),
		)
	);
};

export type UndoEntryType =
	| 'visual-control'
	| 'default-props'
	| 'sequence-props'
	| 'effect-props'
	// Dead code for now: the Studio selection model cannot mix sequence props and
	// effect props yet, but this will be used once mixed prop selection is enabled.
	| 'keyframe-add'
	| 'keyframe-delete'
	| 'add-effect'
	| 'delete-effect'
	| 'duplicate-effect'
	| 'paste-effects'
	| 'reorder-effect'
	| 'reorder-sequence'
	| 'delete-nodes'
	| 'duplicate-nodes'
	| 'wrap-node'
	| 'unwrap-node'
	| 'precompose-jsx-nodes'
	| 'split-sequences'
	| 'split-video-from-audio'
	| 'insert-basic-captions'
	| 'replace-video-source'
	| 'prerender'
	| 'restore-prerendered-scene'
	| 'insert-composition-element'
	| 'delete-composition'
	| 'rename-composition'
	| 'update-composition-metadata'
	| 'new-composition'
	| 'duplicate-composition'
	| 'move-composition-or-folder'
	| 'new-folder'
	| 'delete-folder'
	| 'rename-folder';

type UndoEntrySnapshot = {
	filePath: string;
	oldContents: string | null;
	newContents: string | null;
	/** 1-based source line for terminal/IDE file links (e.g. path:line). */
	logLine: number;
	nodePathRemappings: SequenceNodePathRemapping[] | null;
};

type UndoEntry = SourceHistoryEntry & {
	filePath: string;
	/** 1-based source line for terminal/IDE file links (e.g. path:line). */
	logLine: number;
	snapshots: UndoEntrySnapshot[];
	description: UndoEntryDescription;
	/** When true, undo/redo file restores call `suppressBundlerUpdateForFile` (skip HMR refresh). */
	suppressHmrOnFileRestore: boolean;
	entryType: UndoEntryType;
	undoRedoNavigation: UndoRedoNavigation | null;
};

const MAX_ENTRIES = 100;
const undoStack: UndoEntry[] = [];
const redoStack: UndoEntry[] = [];
let revision = 0;
let lastEditRevision = 0;
let lastEditId: string | null = null;
const suppressedWrites = new Map<string, number>();
const watchers = new Map<string, {unwatch: () => void}>();
let storedLogLevel: LogLevel = 'info';
let storedRemotionRoot: string | null = null;
let printedUndoHint = false;

export const getSourceHistorySnapshot = (): SourceHistorySnapshot => {
	const describe = ({id, order, operationId}: UndoEntry) => ({
		id,
		order,
		operationId,
	});
	return {
		sessionId: getSourceVersionSessionId(),
		revision,
		lastEditRevision,
		lastEditId,
		undo: undoStack.map(describe),
		redo: redoStack.map(describe),
	};
};

function broadcastState() {
	getLiveEventsListener()?.sendEventToClient({
		type: 'undo-redo-stack-changed',
		history: getSourceHistorySnapshot(),
	});
}

const discardHistoryThroughFile = (stack: UndoEntry[], filePath: string) => {
	for (let index = stack.length - 1; index >= 0; index--) {
		if (
			stack[index].snapshots.some((snapshot) => snapshot.filePath === filePath)
		) {
			stack.splice(0, index + 1);
			return index + 1;
		}
	}

	return 0;
};

const getEntryFilePaths = (entry: UndoEntry) => {
	return entry.snapshots.map((snapshot) => snapshot.filePath);
};

export function pushToUndoStack({
	filePath,
	oldContents,
	newContents,
	logLevel,
	remotionRoot,
	logLine,
	description,
	entryType,
	suppressHmrOnFileRestore,
	nodePathRemappings,
}: {
	filePath: string;
	oldContents: string;
	newContents: string | null;
	logLevel: LogLevel;
	remotionRoot: string;
	logLine: number;
	description: UndoEntryDescription;
	entryType: UndoEntryType;
	suppressHmrOnFileRestore: boolean;
	nodePathRemappings: SequenceNodePathRemapping[] | null;
}) {
	pushTransactionToUndoStack({
		snapshots: [
			{
				filePath,
				oldContents,
				newContents,
				logLine,
				nodePathRemappings,
			},
		],
		logLevel,
		remotionRoot,
		description,
		entryType,
		suppressHmrOnFileRestore,
		undoRedoNavigation: null,
	});
}

export function pushTransactionToUndoStack({
	snapshots,
	logLevel,
	remotionRoot,
	description,
	entryType,
	suppressHmrOnFileRestore,
	undoRedoNavigation,
}: {
	snapshots: UndoEntrySnapshot[];
	logLevel: LogLevel;
	remotionRoot: string;
	description: UndoEntryDescription;
	entryType: UndoEntryType;
	suppressHmrOnFileRestore: boolean;
	undoRedoNavigation: UndoRedoNavigation | null;
}) {
	validateSourceMutation();
	storedLogLevel = logLevel;
	storedRemotionRoot = remotionRoot;

	if (snapshots.length === 0)
		throw new Error('Cannot create an undo entry without snapshots');
	const id = getRequestHistoryId() ?? randomUUID();
	if ([...undoStack, ...redoStack].some((entry) => entry.id === id)) {
		throw new Error('Source edit already exists in the history');
	}

	const registry =
		getSourceVersionSessionId() === null ? null : getFileWatcherRegistry();
	const versions = snapshots.map(({filePath}) => {
		ensureWatching(filePath);
		return registry?.getExternalSourceRevision(filePath) ?? 0;
	});
	const suppression = snapshots.map(
		({filePath}) => suppressedWrites.get(filePath) ?? 0,
	);
	finishHistoryAfterSourceWrite((committed, writtenFiles) => {
		if (!committed) {
			for (const [index, snapshot] of snapshots.entries()) {
				if (suppression[index] > 0) {
					suppressedWrites.set(snapshot.filePath, suppression[index]);
				} else {
					suppressedWrites.delete(snapshot.filePath);
				}
			}

			rollbackSnapshots(
				snapshots.filter((snapshot) => writtenFiles.has(snapshot.filePath)),
				'oldContents',
				suppressHmrOnFileRestore,
			);
			cleanupWatchers();
			return;
		}

		let externallyModified = false;
		const survivingFiles: string[] = [];
		for (const [index, snapshot] of snapshots.entries()) {
			const {filePath, oldContents, newContents, nodePathRemappings} = snapshot;
			if (
				(registry?.getExternalSourceRevision(filePath) ?? 0) !== versions[index]
			) {
				externallyModified = true;
				continue;
			}

			if (
				entryType === 'reorder-effect' ||
				oldContents !== newContents ||
				nodePathRemappings?.some(
					({oldNodePath, newNodePath}) =>
						JSON.stringify(oldNodePath) !== JSON.stringify(newNodePath),
				)
			) {
				survivingFiles.push(filePath);
			}
		}

		if (survivingFiles.length === 0) {
			cleanupWatchers();
			return;
		}

		lastEditRevision = ++revision;
		lastEditId = id;
		redoStack.length = 0;
		if (externallyModified) {
			for (const filePath of survivingFiles) {
				discardHistoryThroughFile(undoStack, filePath);
			}

			cleanupWatchers();
			broadcastState();
			return;
		}

		const entry: UndoEntry = {
			id,
			order: revision,
			operationId: id,
			filePath: snapshots[0].filePath,
			logLine: snapshots[0].logLine,
			snapshots,
			description,
			entryType,
			suppressHmrOnFileRestore,
			undoRedoNavigation,
		};
		undoStack.push(entry);
		for (const snapshot of snapshots) ensureWatching(snapshot.filePath);
		if (undoStack.length > MAX_ENTRIES) undoStack.shift();
		cleanupWatchers();

		RenderInternals.Log.verbose(
			{indent: false, logLevel},
			RenderInternals.chalk.gray(
				`Undo stack: added entry for ${entry.filePath} (${undoStack.length} items)`,
			),
		);
		broadcastState();
	});
}

export function printUndoHint(logLevel: LogLevel) {
	if (!printedUndoHint) {
		printedUndoHint = true;
		const shortcut = process.platform === 'darwin' ? 'Cmd+Z' : 'Ctrl+Z';
		RenderInternals.Log.info(
			{indent: false, logLevel},
			RenderInternals.chalk.gray(`Tip: ${shortcut} in Studio to undo`),
		);
	}
}

export function suppressUndoStackInvalidation(filePath: string) {
	suppressedWrites.set(filePath, (suppressedWrites.get(filePath) ?? 0) + 1);
}

function ensureWatching(filePath: string) {
	if (watchers.has(filePath)) {
		return;
	}

	suppressedWrites.delete(filePath);
	const watcher = installFileWatcher({
		file: filePath,
		existenceOnly: false,
		onChange: () => {
			const count = suppressedWrites.get(filePath) ?? 0;
			if (count > 0) {
				if (count === 1) {
					suppressedWrites.delete(filePath);
				} else {
					suppressedWrites.set(filePath, count - 1);
				}

				return;
			}

			invalidateForFile(filePath);
		},
	});

	watchers.set(filePath, watcher);
}

function invalidateForFile(filePath: string) {
	const removedUndo = discardHistoryThroughFile(undoStack, filePath);
	if (removedUndo > 0) {
		RenderInternals.Log.verbose(
			{indent: false, logLevel: storedLogLevel},
			RenderInternals.chalk.gray(
				`Undo stack: ${filePath} was externally modified, removed ${removedUndo} entries (${undoStack.length} items)`,
			),
		);
	}

	const removedRedo = discardHistoryThroughFile(redoStack, filePath);
	if (removedRedo > 0) {
		RenderInternals.Log.verbose(
			{indent: false, logLevel: storedLogLevel},
			RenderInternals.chalk.gray(
				`Redo stack: ${filePath} was externally modified, removed ${removedRedo} entries (${redoStack.length} items)`,
			),
		);
	}

	cleanupWatchers();

	if (removedUndo > 0 || removedRedo > 0) {
		revision++;
		broadcastState();
	}
}

subscribeToExternalSourceChanges(invalidateForFile);

function cleanupWatchers() {
	const filesInStacks = new Set([
		...undoStack.flatMap(getEntryFilePaths),
		...redoStack.flatMap(getEntryFilePaths),
	]);
	for (const [filePath, watcher] of watchers) {
		if (!filesInStacks.has(filePath)) {
			watcher.unwatch();
			watchers.delete(filePath);
			suppressedWrites.delete(filePath);
		}
	}
}

function emitVisualControlChanges(fileContents: string) {
	try {
		const ast = parseAst(fileContents);
		const values = readVisualControlValues(ast);
		if (values.length > 0) {
			waitForLiveEventsListener().then((listener) => {
				listener.sendEventToClient({
					type: 'visual-control-values-changed',
					values,
				});
			});
		}
	} catch {
		// File might not contain visual controls or might not be parseable
	}
}

function logFileAction(action: string, filePath: string, logLine: number) {
	const locationLabel =
		storedRemotionRoot !== null
			? formatLogFileLocation({
					remotionRoot: storedRemotionRoot,
					absolutePath: filePath,
					line: logLine,
				})
			: `${filePath}:${logLine}`;
	RenderInternals.Log.info(
		{indent: false, logLevel: storedLogLevel},
		`${RenderInternals.chalk.blueBright(`${locationLabel}`)} ${action}`,
	);
}

type Contents = 'oldContents' | 'newContents';

function restoreSnapshot(
	snapshot: UndoEntrySnapshot,
	contents: Contents,
	suppressHmr: boolean,
) {
	const {filePath, nodePathRemappings} = snapshot;
	suppressUndoStackInvalidation(filePath);
	if (suppressHmr) suppressBundlerUpdateForFile(filePath);
	if (snapshot[contents] === null) {
		prepareBundlerForFileWrite(filePath, null);
		rmSync(filePath, {force: true});
		getFileWatcherRegistry().recordSourceWrite(filePath, null);
		notifyBundlerOfFileChange(filePath, null);
	} else {
		writeFileAndNotifyFileWatchers({
			file: filePath,
			content: snapshot[contents],
			originatorClientId: undefined,
			metadata: {
				skipSequencePropsUpdate:
					shouldSkipSequencePropsUpdate(nodePathRemappings),
			},
		});
	}
}

function rollbackSnapshots(
	snapshots: UndoEntrySnapshot[],
	contents: Contents,
	suppressHmr: boolean,
) {
	const written = contents === 'oldContents' ? 'newContents' : 'oldContents';
	withSourceMutationGuard(null, null, () => {
		for (const snapshot of [...snapshots].reverse()) {
			if (snapshot.oldContents === snapshot.newContents) continue;
			try {
				const current = existsSync(snapshot.filePath)
					? readFileSync(snapshot.filePath, 'utf8')
					: null;
				if (current === snapshot[written])
					restoreSnapshot(snapshot, contents, suppressHmr);
				else if (current !== snapshot[contents])
					invalidateForFile(snapshot.filePath);
			} catch {
				invalidateForFile(snapshot.filePath);
			}
		}
	});
}

export function replaySourceHistory(
	direction: 'undo' | 'redo',
	expectedEntryId: string | null,
): UndoResponse {
	const isUndo = direction === 'undo';
	const from = isUndo ? undoStack : redoStack;
	const to = isUndo ? redoStack : undoStack;
	const entry = from.at(-1);
	if (!entry) return {success: false, reason: `Nothing to ${direction}`};
	const registry = getFileWatcherRegistry();
	for (const snapshot of entry.snapshots)
		registry.getExternalSourceRevision(snapshot.filePath);
	validateSourceMutation();
	if (
		entry !== from.at(-1) ||
		(expectedEntryId !== null && entry.id !== expectedEntryId)
	) {
		return {success: false, reason: 'Source history has changed'};
	}

	const contents = isUndo ? 'oldContents' : 'newContents';
	const snapshots = isUndo
		? entry.snapshots.map((snapshot) => {
				if (snapshot.newContents !== null || !existsSync(snapshot.filePath))
					return snapshot;
				return {
					...snapshot,
					newContents: readFileSync(snapshot.filePath, 'utf8'),
				};
			})
		: entry.snapshots;
	const files = snapshots.flatMap(({filePath, nodePathRemappings}) => {
		if (nodePathRemappings === null) return [];
		if (!isUndo)
			return [{absolutePath: filePath, remappings: nodePathRemappings}];
		return [
			{
				absolutePath: filePath,
				remappings: nodePathRemappings.map(
					(remapping): SequenceNodePathRemapping => ({
						...(remapping.effectsOnly ? {effectsOnly: true as const} : {}),
						oldNodePath: remapping.newNodePath,
						newNodePath: remapping.oldNodePath,
						...(remapping.newJsxName === undefined
							? {}
							: {oldJsxName: remapping.newJsxName}),
						...(remapping.oldJsxName === undefined
							? {}
							: {newJsxName: remapping.oldJsxName}),
						...(remapping.sourceLocations
							? {
									sourceLocations: {
										before: remapping.sourceLocations.after,
										after: remapping.sourceLocations.before,
									},
								}
							: {}),
					}),
				),
			},
		];
	});
	const attempted: UndoEntrySnapshot[] = [];
	const rollbackContents = isUndo ? 'newContents' : 'oldContents';
	try {
		for (const snapshot of snapshots) {
			registry.getExternalSourceRevision(snapshot.filePath);
			if (from.at(-1) !== entry) break;
			if (snapshot.oldContents === snapshot.newContents) continue;
			attempted.push(snapshot);
			restoreSnapshot(snapshot, contents, entry.suppressHmrOnFileRestore);
		}

		for (const snapshot of snapshots) {
			registry.getExternalSourceRevision(snapshot.filePath);
		}

		validateSourceMutation();
	} catch (err) {
		rollbackSnapshots(
			attempted,
			rollbackContents,
			entry.suppressHmrOnFileRestore,
		);
		throw err;
	}

	if (from.at(-1) !== entry) {
		rollbackSnapshots(
			attempted,
			rollbackContents,
			entry.suppressHmrOnFileRestore,
		);
		return {success: false, reason: 'Source history has changed'};
	}

	from.pop();
	to.push({
		...entry,
		snapshots,
		order: ++revision,
		operationId: getRequestHistoryId() ?? randomUUID(),
	});
	if (to.length > MAX_ENTRIES) {
		to.shift();
		cleanupWatchers();
	}

	const nodePathMutation =
		files.length === 0
			? null
			: publishCommittedSequenceNodePathMutation(
					files,
					null,
					entry.suppressHmrOnFileRestore,
				);
	logFileAction(
		isUndo ? entry.description.undoMessage : entry.description.redoMessage,
		entry.filePath,
		entry.logLine,
	);
	if (entry.entryType === 'visual-control') {
		for (const snapshot of entry.snapshots) {
			const value = snapshot[contents];
			if (value !== null) emitVisualControlChanges(value);
		}
	}

	broadcastState();
	return {
		success: true,
		nodePathMutation,
		route:
			(isUndo
				? entry.undoRedoNavigation?.undoRoute
				: entry.undoRedoNavigation?.redoRoute) ?? null,
	};
}

export function discardRedoHistory(
	sessionId: string,
	expectedRevision: number,
) {
	if (
		sessionId !== getSourceVersionSessionId() ||
		expectedRevision !== revision ||
		redoStack.length === 0
	)
		return;
	redoStack.length = 0;
	revision++;
	cleanupWatchers();
	broadcastState();
}

/*
 * Keep stack accessors typed as readonly arrays so callers can only inspect
 * whether undo/redo is available and which file represents the top entry.
 */
export function getUndoStack(): readonly UndoEntry[] {
	return undoStack;
}

export function getRedoStack(): readonly UndoEntry[] {
	return redoStack;
}

export function clearUndoStackForTests() {
	revision = 0;
	lastEditRevision = 0;
	lastEditId = null;
	undoStack.length = 0;
	redoStack.length = 0;
	suppressedWrites.clear();
	cleanupWatchers();
}
