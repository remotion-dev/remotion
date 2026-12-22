import {readFileSync} from 'node:fs';
import {
	CodemodsInternals,
	setCompositionDefaultProps,
} from '@remotion/codemods';
import {RenderInternals} from '@remotion/renderer';
import type {
	UpdateDefaultPropsRequest,
	UpdateDefaultPropsResponse,
} from '@remotion/studio-shared';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import type {ApiHandler} from '../api-types';
import {formatLogFileLocation} from '../format-log-file-location';
import {broadcastSequenceNodePathMutation} from '../sequence-node-path-mutation';
import {
	printUndoHint,
	pushToUndoStack,
	suppressUndoStackInvalidation,
} from '../undo-stack';
import {suppressBundlerUpdateForFile} from '../watch-ignore-next-change';
import {
	checkIfTypeScriptFile,
	getDefaultPropsFile,
} from './can-update-default-props';
import {
	getCodemodTimingPrefix,
	withSourceFileWriteQueue,
} from './source-file-write-queue';

export const updateDefaultPropsHandler: ApiHandler<
	UpdateDefaultPropsRequest,
	UpdateDefaultPropsResponse
> = ({
	input: {compositionId, defaultProps, enumPaths, symbolicatedStack},
	remotionRoot,
	entryPoint,
	logLevel,
}) => {
	return withSourceFileWriteQueue(async () => {
		try {
			RenderInternals.Log.trace(
				{indent: false, logLevel},
				`[update-default-props] Received request for compositionId="${compositionId}"`,
			);
			const compositionFile = await getDefaultPropsFile({
				symbolicatedStack,
				remotionRoot,
				entryPoint,
			});

			checkIfTypeScriptFile(compositionFile);

			const fileContents = readFileSync(compositionFile, 'utf-8');
			const result = setCompositionDefaultProps({
				project: {
					files: {[compositionFile]: fileContents},
					rootDir: remotionRoot,
				},
				compositionFile,
				compositionId,
				defaultProps: JSON.parse(defaultProps),
				enumPaths,
			});
			const {logLine} = result;
			const output = result.changes[0]?.nextContents ?? fileContents;
			const remappings =
				CodemodsInternals.getStructuralSourceLocationRemappings({
					input: fileContents,
					output,
					remappings: result.nodePathRemappings.map(
						({filePath: _filePath, ...remapping}) => remapping,
					),
				});

			pushToUndoStack({
				filePath: compositionFile,
				oldContents: fileContents,
				newContents: output,
				logLevel,
				remotionRoot,
				logLine,
				actionLabel: `Update default props for "${compositionId}"`,
				entryType: 'default-props',
				suppressHmrOnFileRestore: true,
				nodePathRemappings: remappings,
			});
			suppressUndoStackInvalidation(compositionFile);
			suppressBundlerUpdateForFile(compositionFile);
			writeFileAndNotifyFileWatchers({
				file: compositionFile,
				content: output,
				originatorClientId: undefined,
				metadata: remappings ? {skipSequencePropsUpdate: true} : null,
			});

			const locationLabel = formatLogFileLocation({
				remotionRoot,
				absolutePath: compositionFile,
				line: logLine,
			});
			RenderInternals.Log.info(
				{indent: false, logLevel},
				`${getCodemodTimingPrefix(logLevel)}${RenderInternals.chalk.blueBright(`${locationLabel}`)} Updated default props for "${compositionId}"`,
			);

			printUndoHint(logLevel);

			const nodePathMutation = remappings
				? broadcastSequenceNodePathMutation(
						[{absolutePath: compositionFile, remappings}],
						null,
						true,
					)
				: null;
			return {success: true, ...(nodePathMutation ? {nodePathMutation} : {})};
		} catch (err) {
			return {
				success: false,
				reason: (err as Error).message,
				stack: (err as Error).stack as string,
			};
		}
	});
};
