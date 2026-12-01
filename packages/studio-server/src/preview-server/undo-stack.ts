import {existsSync, rmSync, readFileSync} from 'node:fs';
import type {LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import type {
	RedoResponse,
	SequenceNodePathRemapping,
	UndoRedoNavigation,
	UndoResponse,
	EventSourceEvent,
} from '@remotion/studio-shared';
import {parseAst} from '../codemods/parse-ast';
import {readVisualControlValues} from '../codemods/read-visual-control-values';
import {
	installFileWatcher,
	getFileWatcherRegistry,
	subscribeToExternalSourceChanges,
	writeFileAndNotifyFileWatchers,
} from '../file-watcher';
import {formatLogFileLocation} from './format-log-file-location';
import {waitForLiveEventsListener} from './live-events';
import {broadcastSequenceNodePathMutation} from './sequence-node-path-mutation';
import {
	getSourceHistoryRequest,
	validateSourceMutation,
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

type UndoEntry = {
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
const suppressedWrites = new Map<string, number>();
const watchers = new Map<string, {unwatch: () => void}>();
let storedLogLevel: LogLevel = 'info';
let storedRemotionRoot: string | null = null;
let printedUndoHint = false;

type HistoryAction = NonNullable<
	Extract<EventSourceEvent, {type: 'undo-redo-stack-changed'}>['historyAction']
>['type'];
function broadcastState(action: HistoryAction | null) {
	const undoFile =
		undoStack.length > 0 ? undoStack[undoStack.length - 1].filePath : null;
	const redoFile =
		redoStack.length > 0 ? redoStack[redoStack.length - 1].filePath : null;
	const history = getSourceHistoryRequest();
	if (history && action !== null)
		history.changed = action !== 'discard-last-undo';

	waitForLiveEventsListener().then((listener) => {
		listener.sendEventToClient({
			type: 'undo-redo-stack-changed',
			undoFile,
			redoFile,
			historyAction:
				action === null
					? null
					: {
							type: action,
							originatorClientId: history?.clientId ?? null,
							revision: history?.revision ?? null,
						},
		});
	});
}

const entryTouchesFile = (entry: UndoEntry, filePath: string) => {
	return entry.snapshots.some((snapshot) => snapshot.filePath === filePath);
};

const getEntryFilePaths = (entry: UndoEntry) => {
	return entry.snapshots.map((snapshot) => snapshot.filePath);
};

const makeUndoEntry = ({
	snapshots,
	description,
	entryType,
	suppressHmrOnFileRestore,
	undoRedoNavigation,
}: {
	snapshots: UndoEntrySnapshot[];
	description: UndoEntryDescription;
	entryType: UndoEntryType;
	suppressHmrOnFileRestore: boolean;
	undoRedoNavigation: UndoRedoNavigation | null;
}): UndoEntry => {
	if (snapshots.length === 0) {
		throw new Error('Cannot create an undo entry without snapshots');
	}

	return {
		filePath: snapshots[0].filePath,
		logLine: snapshots[0].logLine,
		snapshots,
		description,
		entryType,
		suppressHmrOnFileRestore,
		undoRedoNavigation,
	};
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
	snapshots: Array<{
		filePath: string;
		oldContents: string | null;
		newContents: string | null;
		logLine: number;
		nodePathRemappings: SequenceNodePathRemapping[] | null;
	}>;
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

	const entry = makeUndoEntry({
		snapshots,
		description,
		entryType,
		suppressHmrOnFileRestore,
		undoRedoNavigation,
	});
	undoStack.push(entry);
	const evictedUndo = undoStack.length > MAX_ENTRIES ? undoStack.shift() : null;
	const discardedRedo = redoStack.splice(0);
	if (evictedUndo || discardedRedo.length > 0) {
		cleanupWatchers();
	}

	RenderInternals.Log.verbose(
		{indent: false, logLevel},
		RenderInternals.chalk.gray(
			`Undo stack: added entry for ${entry.filePath} (${undoStack.length} items)`,
		),
	);

	for (const filePath of getEntryFilePaths(entry)) {
		ensureWatching(filePath);
	}

	broadcastState('edit');
	return () => {
		if (undoStack.at(-1) !== entry || redoStack.length > 0) return;
		undoStack.pop();
		if (evictedUndo) undoStack.unshift(evictedUndo);
		redoStack.push(...discardedRedo);

		for (const filePath of getEntryFilePaths(entry)) {
			const count = suppressedWrites.get(filePath) ?? 0;
			if (count <= 1) {
				suppressedWrites.delete(filePath);
			} else {
				suppressedWrites.set(filePath, count - 1);
			}
		}

		for (const previous of evictedUndo
			? [evictedUndo, ...discardedRedo]
			: discardedRedo) {
			for (const filePath of getEntryFilePaths(previous))
				ensureWatching(filePath);
		}

		cleanupWatchers();
		broadcastState('discard-last-undo');
	};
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

export function pushToRedoStack({
	filePath,
	oldContents,
	newContents,
	logLine,
	description,
	entryType,
	suppressHmrOnFileRestore,
}: {
	filePath: string;
	oldContents: string;
	newContents: string | null;
	logLine: number;
	description: UndoEntryDescription;
	entryType: UndoEntryType;
	suppressHmrOnFileRestore: boolean;
}) {
	const entry = makeUndoEntry({
		snapshots: [
			{
				filePath,
				oldContents,
				newContents,
				logLine,
				nodePathRemappings: null,
			},
		],
		description,
		entryType,
		suppressHmrOnFileRestore,
		undoRedoNavigation: null,
	});
	redoStack.push(entry);
	if (redoStack.length > MAX_ENTRIES) {
		redoStack.shift();
		cleanupWatchers();
	}

	RenderInternals.Log.verbose(
		{indent: false, logLevel: storedLogLevel},
		RenderInternals.chalk.gray(
			`Redo stack: added entry for ${entry.filePath} (${redoStack.length} items)`,
		),
	);

	for (const watchedFilePath of getEntryFilePaths(entry)) {
		ensureWatching(watchedFilePath);
	}

	broadcastState(null);
}

export function suppressUndoStackInvalidation(filePath: string) {
	suppressedWrites.set(filePath, (suppressedWrites.get(filePath) ?? 0) + 1);
}

function ensureWatching(filePath: string) {
	if (watchers.has(filePath)) {
		return;
	}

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
	let changed = false;

	let lastUndoIndex = -1;
	for (let i = undoStack.length - 1; i >= 0; i--) {
		if (entryTouchesFile(undoStack[i], filePath)) {
			lastUndoIndex = i;
			break;
		}
	}

	if (lastUndoIndex !== -1) {
		const removed = lastUndoIndex + 1;
		undoStack.splice(0, removed);
		changed = true;
		RenderInternals.Log.verbose(
			{indent: false, logLevel: storedLogLevel},
			RenderInternals.chalk.gray(
				`Undo stack: ${filePath} was externally modified, removed ${removed} entries (${undoStack.length} items)`,
			),
		);
	}

	let lastRedoIndex = -1;
	for (let i = redoStack.length - 1; i >= 0; i--) {
		if (entryTouchesFile(redoStack[i], filePath)) {
			lastRedoIndex = i;
			break;
		}
	}

	if (lastRedoIndex !== -1) {
		const removed = lastRedoIndex + 1;
		redoStack.splice(0, removed);
		changed = true;
		RenderInternals.Log.verbose(
			{indent: false, logLevel: storedLogLevel},
			RenderInternals.chalk.gray(
				`Redo stack: ${filePath} was externally modified, removed ${removed} entries (${redoStack.length} items)`,
			),
		);
	}

	cleanupWatchers();

	if (changed) {
		broadcastState(null);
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

export function popUndo(): UndoResponse {
	for (const snapshot of undoStack.at(-1)?.snapshots ?? [])
		getFileWatcherRegistry().getExternalSourceRevision(snapshot.filePath);
	validateSourceMutation();
	const entry = undoStack.pop();
	if (!entry) {
		return {success: false, reason: 'Nothing to undo'};
	}

	const redoSnapshots = entry.snapshots.map((snapshot) => {
		return {
			...snapshot,
			newContents:
				snapshot.newContents ??
				(existsSync(snapshot.filePath)
					? readFileSync(snapshot.filePath, 'utf-8')
					: null),
		};
	});
	redoStack.push(
		makeUndoEntry({
			snapshots: redoSnapshots,
			description: entry.description,
			entryType: entry.entryType,
			suppressHmrOnFileRestore: entry.suppressHmrOnFileRestore,
			undoRedoNavigation: entry.undoRedoNavigation,
		}),
	);
	if (redoStack.length > MAX_ENTRIES) {
		redoStack.shift();
		cleanupWatchers();
	}

	const files = entry.snapshots.flatMap((snapshot) => {
		if (snapshot.nodePathRemappings === null) {
			return [];
		}

		return [
			{
				absolutePath: snapshot.filePath,
				remappings: snapshot.nodePathRemappings.map(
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
	const nodePathMutation =
		files.length === 0
			? null
			: broadcastSequenceNodePathMutation(
					files,
					null,
					entry.suppressHmrOnFileRestore,
				);

	for (const snapshot of redoSnapshots) {
		if (snapshot.oldContents === snapshot.newContents) {
			continue;
		}

		suppressUndoStackInvalidation(snapshot.filePath);
		if (entry.suppressHmrOnFileRestore) {
			suppressBundlerUpdateForFile(snapshot.filePath);
		}

		if (snapshot.oldContents === null) {
			prepareBundlerForFileWrite(snapshot.filePath, null);
			rmSync(snapshot.filePath, {force: true});
			getFileWatcherRegistry().recordSourceWrite(snapshot.filePath, null);
			notifyBundlerOfFileChange(snapshot.filePath, null);
		} else {
			writeFileAndNotifyFileWatchers({
				file: snapshot.filePath,
				content: snapshot.oldContents,
				originatorClientId: undefined,
				metadata: {
					skipSequencePropsUpdate: shouldSkipSequencePropsUpdate(
						snapshot.nodePathRemappings,
					),
				},
			});
		}
	}

	RenderInternals.Log.verbose(
		{indent: false, logLevel: storedLogLevel},
		RenderInternals.chalk.gray(
			`Undo: restored ${entry.filePath} (undo: ${undoStack.length}, redo: ${redoStack.length})`,
		),
	);
	logFileAction(entry.description.undoMessage, entry.filePath, entry.logLine);

	if (entry.entryType === 'visual-control') {
		for (const snapshot of entry.snapshots) {
			if (snapshot.oldContents !== null) {
				emitVisualControlChanges(snapshot.oldContents);
			}
		}
	}

	for (const filePath of getEntryFilePaths(entry)) {
		ensureWatching(filePath);
	}

	broadcastState('undo');
	return {
		success: true,
		nodePathMutation,
		route: entry.undoRedoNavigation?.undoRoute ?? null,
	};
}

export function popRedo(): RedoResponse {
	for (const snapshot of redoStack.at(-1)?.snapshots ?? [])
		getFileWatcherRegistry().getExternalSourceRevision(snapshot.filePath);
	validateSourceMutation();
	const entry = redoStack.pop();
	if (!entry) {
		return {success: false, reason: 'Nothing to redo'};
	}

	const snapshotsWithNewContents: Array<
		UndoEntrySnapshot & {newContents: string}
	> = [];
	for (const snapshot of entry.snapshots) {
		if (snapshot.newContents === null) {
			cleanupWatchers();
			return {success: false, reason: 'Redo entry is incomplete'};
		}

		snapshotsWithNewContents.push({
			...snapshot,
			newContents: snapshot.newContents,
		});
	}

	undoStack.push(
		makeUndoEntry({
			snapshots: snapshotsWithNewContents,
			description: entry.description,
			entryType: entry.entryType,
			suppressHmrOnFileRestore: entry.suppressHmrOnFileRestore,
			undoRedoNavigation: entry.undoRedoNavigation,
		}),
	);
	if (undoStack.length > MAX_ENTRIES) {
		undoStack.shift();
		cleanupWatchers();
	}

	const files = snapshotsWithNewContents.flatMap((snapshot) => {
		if (snapshot.nodePathRemappings === null) {
			return [];
		}

		return [
			{
				absolutePath: snapshot.filePath,
				remappings: snapshot.nodePathRemappings,
			},
		];
	});
	const nodePathMutation =
		files.length === 0
			? null
			: broadcastSequenceNodePathMutation(
					files,
					null,
					entry.suppressHmrOnFileRestore,
				);

	for (const snapshot of snapshotsWithNewContents) {
		if (snapshot.oldContents === snapshot.newContents) {
			continue;
		}

		suppressUndoStackInvalidation(snapshot.filePath);
		if (entry.suppressHmrOnFileRestore) {
			suppressBundlerUpdateForFile(snapshot.filePath);
		}

		writeFileAndNotifyFileWatchers({
			file: snapshot.filePath,
			content: snapshot.newContents,
			originatorClientId: undefined,
			metadata: {
				skipSequencePropsUpdate: shouldSkipSequencePropsUpdate(
					snapshot.nodePathRemappings,
				),
			},
		});
	}

	RenderInternals.Log.verbose(
		{indent: false, logLevel: storedLogLevel},
		RenderInternals.chalk.gray(
			`Redo: restored ${entry.filePath} (undo: ${undoStack.length}, redo: ${redoStack.length})`,
		),
	);
	logFileAction(entry.description.redoMessage, entry.filePath, entry.logLine);

	if (entry.entryType === 'visual-control') {
		for (const snapshot of entry.snapshots) {
			if (snapshot.newContents !== null) {
				emitVisualControlChanges(snapshot.newContents);
			}
		}
	}

	for (const filePath of getEntryFilePaths(entry)) {
		ensureWatching(filePath);
	}

	broadcastState('redo');
	return {
		success: true,
		nodePathMutation,
		route: entry.undoRedoNavigation?.redoRoute ?? null,
	};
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

export function discardRedoHistory() {
	if (redoStack.length === 0) return;
	redoStack.length = 0;
	cleanupWatchers();
	broadcastState('discard-redo');
}

export function clearUndoStackForTests() {
	undoStack.length = 0;
	redoStack.length = 0;
	suppressedWrites.clear();
	cleanupWatchers();
}
