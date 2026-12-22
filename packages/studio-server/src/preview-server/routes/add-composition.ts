import {existsSync, readFileSync, rmSync} from 'node:fs';
import {RenderInternals} from '@remotion/renderer';
import type {
	AddCompositionRequest,
	CompositionEditResponse,
} from '@remotion/studio-shared';
import {addCompositionToFile} from '../../codemods/add-composition-to-file';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import type {ApiHandler} from '../api-types';
import {commitRegistrationEdit} from '../commit-registration-edit';
import {formatLogFileLocation} from '../format-log-file-location';
import {getProjectInfo} from '../project-info';
import {printUndoHint} from '../undo-stack';
import {checkIfTypeScriptFile} from './can-update-default-props';
import {
	getCodemodTimingPrefix,
	withSourceFileWriteQueue,
} from './source-file-write-queue';

export const addCompositionHandler: ApiHandler<
	AddCompositionRequest,
	CompositionEditResponse
> = ({
	input: request,
	logLevel,
	remotionRoot,
	entryPoint,
	publicDir,
	binariesDirectory,
}) =>
	withSourceFileWriteQueue(async () => {
		let copiedAssetPaths: string[] = [];
		try {
			let filePath: string;
			if (request.symbolicatedStack?.originalFileName) {
				filePath = resolveFileInsideProject({
					remotionRoot,
					fileName: request.symbolicatedStack.originalFileName,
					action: 'add a composition to',
				}).absolutePath;
			} else {
				const {rootFile} = await getProjectInfo(remotionRoot, entryPoint);
				if (rootFile === null) {
					throw new Error('Cannot find the Remotion root file');
				}

				filePath = rootFile;
			}

			checkIfTypeScriptFile(filePath);
			const result = await addCompositionToFile({
				filePath,
				options: request.options,
				remotionRoot,
				publicDir,
				binariesDirectory,
			});
			copiedAssetPaths = result.copiedAssetPaths;
			for (const change of result.changes) {
				const currentContents = existsSync(change.filePath)
					? readFileSync(change.filePath, 'utf-8')
					: null;
				if (currentContents !== change.previousContents) {
					throw new Error(
						`Source changed before adding composition: ${change.filePath}`,
					);
				}
			}

			if (result.changes.length > 0) {
				const logLine = request.symbolicatedStack?.originalLineNumber ?? 1;
				const nodePathMutation = commitRegistrationEdit({
					result,
					filePath,
					logLine,
					logLevel,
					remotionRoot,
					actionLabel: `Create composition "${request.options.newId}"`,
					entryType: 'new-composition',
					undoRedoNavigation: request.undoRedoNavigation,
				});

				const locationLabel = formatLogFileLocation({
					remotionRoot,
					absolutePath: filePath,
					line: logLine,
				});
				RenderInternals.Log.info(
					{indent: false, logLevel},
					`${getCodemodTimingPrefix(logLevel)}${RenderInternals.chalk.blueBright(locationLabel)} Created composition "${request.options.newId}"`,
				);
				printUndoHint(logLevel);
				return {success: true, nodePathMutation};
			}

			return {success: true, nodePathMutation: null};
		} catch (error) {
			for (const copied of copiedAssetPaths) rmSync(copied, {force: true});
			return {
				success: false,
				reason: error instanceof Error ? error.message : String(error),
				stack: error instanceof Error ? (error.stack ?? '') : '',
			};
		}
	});
