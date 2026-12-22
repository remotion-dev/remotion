import {readFileSync} from 'node:fs';
import type {File} from '@babel/types';
import {CodemodsInternals} from '@remotion/codemods';
import {RenderInternals} from '@remotion/renderer';
import type {
	SaveMultipleEffectPropsEdit,
	SaveMultipleEffectPropsRequest,
	SaveMultipleEffectPropsResponse,
	SaveMultipleEffectPropsResult,
	SequenceNodePathRemapping,
} from '@remotion/studio-shared';
import {getAllSchemaKeys} from '@remotion/studio-shared';
import {parseAst} from '../../codemods/parse-ast';
import {
	type EffectPropUpdate,
	type UpdateEffectPropsResult,
	updateEffectProps,
} from '../../codemods/update-effect-props/update-effect-props';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import {
	getVideoConfigIdentifiers,
	resolveVideoConfigIdentifierValues,
} from '../../helpers/video-config-values';
import type {ApiHandler} from '../api-types';
import {broadcastSequenceNodePathMutation} from '../sequence-node-path-mutation';
import {
	printUndoHint,
	pushTransactionToUndoStack,
	suppressUndoStackInvalidation,
} from '../undo-stack';
import {suppressBundlerUpdateForFile} from '../watch-ignore-next-change';
import {computeEffectPropStatus} from './can-update-effect-props';
import {findJsxElementAtNodePath} from './can-update-sequence-props';
import {logEffectUpdate} from './log-updates/log-effect-update';
import {withSourceFileWriteQueue} from './source-file-write-queue';

type ResolvedEffectPropEdit = {
	index: number;
	edit: SaveMultipleEffectPropsEdit;
	update: EffectPropUpdate;
	defaultValueString: string | null;
};

type EffectPropEditGroup = {
	fileRelativeToRoot: string;
	edits: ResolvedEffectPropEdit[];
};

type EffectPropEditResult = UpdateEffectPropsResult & {
	edit: ResolvedEffectPropEdit;
	fileRelativeToRoot: string;
};

const resolveEdit = ({
	edit,
	index,
}: {
	edit: SaveMultipleEffectPropsEdit;
	index: number;
}): ResolvedEffectPropEdit => {
	const defaultValue =
		edit.defaultValue === null ? null : JSON.parse(edit.defaultValue);
	const update =
		edit.type === 'value'
			? {
					key: edit.key,
					value: JSON.parse(edit.value),
					defaultValue,
				}
			: {
					key: edit.key,
					effectParam: edit.effectParam,
					defaultValue,
				};

	return {
		index,
		edit,
		update,
		defaultValueString:
			defaultValue === null ? null : JSON.stringify(defaultValue),
	};
};

export const saveMultipleEffectPropsHandler: ApiHandler<
	SaveMultipleEffectPropsRequest,
	SaveMultipleEffectPropsResponse
