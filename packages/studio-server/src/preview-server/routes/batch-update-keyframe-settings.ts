import {readFileSync} from 'node:fs';
import type {LogLevel} from '@remotion/renderer';
import {RenderInternals} from '@remotion/renderer';
import type {
	BatchUpdateEffectKeyframeSettings,
	BatchUpdateKeyframeSettingsRequest,
	BatchUpdateKeyframeSettingsResponse,
	BatchUpdateSequenceKeyframeSettings,
	KeyframeMutationResult,
} from '@remotion/studio-shared';
import {
	updateEffectKeyframes,
	updateSequenceKeyframes,
} from '../../codemods/update-keyframes/update-keyframes';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import type {ApiHandler} from '../api-types';
import {
	printUndoHint,
	pushTransactionToUndoStack,
	suppressUndoStackInvalidation,
} from '../undo-stack';
import {suppressBundlerUpdateForFile} from '../watch-ignore-next-change';
import {
	getKeyframeMutationResults,
	type KeyframeMutationTarget,
} from './get-keyframe-mutation-results';
import {logEffectUpdate} from './log-updates/log-effect-update';
import {logUpdate} from './log-updates/log-update';
import {withSourceFileWriteQueue} from './source-file-write-queue';

type ResolvedSequenceUpdate = BatchUpdateSequenceKeyframeSettings & {
	fileRelativeToRoot: string;
};

type ResolvedEffectUpdate = BatchUpdateEffectKeyframeSettings & {
	fileRelativeToRoot: string;
};

type FileGroup = {
	sequenceKeyframes: ResolvedSequenceUpdate[];
	effectKeyframes: ResolvedEffectUpdate[];
};

type UndoSnapshot = {
	filePath: string;
	oldContents: string;
	newContents: string;
	logLine: number;
};

type SequenceLog = {
	fileRelativeToRoot: string;
	line: number;
	key: string;
	oldValueString: string;
	newValueString: string;
	formatted: boolean;
};

type EffectLog = {
	fileRelativeToRoot: string;
	line: number;
	effectName: string;
	propKey: string;
	oldValueString: string;
	newValueString: string;
	formatted: boolean;
};

const groupBy = <T>(items: T[], getKey: (item: T) => string): T[][] => {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		const key = getKey(item);
		const group = groups.get(key) ?? [];
		group.push(item);
		groups.set(key, group);
	}

	return [...groups.values()];
};

