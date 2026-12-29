import {readFileSync} from 'node:fs';
import path from 'node:path';
import {addElement, CodemodsInternals} from '@remotion/codemods';
import {RenderInternals} from '@remotion/renderer';
import {StudioProtocolInternals} from '@remotion/studio-protocol';
import {
	isUrl,
	type InsertCompositionElementItem,
	type InsertCompositionElementRequest,
	type InsertCompositionElementResponse,
	type InsertCompositionElementsRequest,
	type InsertCompositionElementsResponse,
	type InsertableCompositionElementPosition,
	type InsertableCompositionElement,
	type SequenceNodePathRemapping,
} from '@remotion/studio-shared';
import type {SequenceNodePath} from 'remotion';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {insertJsxElementIntoComposition} from '../../helpers/resolve-composition-component';
import {resolveFileInsideProject} from '../../helpers/resolve-file-inside-project';
import type {ApiHandler} from '../api-types';
import {formatLogFileLocation} from '../format-log-file-location';
import {broadcastSequenceNodePathMutation} from '../sequence-node-path-mutation';
import {
	printUndoHint,
	pushTransactionToUndoStack,
	suppressUndoStackInvalidation,
	type UndoEntrySnapshot,
} from '../undo-stack';
import {
	getCodemodTimingPrefix,
	withSourceFileWriteQueue,
} from './source-file-write-queue';

const {composeSequenceNodePathRemappings, getRemappedNodePath} =
	CodemodsInternals;

const validateDimension = (name: string, value: number) => {
	if (!Number.isFinite(value) || value < 1) {
		throw new Error(`${name} must be a positive number`);
	}
};

const validatePosition = (
	position: InsertableCompositionElementPosition | null,
) => {
	if (position === null) {
		return;
	}

	if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
		throw new Error('Position must be finite');
	}
};

const isInsideRemotionRoot = ({
	fileName,
	remotionRoot,
}: {
	fileName: string;
	remotionRoot: string;
}) => {
	const relativePath = path.relative(remotionRoot, fileName);
	return !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
};

const hasParentDirectorySegment = (fileName: string) => {
	return fileName.split('/').includes('..');
};

const validateCompositionFile = ({
	compositionFile,
	remotionRoot,
}: {
	compositionFile: string;
	remotionRoot: string;
}) => {
	if (
		!compositionFile ||
		compositionFile.includes('\0') ||
		compositionFile.includes('\\') ||
		compositionFile.startsWith('/') ||
		hasParentDirectorySegment(compositionFile)
	) {
		throw new Error('Unsupported composition file');
	}

	const resolved = path.resolve(remotionRoot, compositionFile);
	if (!isInsideRemotionRoot({fileName: resolved, remotionRoot})) {
		throw new Error('Unsupported composition file');
	}
};

const validateElement = (
	element: InsertableCompositionElement,
	remotionRoot: string,
) => {
	validatePosition(element.position);

	if (element.type === 'track') {
		return;
	}

	if (element.type === 'marker') {
		if (element.name !== null && typeof element.name !== 'string') {
			throw new Error('Marker name must be a string');
		}

		if (
			element.color !== null &&
			(typeof element.color !== 'string' || element.color.trim() === '')
		) {
			throw new Error('Marker color must be a non-empty string');
		}

		return;
	}

	if (element.type === 'solid') {
		validateDimension('width', element.width);
		validateDimension('height', element.height);
		return;
	}

	if (element.type === 'text') {
		if (typeof element.text !== 'string' || element.text.trim() === '') {
			throw new Error('Text must be a non-empty string');
		}

		validateDimension('fontSize', element.fontSize);
		if (typeof element.color !== 'string' || element.color.trim() === '') {
			throw new Error('Text color must be a non-empty string');
		}

		return;
	}

	if (element.type === 'svg') {
		if (typeof element.markup !== 'string' || element.markup.trim() === '') {
			throw new Error('SVG markup must be a non-empty string');
		}

		return;
	}

	if (element.type === 'asset') {
		if (element.srcType === 'remote') {
			if (!isUrl(element.src)) {
				throw new Error('Remote asset source must be a URL');
			}
		} else if (!element.src || element.src.includes('\\')) {
			throw new Error('Asset path must be a static file path');
		}

		if (element.dimensions) {
			validateDimension('width', element.dimensions.width);
			validateDimension('height', element.dimensions.height);
		}

		if (element.durationInFrames !== null) {
			validateDimension('durationInFrames', element.durationInFrames);
		}

		return;
	}

	if (element.type === 'component') {
		if (!StudioProtocolInternals.isComponentIdentifier(element.componentName)) {
			throw new Error('Unsupported component name');
		}

		if (!StudioProtocolInternals.isComponentIdentifier(element.importName)) {
			throw new Error('Unsupported component import name');
		}

		if (!StudioProtocolInternals.isComponentImportPath(element.importPath)) {
			throw new Error('Unsupported component import path');
		}

		if (!StudioProtocolInternals.areComponentProps(element.props)) {
			throw new Error('Unsupported component props');
		}

		return;
	}

	if (element.type === 'composition') {
		if (typeof element.compositionId !== 'string' || !element.compositionId) {
			throw new Error('Unsupported composition ID');
		}

		if (typeof element.compositionFile !== 'string') {
			throw new Error('Unsupported composition file');
		}

		validateCompositionFile({
			compositionFile: element.compositionFile,
			remotionRoot,
		});

		validateDimension('width', element.width);
		validateDimension('height', element.height);
		validateDimension('durationInFrames', element.durationInFrames);

		const parsedProps: unknown = JSON.parse(
			element.serializedResolvedPropsWithCustomSchema,
		);
		if (
			typeof parsedProps !== 'object' ||
			parsedProps === null ||
			Array.isArray(parsedProps)
		) {
			throw new Error('Resolved composition props must be an object');
		}

		return;
	}

	throw new Error('Unsupported element type');
};

