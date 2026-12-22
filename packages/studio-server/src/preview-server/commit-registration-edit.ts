import type {CodemodNodeResult} from '@remotion/codemods';
import type {LogLevel} from '@remotion/renderer';
import type {UndoRedoNavigation} from '@remotion/studio-shared';
import {writeFileAndNotifyFileWatchers} from '../file-watcher';
import {broadcastSequenceNodePathMutation} from './sequence-node-path-mutation';
import {
	pushTransactionToUndoStack,
	suppressUndoStackInvalidation,
	type UndoEntryType,
} from './undo-stack';

export const commitRegistrationEdit = ({
	result,
	filePath,
	logLine,
	logLevel,
	remotionRoot,
	actionLabel,
	entryType,
	undoRedoNavigation,
}: {
	result: CodemodNodeResult;
	filePath: string;
	logLine: number;
	logLevel: LogLevel;
	remotionRoot: string;
	actionLabel: string;
	entryType: UndoEntryType;
	undoRedoNavigation: UndoRedoNavigation | null;
}) => {
	const snapshots = result.changes.map((change) => {
		if (change.nextContents === null) {
			throw new Error(
				'A composition registration edit cannot remove source files',
			);
		}

		const remappings = result.nodePathRemappings
			.filter((entry) => entry.filePath === change.filePath)
			.map(({filePath: _filePath, ...remapping}) => remapping);
		return {
			filePath: change.filePath,
			oldContents: change.previousContents,
			newContents: change.nextContents,
			logLine: change.filePath === filePath ? logLine : 1,
			nodePathRemappings: remappings.length ? remappings : null,
		};
	});
	pushTransactionToUndoStack({
		snapshots,
		logLevel,
		remotionRoot,
		actionLabel,
		entryType,
		suppressHmrOnFileRestore: false,
		undoRedoNavigation,
	});

	for (const snapshot of snapshots) {
		suppressUndoStackInvalidation(snapshot.filePath);
		writeFileAndNotifyFileWatchers({
			file: snapshot.filePath,
			content: snapshot.newContents,
			originatorClientId: undefined,
			metadata: snapshot.nodePathRemappings
				? {skipSequencePropsUpdate: true}
				: null,
		});
	}

	const files = snapshots.flatMap(
		({filePath: absolutePath, nodePathRemappings}) =>
			nodePathRemappings
				? [{absolutePath, remappings: nodePathRemappings}]
				: [],
	);
	return files.length ? broadcastSequenceNodePathMutation(files, null) : null;
};