export const batchUpdateKeyframeSettings = ({
	sequenceKeyframes,
	effectKeyframes,
	clientId,
	remotionRoot,
	logLevel,
}: BatchUpdateKeyframeSettingsRequest & {
	remotionRoot: string;
	logLevel: LogLevel;
}): BatchUpdateKeyframeSettingsResponse => {
	const totalUpdates = sequenceKeyframes.length + effectKeyframes.length;
	if (totalUpdates === 0) {
		throw new Error('No keyframe settings updates were specified');
	}

	const fileGroups = new Map<string, FileGroup>();
	for (const update of sequenceKeyframes) {
		const {absolutePath, fileRelativeToRoot} = resolveFileInsideProject({
			remotionRoot,
			fileName: update.fileName,
			action: 'modify',
		});
		const group = fileGroups.get(absolutePath) ?? {
			sequenceKeyframes: [],
			effectKeyframes: [],
		};
		group.sequenceKeyframes.push({...update, fileRelativeToRoot});
		fileGroups.set(absolutePath, group);
	}

	for (const update of effectKeyframes) {
		const {absolutePath, fileRelativeToRoot} = resolveFileInsideProject({
			remotionRoot,
			fileName: update.fileName,
			action: 'modify',
		});
		const group = fileGroups.get(absolutePath) ?? {
			sequenceKeyframes: [],
			effectKeyframes: [],
		};
		group.effectKeyframes.push({...update, fileRelativeToRoot});
		fileGroups.set(absolutePath, group);
	}

	const snapshots: UndoSnapshot[] = [];
	const resultsByFile = new Map<string, KeyframeMutationResult[]>();
	const sequenceLogs: SequenceLog[] = [];
	const effectLogs: EffectLog[] = [];
	for (const [absolutePath, group] of fileGroups) {
		const fileContents = readFileSync(absolutePath, 'utf-8');
		let output = fileContents;
		let firstLogLine = Number.POSITIVE_INFINITY;
		const targets: KeyframeMutationTarget[] = [];

		for (const updates of groupBy(group.sequenceKeyframes, (update) =>
			JSON.stringify(update.nodePath.nodePath),
		)) {
			const firstUpdate = updates[0];
			const result = updateSequenceKeyframes({
				input: output,
				nodePath: firstUpdate.nodePath.nodePath,
				schema: firstUpdate.schema,
				videoConfigValues: firstUpdate.nodePath.videoConfigValues,
				updates: updates.map((update) => ({
					key: update.key,
					operation: update.settings,
				})),
			});
			output = result.output;
			targets.push({
				nodePath: {
					...firstUpdate.nodePath,
					absolutePath,
					nodePath: result.updatedNode.nodePath,
				},
				effectIndex: null,
				keys: [...new Set(updates.map((update) => update.key))],
			});
			firstLogLine = Math.min(firstLogLine, result.logLine);

			for (const [index, update] of updates.entries()) {
				sequenceLogs.push({
					fileRelativeToRoot: update.fileRelativeToRoot,
					line: result.logLine,
					key: update.key,
					oldValueString: result.oldValueStrings[index],
					newValueString: result.newValueStrings[index],
					formatted: result.formatted,
				});
			}
		}

		for (const updates of groupBy(
			group.effectKeyframes,
			(update) =>
				`${JSON.stringify(update.sequenceNodePath.nodePath)}:${
					update.effectIndex
				}`,
		)) {
			const firstUpdate = updates[0];
			const result = updateEffectKeyframes({
				input: output,
				sequenceNodePath: firstUpdate.sequenceNodePath.nodePath,
				effectIndex: firstUpdate.effectIndex,
				schema: firstUpdate.schema,
				videoConfigValues: firstUpdate.sequenceNodePath.videoConfigValues,
				updates: updates.map((update) => ({
					key: update.key,
					operation: update.settings,
				})),
			});
			output = result.output;
			targets.push({
				nodePath: {
					...firstUpdate.sequenceNodePath,
					absolutePath,
					nodePath: result.updatedEffect.nodePath,
				},
				effectIndex: firstUpdate.effectIndex,
				keys: [...new Set(updates.map((update) => update.key))],
			});
			firstLogLine = Math.min(firstLogLine, result.logLine);

			for (const [index, update] of updates.entries()) {
				effectLogs.push({
					fileRelativeToRoot: update.fileRelativeToRoot,
					line: result.logLine,
					effectName: result.effectCallee,
					propKey: update.key,
					oldValueString: result.oldValueStrings[index],
					newValueString: result.newValueStrings[index],
					formatted: result.formatted,
				});
			}
		}

		resultsByFile.set(
			absolutePath,
			getKeyframeMutationResults({fileContents: output, targets}),
		);

		snapshots.push({
			filePath: absolutePath,
			oldContents: fileContents,
			newContents: output,
			logLine: Number.isFinite(firstLogLine) ? firstLogLine : 1,
		});
	}

	pushTransactionToUndoStack({
		snapshots: snapshots.map((snapshot) => ({
			...snapshot,
			nodePathRemappings: null,
		})),
		logLevel,
		remotionRoot,
		description:
			totalUpdates === 1
				? {
						undoMessage: '↩️  Keyframe settings reverted',
						redoMessage: '↪️  Keyframe settings updated',
					}
				: {
						undoMessage: `↩️  ${totalUpdates} keyframe settings reverted`,
						redoMessage: `↪️  ${totalUpdates} keyframe settings updated`,
					},
		entryType: sequenceKeyframes.length > 0 ? 'sequence-props' : 'effect-props',
		suppressHmrOnFileRestore: true,
		undoRedoNavigation: null,
	});

	const results: KeyframeMutationResult[] = [];
	for (const snapshot of snapshots) {
		suppressUndoStackInvalidation(snapshot.filePath);
		suppressBundlerUpdateForFile(snapshot.filePath);
		const sourceVersion = writeFileAndNotifyFileWatchers({
			file: snapshot.filePath,
			content: snapshot.newContents,
			originatorClientId: clientId,
			metadata: null,
		});
		for (const result of resultsByFile.get(snapshot.filePath) ?? []) {
			results.push({...result, sourceVersion});
		}
	}

	for (const log of sequenceLogs) {
		logUpdate({
			...log,
			defaultValueString: null,
			logLevel,
			removedProps: [],
			addedProps: [],
		});
	}

	for (const log of effectLogs) {
		logEffectUpdate({
			...log,
			defaultValueString: null,
			logLevel,
			removedProps: [],
			addedProps: [],
		});
	}

	printUndoHint(logLevel);
	return {success: true, results};
};

export const batchUpdateKeyframeSettingsHandler: ApiHandler<
	BatchUpdateKeyframeSettingsRequest,
	BatchUpdateKeyframeSettingsResponse
> = ({input, remotionRoot, logLevel}) =>
	withSourceFileWriteQueue(() => {
		RenderInternals.Log.trace(
			{indent: false, logLevel},
			`[batch-update-keyframe-settings] Received ${input.sequenceKeyframes.length + input.effectKeyframes.length} update(s)`,
		);

		return batchUpdateKeyframeSettings({
			...input,
			remotionRoot,
			logLevel,
		});
	});