const getElementLabel = (element: InsertableCompositionElement) => {
	if (element.type === 'track') {
		return '<Track>';
	}

	if (element.type === 'marker') {
		return '<Marker>';
	}

	if (element.type === 'text') {
		return '<Interactive.Div>';
	}

	if (element.type === 'solid') {
		return '<Solid>';
	}

	if (element.type === 'svg') {
		return '<Interactive.Svg>';
	}

	if (element.type === 'asset') {
		if (element.assetType === 'image') {
			return '<CanvasImage>';
		}

		if (element.assetType === 'video') {
			return '<Video>';
		}

		if (element.assetType === 'gif') {
			return '<Gif>';
		}

		if (element.assetType === 'animated-image') {
			return '<AnimatedImage>';
		}

		if (element.assetType === 'audio') {
			return '<Audio>';
		}
	}

	if (element.type === 'component') {
		return `<${element.componentName}>`;
	}

	if (element.type === 'composition') {
		return `composition "${element.compositionId}"`;
	}

	throw new Error('Unsupported element type');
};

const validateItem = (
	item: InsertCompositionElementItem,
	remotionRoot: string,
) => {
	validateElement(item.element, remotionRoot);
	if (
		item.from !== null &&
		((!item.track && !Number.isInteger(item.from)) ||
			!Number.isFinite(item.from) ||
			item.from < 0)
	) {
		throw new Error('from must be a non-negative integer');
	}

	if (item.track !== null && item.from === null) {
		throw new Error('Track insertion requires a start frame');
	}
};

export const insertCompositionElementsHandler: ApiHandler<
	InsertCompositionElementsRequest,
	InsertCompositionElementsResponse
