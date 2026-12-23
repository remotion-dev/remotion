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
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import {
	getVideoConfigIdentifiers,
	resolveVideoConfigIdentifierValues,
} from '../../helpers/video-config-values';
import type {ApiHandler} from '../api-types';
import {
	commitSourceEdits,
	type SourceEditSnapshot,
} from '../commit-source-edits';
import {printUndoHint} from '../undo-stack';
import {computeEffectPropStatus} from './can-update-effect-props';
import {findJsxElementAtNodePath} from './can-update-sequence-props';
import {logEffectUpdate} from './log-updates/log-effect-update';
import {withSourceFileWriteQueue} from './source-file-write-queue';

export type ResolvedEffectPropEdit = {
	index: number;
	edit: SaveMultipleEffectPropsEdit;
	update: EffectPropUpdate;
	defaultValueString: string | null;
};

type EffectPropEditGroup = {
	fileRelativeToRoot: string;
	edits: ResolvedEffectPropEdit[];
};

export type EffectPropEditResult = UpdateEffectPropsResult & {
	edit: ResolvedEffectPropEdit;
	fileRelativeToRoot: string;
};

export const resolveEffectPropEdit = ({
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
					value: edit.value === null ? undefined : JSON.parse(edit.value),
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
			group.edits.push(resolveEffectPropEdit({edit, index}));
			editGroups.set(absolutePath, group);
		}

		const snapshotsByPath = new Map<string, SourceEditSnapshot>();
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

		const nodePathMutation = commitSourceEdits({
			snapshots: [...snapshotsByPath.values()],
			logLevel,
			remotionRoot,
			actionLabel,
			entryType: 'effect-props',
			undoRedoNavigation: null,
			clientId,
			suppressHmr: true,
		});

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

		return {results, nodePathMutation};
	});
