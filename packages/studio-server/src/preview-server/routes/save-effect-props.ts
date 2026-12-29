import {readFileSync} from 'node:fs';
import {CodemodsInternals} from '@remotion/codemods';
import {RenderInternals} from '@remotion/renderer';
import type {
	SaveEffectPropsRequest,
	SaveEffectPropsResponse,
} from '@remotion/studio-shared';
import {getAllSchemaKeys, getHistoryFieldLabel} from '@remotion/studio-shared';
import {parseAst} from '../../codemods/parse-ast';
import {updateEffectProps} from '../../codemods/update-effect-props/update-effect-props';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import {getVideoConfigIdentifierValues} from '../../helpers/video-config-values';
import type {ApiHandler} from '../api-types';
import {broadcastSequenceNodePathMutation} from '../sequence-node-path-mutation';
import {
	printUndoHint,
	pushToUndoStack,
	suppressUndoStackInvalidation,
} from '../undo-stack';
import {suppressBundlerUpdateForFile} from '../watch-ignore-next-change';
import {computeEffectPropStatus} from './can-update-effect-props';
import {findJsxElementAtNodePath} from './can-update-sequence-props';
import {logEffectUpdate} from './log-updates/log-effect-update';
import {withSourceFileWriteQueue} from './source-file-write-queue';

export const saveEffectPropsHandler: ApiHandler<
	SaveEffectPropsRequest,
	SaveEffectPropsResponse
> = ({input, remotionRoot, logLevel}) =>
	withSourceFileWriteQueue(async () => {
		const {
			fileName,
			sequenceNodePath,
			effectIndex,
			key,
			defaultValue,
			schema,
			clientId,
		} = input;
		RenderInternals.Log.trace(
			{indent: false, logLevel},
			`[save-effect-props] Received request for fileName="${fileName}" effectIndex=${effectIndex} key="${key}"`,
		);
		const {absolutePath, fileRelativeToRoot} = resolveFileInsideProject({
			remotionRoot,
			fileName,
			action: 'modify',
		});

		const fileContents = readFileSync(absolutePath, 'utf-8');

		const parsedDefault =
			defaultValue !== null ? JSON.parse(defaultValue) : null;

		const update = (() => {
			switch (input.type) {
				case 'value':
					return {
						key,
						value: input.value === null ? undefined : JSON.parse(input.value),
						defaultValue: parsedDefault,
					};
				case 'effect-param':
					return {
						key,
						effectParam: input.effectParam,
						defaultValue: parsedDefault,
					};
				default:
					throw new Error(
						`Unsupported save effect props request type: ${
							(input as {type?: unknown}).type
						}`,
					);
			}
		})();

		const {
			output,
			nodePathRemappings: remappings,
			updatedNodePath,
			oldValueString,
			newValueString,
			formatted,
			logLine,
			effectCallee,
			removedProps,
		} = await updateEffectProps({
			input: fileContents,
			sequenceNodePath: sequenceNodePath.nodePath,
			effectIndex,
			update,
			schema,
		});

		const defaultValueString =
			parsedDefault !== null ? JSON.stringify(parsedDefault) : null;

		const reset =
			input.type === 'value' && newValueString === defaultValueString;
		const nodePathRemappings =
			CodemodsInternals.getStructuralSourceLocationRemappings({
				input: fileContents,
				output,
				remappings,
			});
		pushToUndoStack({
			filePath: absolutePath,
			oldContents: fileContents,
			newContents: output,
			logLevel,
			remotionRoot,
			logLine,
			actionLabel: `${getHistoryFieldLabel(effectCallee)} ${getHistoryFieldLabel(key)} ${reset ? 'Reset' : 'Change'}`,
			entryType: 'effect-props',
			suppressHmrOnFileRestore: true,
			nodePathRemappings,
		});
		suppressUndoStackInvalidation(absolutePath);
		suppressBundlerUpdateForFile(absolutePath);
		writeFileAndNotifyFileWatchers({
			file: absolutePath,
			content: output,
			originatorClientId: clientId,
			metadata: nodePathRemappings ? {skipSequencePropsUpdate: true} : null,
		});

		const nodePathMutation = nodePathRemappings
			? broadcastSequenceNodePathMutation(
					[{absolutePath, remappings: nodePathRemappings}],
					null,
					true,
				)
			: null;
		logEffectUpdate({
			fileRelativeToRoot,
			line: logLine,
			effectName: effectCallee,
			propKey: key,
			oldValueString,
			newValueString,
			defaultValueString,
			formatted,
			logLevel,
			removedProps,
			addedProps: [],
		});

		printUndoHint(logLevel);

		const ast = parseAst(output);
		const jsx = findJsxElementAtNodePath(ast, updatedNodePath);
		const target = {
			sequenceNodePath: {...sequenceNodePath, nodePath: updatedNodePath},
			nodePathMutation,
		};
		if (!jsx) {
			return {
				canUpdate: false,
				effectIndex,
				reason: 'not-found',
				...target,
			};
		}

		const status = computeEffectPropStatus({
			ast,
			jsx,
			effectIndex,
			keys: getAllSchemaKeys(schema),
			videoConfigValues: getVideoConfigIdentifierValues({
				ast,
				videoConfigValues: sequenceNodePath.videoConfigValues,
			}),
		});
		return {...status, ...target};
	});