> = ({input, remotionRoot, logLevel}) => {
	const {compositionFile, compositionId, items} = input;
	return withSourceFileWriteQueue(() => {
		try {
			if (!Array.isArray(items) || items.length === 0) {
				throw new Error('At least one element is required');
			}

			for (const item of items) {
				validateItem(item, remotionRoot);
			}

			RenderInternals.Log.trace(
				{indent: false, logLevel},
				`[insert-composition-elements] Received request for compositionFile="${compositionFile}" compositionId="${compositionId}" elements=${items.length}`,
			);

			const originalContentsByFile = new Map<string, string>();
			const currentContentsByFile = new Map<string, string>();
			const remappingsByFile = new Map<string, SequenceNodePathRemapping[]>();
			const logLineByFile = new Map<string, number>();
			const sourceByFile = new Map<string, string>();
			const insertedNodePaths: ({
				absolutePath: string;
				nodePath: SequenceNodePath;
			} | null)[] = [];

			for (const item of items) {
				let fileName: string;
				let source: string;
				let oldContents: string;
				let output: string;
				let insertedNodePath: SequenceNodePath | null;
				let logLine: number;
				let nodePathRemappings: SequenceNodePathRemapping[];

				if (item.track !== null) {
					const {absolutePath} = resolveFileInsideProject({
						remotionRoot,
						fileName: item.track.targetNodePath.absolutePath,
						action: 'modify',
					});
					const previousContents =
						currentContentsByFile.get(absolutePath) ??
						readFileSync(absolutePath, 'utf-8');
					const accumulatedRemappings = remappingsByFile.get(absolutePath);
					const targetNodePath = accumulatedRemappings
						? getRemappedNodePath(
								item.track.targetNodePath.nodePath,
								accumulatedRemappings,
							)
						: item.track.targetNodePath.nodePath;
					const result = addElement({
						project: {
							rootDir: remotionRoot,
							files: {[absolutePath]: previousContents},
						},
						element: item.element,
						target: {
							type: 'track',
							node: {
								filePath: absolutePath,
								nodePath: targetNodePath,
							},
							from: item.from!,
							durationInFrames: item.track.durationInFrames,
						},
					});
					fileName = absolutePath;
					source = absolutePath;
					oldContents = previousContents;
					output = result.changes[0].nextContents!;
					insertedNodePath = result.insertedNode.nodePath;
					logLine = 1;
					nodePathRemappings = result.nodePathRemappings.map(
						({oldNodePath, newNodePath, oldJsxName, newJsxName}) => ({
							oldNodePath,
							newNodePath,
							oldJsxName,
							newJsxName,
						}),
					);
				} else {
					const inserted = insertJsxElementIntoComposition({
						remotionRoot,
						compositionFile,
						compositionId,
						element: item.element,
						from: item.from,
						prettierConfigOverride: null,
						sourceFileOverrides: currentContentsByFile,
					});
					fileName = path.resolve(inserted.fileName);
					source = inserted.source;
					oldContents = inserted.oldContents;
					output = inserted.output;
					insertedNodePath = inserted.insertedNodePath;
					logLine = inserted.logLine;
					nodePathRemappings = inserted.nodePathRemappings;
				}

				if (!originalContentsByFile.has(fileName)) {
					originalContentsByFile.set(fileName, oldContents);
					logLineByFile.set(fileName, logLine);
					sourceByFile.set(fileName, source);
				}

				currentContentsByFile.set(fileName, output);
				const previousRemappings = remappingsByFile.get(fileName);
				remappingsByFile.set(
					fileName,
					previousRemappings
						? composeSequenceNodePathRemappings(
								previousRemappings,
								nodePathRemappings,
							)
						: nodePathRemappings,
				);

				for (let index = 0; index < insertedNodePaths.length; index++) {
					const previous = insertedNodePaths[index];
					if (previous !== null && previous.absolutePath === fileName) {
						insertedNodePaths[index] = {
							absolutePath: previous.absolutePath,
							nodePath: getRemappedNodePath(
								previous.nodePath,
								nodePathRemappings,
							),
						};
					}
				}

				insertedNodePaths.push(
					insertedNodePath === null
						? null
						: {absolutePath: fileName, nodePath: insertedNodePath},
				);
			}

			let lastInserted: {
				absolutePath: string;
				nodePath: SequenceNodePath;
			} | null = null;
			for (let index = insertedNodePaths.length - 1; index >= 0; index--) {
				const candidate = insertedNodePaths[index];
				if (candidate !== null) {
					lastInserted = candidate;
					break;
				}
			}

			const nodePathMutation = broadcastSequenceNodePathMutation(
				[...remappingsByFile.entries()].map(([absolutePath, remappings]) => ({
					absolutePath,
					remappings,
				})),
				lastInserted === null
					? null
					: {
							absolutePath: lastInserted.absolutePath,
							compositionId,
							nodePath: lastInserted.nodePath,
						},
			);
			if (lastInserted === null) {
				RenderInternals.Log.warn(
					{indent: false, logLevel},
					'Could not determine the inserted JSX element node path. Skipping automatic selection.',
				);
			}

			const snapshots: UndoEntrySnapshot[] = [
				...originalContentsByFile.entries(),
			].map(([filePath, oldContents]) => ({
				filePath,
				oldContents,
				newContents: currentContentsByFile.get(filePath)!,
				logLine: logLineByFile.get(filePath) ?? 1,
				nodePathRemappings: remappingsByFile.get(filePath) ?? null,
			}));
			const actionDescription =
				items.length === 1
					? getElementLabel(items[0].element)
					: `${items.length} elements`;

			pushTransactionToUndoStack({
				snapshots,
				logLevel,
				remotionRoot,
				actionLabel: `Add ${actionDescription}`,
				entryType: 'insert-composition-element',
				suppressHmrOnFileRestore: false,
				undoRedoNavigation: null,
			});
			for (const snapshot of snapshots) {
				suppressUndoStackInvalidation(snapshot.filePath);
				writeFileAndNotifyFileWatchers({
					file: snapshot.filePath,
					content: snapshot.newContents!,
					originatorClientId: undefined,
					metadata: {skipSequencePropsUpdate: true},
				});

				const locationLabel = formatLogFileLocation({
					remotionRoot,
					absolutePath: snapshot.filePath,
					line: snapshot.logLine,
				});
				RenderInternals.Log.info(
					{indent: false, logLevel},
					`${getCodemodTimingPrefix(logLevel)}${RenderInternals.chalk.blueBright(`${locationLabel}`)} Added ${actionDescription}`,
				);
				RenderInternals.Log.verbose(
					{indent: false, logLevel},
					`[insert-composition-elements] Wrote ${sourceByFile.get(snapshot.filePath) ?? snapshot.filePath}`,
				);
			}

			printUndoHint(logLevel);

			return {
				success: true,
				insertedNodePaths,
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

export const insertCompositionElementHandler: ApiHandler<
	InsertCompositionElementRequest,
	InsertCompositionElementResponse
> = async (context) => {
	const {compositionFile, compositionId, element, from, track} = context.input;
	const result = await insertCompositionElementsHandler({
		...context,
		input: {
			compositionFile,
			compositionId,
			items: [{element, from, track}],
		},
	});
	if (!result.success) {
		return result;
	}

	return {
		success: true,
		insertedNodePath: result.insertedNodePaths[0] ?? null,
		nodePathMutation: result.nodePathMutation,
	};
};