> = ({input: {edits, clientId, actionLabel}, remotionRoot, logLevel}) =>
	withSourceFileWriteQueue(async () => {
		if (edits.length === 0) {
			throw new Error('No effect prop edits to save');
		}

		RenderInternals.Log.trace(
			{indent: false, logLevel},
			`[save-multiple-effect-props] Received request with ${edits.length} edit(s)`,
		);

		const editGroups = new Map<string, EffectPropEditGroup>();
		for (const [index, edit] of edits.entries()) {
			const {absolutePath, fileRelativeToRoot} = resolveFileInsideProject({
				remotionRoot,
				fileName: edit.fileName,
				action: 'modify',
			});
			const group = editGroups.get(absolutePath) ?? {
				fileRelativeToRoot,
				edits: [],
			};
			group.edits.push(resolveEdit({edit, index}));
			editGroups.set(absolutePath, group);
		}

		const snapshotsByPath = new Map<
			string,
			{
				filePath: string;
				oldContents: string;
				newContents: string;
				logLine: number;
				nodePathRemappings: SequenceNodePathRemapping[] | null;
			}
		>();
		const resultByIndex = new Map<number, EffectPropEditResult>();

		for (const [absolutePath, group] of editGroups) {
			const fileContents = readFileSync(absolutePath, 'utf-8');
			let output = fileContents;
			let remappings: SequenceNodePathRemapping[] = [];
			let firstLogLine = Number.POSITIVE_INFINITY;

			for (const edit of group.edits) {
				const result = await updateEffectProps({
					input: output,
					sequenceNodePath: CodemodsInternals.getRemappedNodePath(
						edit.edit.sequenceNodePath.nodePath,
						remappings,
					),
					effectIndex: edit.edit.effectIndex,
					update: edit.update,
					schema: edit.edit.schema,
				});
				output = result.output;
				remappings = CodemodsInternals.composeSequenceNodePathRemappings(
					remappings,
					result.nodePathRemappings,
				);
				firstLogLine = Math.min(firstLogLine, result.logLine);
				resultByIndex.set(edit.index, {
					...result,
					edit,
					fileRelativeToRoot: group.fileRelativeToRoot,
				});
			}

			snapshotsByPath.set(absolutePath, {
				filePath: absolutePath,
				oldContents: fileContents,
				newContents: output,
				nodePathRemappings:
					CodemodsInternals.getStructuralSourceLocationRemappings({
						input: fileContents,
						output,
						remappings,
					}),
				logLine: Number.isFinite(firstLogLine) ? firstLogLine : 1,
			});
		}

		const statusTargets = [
			...new Map(
				edits.map((edit) => [
					JSON.stringify([
						edit.fileName,
						edit.sequenceNodePath.nodePath,
						edit.effectIndex,
					]),
					edit,
				]),
			).values(),
		];
		const statusAsts = new Map<string, File>();
		// Share binding analysis, but resolve each target's video configuration below.
		const statusIdentifiers = new Map<
			string,
			ReturnType<typeof getVideoConfigIdentifiers>
		>();
		const results: SaveMultipleEffectPropsResult[] = statusTargets.map(
			(edit) => {
				const {absolutePath} = resolveFileInsideProject({
					remotionRoot,
					fileName: edit.fileName,
					action: 'modify',
				});
				const snapshot = snapshotsByPath.get(absolutePath);
				if (!snapshot) {
					throw new Error('Could not compute effect prop edit status');
				}

				const nodePath = CodemodsInternals.getRemappedNodePath(
					edit.sequenceNodePath.nodePath,
					snapshot.nodePathRemappings ?? [],
				);
				let ast = statusAsts.get(absolutePath);
				if (!ast) {
					ast = parseAst(snapshot.newContents);
					statusAsts.set(absolutePath, ast);
				}

				const jsx = findJsxElementAtNodePath(ast, nodePath);
				let status: SaveMultipleEffectPropsResult['status'];
				if (jsx) {
					const keys = getAllSchemaKeys(edit.schema);
					let identifiers = statusIdentifiers.get(absolutePath);
					if (!identifiers) {
						identifiers = getVideoConfigIdentifiers({ast});
						statusIdentifiers.set(absolutePath, identifiers);
					}

					status = computeEffectPropStatus({
						ast,
						jsx,
						effectIndex: edit.effectIndex,
						keys,
						videoConfigValues: resolveVideoConfigIdentifierValues({
							identifiers,
							videoConfigValues: edit.sequenceNodePath.videoConfigValues,
						}),
					});
				} else {
					status = {
						canUpdate: false,
						effectIndex: edit.effectIndex,
						reason: 'not-found',
					};
				}

				return {
					fileName: edit.fileName,
					sequenceNodePath: {...edit.sequenceNodePath, nodePath},
					status,
				};
			},
		);

		const snapshots = [...snapshotsByPath.values()];
		pushTransactionToUndoStack({
			snapshots,
			logLevel,
			remotionRoot,
			actionLabel,
			entryType: 'effect-props',
			suppressHmrOnFileRestore: true,
			undoRedoNavigation: null,
		});

		for (const {
			filePath: absolutePath,
			newContents: output,
			nodePathRemappings,
		} of snapshots) {
			suppressUndoStackInvalidation(absolutePath);
			suppressBundlerUpdateForFile(absolutePath);
			writeFileAndNotifyFileWatchers({
				file: absolutePath,
				content: output,
				originatorClientId: clientId,
				metadata: nodePathRemappings ? {skipSequencePropsUpdate: true} : null,
			});
		}

		const filesWithRemappings = snapshots.flatMap(
			({filePath, nodePathRemappings}) =>
				nodePathRemappings
					? [{absolutePath: filePath, remappings: nodePathRemappings}]
					: [],
		);
		const nodePathMutation = filesWithRemappings.length
			? broadcastSequenceNodePathMutation(filesWithRemappings, null, true)
			: null;

		for (const index of edits.keys()) {
			const result = resultByIndex.get(index);
			if (!result) {
				throw new Error('Could not compute effect prop edit result');
			}

			logEffectUpdate({
				fileRelativeToRoot: result.fileRelativeToRoot,
				line: result.logLine,
				effectName: result.effectCallee,
				propKey: result.edit.edit.key,
				oldValueString: result.oldValueString,
				newValueString: result.newValueString,
				defaultValueString: result.edit.defaultValueString,
				formatted: result.formatted,
				logLevel,
				removedProps: result.removedProps,
				addedProps: [],
			});
		}

		printUndoHint(logLevel);

		return nodePathMutation ? {results, nodePathMutation} : {results};
	});
