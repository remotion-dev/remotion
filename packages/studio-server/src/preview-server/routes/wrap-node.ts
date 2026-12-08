import {readFileSync} from 'node:fs';
import {canWrapNode, createElement, wrapNode} from '@remotion/codemods';
import {RenderInternals} from '@remotion/renderer';
import type {WrapNodeRequest, WrapNodeResponse} from '@remotion/studio-shared';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import type {ApiHandler} from '../api-types';
import {formatLogFileLocation} from '../format-log-file-location';
import {broadcastSequenceNodePathMutation} from '../sequence-node-path-mutation';
import {
	printUndoHint,
	pushTransactionToUndoStack,
	suppressUndoStackInvalidation,
} from '../undo-stack';
import {
	getCodemodTimingPrefix,
	withSourceFileWriteQueue,
} from './source-file-write-queue';

export const wrapNodeHandler: ApiHandler<WrapNodeRequest, WrapNodeResponse> = ({
	input,
	remotionRoot,
	logLevel,
}) => {
	return withSourceFileWriteQueue((): Promise<WrapNodeResponse> => {
		try {
			const {fileName, nodePath} = input;
			const {absolutePath, fileRelativeToRoot} = resolveFileInsideProject({
				remotionRoot,
				fileName,
				action: 'modify',
			});
			const fileContents = readFileSync(absolutePath, 'utf-8');
			const eligibility = canWrapNode({input: fileContents, nodePath});
			if (input.mode !== 'edit') {
				return Promise.resolve({
					success: true,
					...eligibility,
					nodePathMutation: null,
				});
			}

			const {compositionId, wrapper, measuredSize, timing} = input;
			const result = wrapNode({
				project: {files: {[absolutePath]: fileContents}, rootDir: remotionRoot},
				node: {filePath: absolutePath, nodePath},
				measuredSize,
				wrapper: createElement({
					component: wrapper,
					importPath:
						wrapper === 'HtmlInCanvasMotionBlur'
							? '@remotion/motion-blur'
							: 'remotion',
					props:
						wrapper === 'HtmlInCanvas' || wrapper === 'HtmlInCanvasMotionBlur'
							? (timing ?? {})
							: {},
				}),
			});
			const change = result.changes.find(
				({filePath}) => filePath === absolutePath,
			);
			if (
				change?.previousContents !== fileContents ||
				change.nextContents === null
			) {
				throw new Error('Could not wrap JSX node');
			}

			const output = change.nextContents;
			const remappings = result.nodePathRemappings.map(
				({oldNodePath, newNodePath, oldJsxName, newJsxName}) => ({
					oldNodePath,
					newNodePath,
					oldJsxName,
					newJsxName,
				}),
			);
			const insertedNodePath =
				remappings.find((remapping) => remapping.oldNodePath === null)
					?.newNodePath ?? null;
			const nodePathMutation = broadcastSequenceNodePathMutation(
				[{absolutePath, remappings}],
				insertedNodePath !== null
					? {compositionId, absolutePath, nodePath: insertedNodePath}
					: null,
			);
			const line = result.logLine;
			pushTransactionToUndoStack({
				snapshots: [
					{
						filePath: absolutePath,
						oldContents: fileContents,
						newContents: output,
						logLine: line,
						nodePathRemappings: remappings,
					},
				],
				logLevel,
				remotionRoot,
				description: {
					undoMessage: `↩️  Wrapping in ${wrapper}`,
					redoMessage: `↪️  Wrapping in ${wrapper}`,
				},
				entryType: 'wrap-node',
				suppressHmrOnFileRestore: false,
				undoRedoNavigation: null,
			});
			suppressUndoStackInvalidation(absolutePath);
			writeFileAndNotifyFileWatchers({
				file: absolutePath,
				content: output,
				originatorClientId: undefined,
				metadata: {skipSequencePropsUpdate: true},
			});
			const locationLabel = formatLogFileLocation({
				remotionRoot,
				absolutePath,
				line,
			});
			RenderInternals.Log.info(
				{indent: false, logLevel},
				`${getCodemodTimingPrefix(logLevel)}${RenderInternals.chalk.blueBright(locationLabel)} Wrapped JSX in <${wrapper}>`,
			);
			RenderInternals.Log.verbose(
				{indent: false, logLevel},
				`[wrap-node] Wrote ${fileRelativeToRoot}`,
			);
			printUndoHint(logLevel);
			return Promise.resolve({success: true, ...eligibility, nodePathMutation});
		} catch (err) {
			return Promise.resolve({
				success: false,
				reason: (err as Error).message,
				stack: (err as Error).stack ?? '',
			});
		}
	});
};
