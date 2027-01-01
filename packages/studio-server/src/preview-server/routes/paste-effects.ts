import {readFileSync} from 'node:fs';
import {pasteEffects} from '@remotion/codemods';
import {RenderInternals} from '@remotion/renderer';
import type {
	PasteEffectsRequest,
	PasteEffectsResponse,
} from '@remotion/studio-shared';
import {
	getHistoryEffectLabel,
	getRequiredPackageForEffectImportPath,
} from '@remotion/studio-shared';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import type {ApiHandler} from '../api-types';
import {formatLogFileLocation} from '../format-log-file-location';
import {broadcastSequenceNodePathMutation} from '../sequence-node-path-mutation';
import {
	printUndoHint,
	pushToUndoStack,
	suppressUndoStackInvalidation,
} from '../undo-stack';
import {attrName} from './log-updates/formatting';
import {warnAboutPrettierOnce} from './log-updates/log-update';
import {
	getCodemodTimingPrefix,
	withSourceFileWriteQueue,
} from './source-file-write-queue';

const getPastedEffectDescription = (effectLabels: string[]): string => {
	if (effectLabels.length === 1) {
		return effectLabels[0];
	}

	return `${effectLabels.length} effects`;
};

export const pasteEffectsHandler: ApiHandler<
	PasteEffectsRequest,
	PasteEffectsResponse
> = ({
	input: {
		targetFileName,
		targetSequenceNodePath,
		type,
		effects,
		clientId,
		insertAtIndices,
	},
	remotionRoot,
	logLevel,
}) => {
	return withSourceFileWriteQueue(() => {
		try {
			if (effects.length === 0 && type !== 'effects-replacing') {
				throw new Error('No effects were specified for pasting');
			}

			for (const effect of effects) {
				if (getRequiredPackageForEffectImportPath(effect.importPath) === null) {
					throw new Error(`Unsupported effect import "${effect.importPath}"`);
				}
			}

			RenderInternals.Log.trace(
				{indent: false, logLevel},
				`[paste-effects] Received request to paste ${effects.length} effect${effects.length === 1 ? '' : 's'} into fileName="${targetFileName}"`,
			);

			const {absolutePath, fileRelativeToRoot} = resolveFileInsideProject({
				remotionRoot,
				fileName: targetFileName,
				action: 'modify',
			});

			const fileContents = readFileSync(absolutePath, 'utf-8');
			const result = pasteEffects({
				project: {rootDir: remotionRoot, files: {[absolutePath]: fileContents}},
				node: {
					filePath: absolutePath,
					nodePath: targetSequenceNodePath.nodePath,
				},
				mode: type === 'effects-replacing' ? 'replace' : 'append',
				effects,
				insertAtIndices,
			});
			const output = result.changes[0]?.nextContents ?? fileContents;
			const {formatted, effectLabels, logLine} = result.editDetails[0];
			if (output === fileContents)
				return {success: true, nodePathMutation: null};
			const {nodePathRemappings} = result;
			const nodePathMutation = broadcastSequenceNodePathMutation(
				[{absolutePath, remappings: nodePathRemappings}],
				null,
			);

			const effectDescription = getPastedEffectDescription(effectLabels);

			pushToUndoStack({
				filePath: absolutePath,
				oldContents: fileContents,
				newContents: output,
				logLevel,
				remotionRoot,
				logLine,
				actionLabel: `${getHistoryEffectLabel(effectLabels.length, effectLabels[0] ?? null)} Paste`,
				entryType: 'paste-effects',
				suppressHmrOnFileRestore: false,
				nodePathRemappings,
			});
			suppressUndoStackInvalidation(absolutePath);
			writeFileAndNotifyFileWatchers({
				file: absolutePath,
				content: output,
				originatorClientId: clientId,
				metadata: {skipSequencePropsUpdate: true},
			});

			const locationLabel = formatLogFileLocation({
				remotionRoot,
				absolutePath,
				line: logLine,
			});
			RenderInternals.Log.info(
				{indent: false, logLevel},
				`${getCodemodTimingPrefix(logLevel)}${RenderInternals.chalk.blueBright(`${locationLabel}`)} Pasted ${attrName(effectDescription)}`,
			);
			if (!formatted) {
				warnAboutPrettierOnce(logLevel);
			}

			RenderInternals.Log.verbose(
				{indent: false, logLevel},
				`[paste-effects] Wrote ${fileRelativeToRoot}${formatted ? ' (formatted)' : ''}`,
			);

			printUndoHint(logLevel);

			return {
				success: true,
				nodePathMutation,
			};
		} catch (err) {
			return {
				success: false,
				reason: (err as Error).message,
				stack: (err as Error).stack as string,
			};
		}
	});
};
