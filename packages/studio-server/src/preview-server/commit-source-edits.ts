import type {LogLevel} from '@remotion/renderer';
import type {UndoRedoNavigation} from '@remotion/studio-shared';
import {writeFileAndNotifyFileWatchers} from '../file-watcher';
import {broadcastSequenceNodePathMutation} from './sequence-node-path-mutation';
import {
	pushTransactionToUndoStack,
	suppressUndoStackInvalidation,
	type UndoEntrySnapshot,
	type UndoEntryType,
} from './undo-stack';
import {suppressBundlerUpdateForFile} from './watch-ignore-next-change';

export type SourceEditSnapshot = UndoEntrySnapshot & {newContents: string};

export const commitSourceEdits = ({
	snapshots,
	logLevel,
	remotionRoot,
	actionLabel,
	entryType,
	clientId,
	suppressHmr,
	undoRedoNavigation,
}: {
	snapshots: SourceEditSnapshot[];
	logLevel: LogLevel;
	remotionRoot: string;
	actionLabel: string;
	entryType: UndoEntryType;
	clientId: string | undefined;
	suppressHmr: boolean;
	undoRedoNavigation: UndoRedoNavigation | null;
}) => {
	pushTransactionToUndoStack({
		snapshots,
		logLevel,
		remotionRoot,
		actionLabel,
		entryType,
		suppressHmrOnFileRestore: suppressHmr,
		undoRedoNavigation,
	});

	for (const {filePath, newContents, nodePathRemappings} of snapshots) {
		suppressUndoStackInvalidation(filePath);
		if (suppressHmr) {
			suppressBundlerUpdateForFile(filePath);
		}

		writeFileAndNotifyFileWatchers({
			file: filePath,
			content: newContents,
			originatorClientId: clientId,
			metadata: nodePathRemappings ? {skipSequencePropsUpdate: true} : null,
		});
	}

	const files = snapshots.flatMap(({filePath, nodePathRemappings}) =>
		nodePathRemappings
			? [{absolutePath: filePath, remappings: nodePathRemappings}]
			: [],
	);
	return files.length
		? broadcastSequenceNodePathMutation(files, null, suppressHmr)
		: null;
};
