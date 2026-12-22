import {readFileSync} from 'node:fs';
import {RenderInternals} from '@remotion/renderer';
import type {
	SaveEffectPropsRequest,
	SaveEffectPropsResponse,
} from '@remotion/studio-shared';
import {getAllSchemaKeys} from '@remotion/studio-shared';
import {parseAst} from '../../codemods/parse-ast';
import {updateEffectProps} from '../../codemods/update-effect-props/update-effect-props';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import {getVideoConfigIdentifierValues} from '../../helpers/video-config-values';
import type {ApiHandler} from '../api-types';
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

		pushToUndoStack({
			filePath: absolutePath,
			oldContents: fileContents,
			newContents: output,
			logLevel,
			remotionRoot,
			logLine,
			actionLabel:
				input.type === 'value' && newValueString === defaultValueString
					? `Reset ${effectCallee}.${key}`
					: `Update ${effectCallee}.${key}`,
			entryType: 'effect-props',
			suppressHmrOnFileRestore: true,
			nodePathRemappings: null,
		});
		suppressUndoStackInvalidation(absolutePath);
		suppressBundlerUpdateForFile(absolutePath);
		writeFileAndNotifyFileWatchers({
			file: absolutePath,
			content: output,
			originatorClientId: clientId,
			metadata: null,
		});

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

		const ast = parseAst(readFileSync(absolutePath, 'utf-8'));
		const jsx = findJsxElementAtNodePath(ast, sequenceNodePath.nodePath);
		if (!jsx) {
			return {
				canUpdate: false,
				effectIndex,
				reason: 'not-found',
			};
		}

		return computeEffectPropStatus({
			ast,
			jsx,
			effectIndex,
			keys: getAllSchemaKeys(schema),
			videoConfigValues: getVideoConfigIdentifierValues({
				ast,
				videoConfigValues: sequenceNodePath.videoConfigValues,
			}),
		});
	});
