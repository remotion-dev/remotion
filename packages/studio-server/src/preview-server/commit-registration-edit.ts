import {existsSync, readFileSync} from 'node:fs';
import type {CodemodNodeResult} from '@remotion/codemods';
import type {LogLevel} from '@remotion/renderer';
import type {UndoRedoNavigation} from '@remotion/studio-shared';
import {commitSourceEdits} from './commit-source-edits';

const registrationActions = {
	'new-composition': 'adding composition',
	'delete-composition': 'deleting composition',
	'duplicate-composition': 'duplicating composition',
	'rename-composition': 'renaming composition',
	'new-folder': 'adding folder',
	'delete-folder': 'deleting folder',
	'rename-folder': 'renaming folder',
	'update-composition-metadata': 'updating composition metadata',
};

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
	entryType: keyof typeof registrationActions;
	undoRedoNavigation: UndoRedoNavigation | null;
}) => {
	for (const change of result.changes) {
		const currentContents = existsSync(change.filePath)
			? readFileSync(change.filePath, 'utf-8')
			: null;
		if (currentContents !== change.previousContents) {
			throw new Error(
				`Source changed before ${registrationActions[entryType]}: ${change.filePath}`,
			);
		}
	}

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
	return commitSourceEdits({
		snapshots,
		logLevel,
		remotionRoot,
		actionLabel,
		entryType,
		suppressHmr: false,
		clientId: undefined,
		undoRedoNavigation,
	});
};
