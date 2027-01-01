import {getLayerAddition} from '@remotion/sdk';
import type {ComponentDragData} from '@remotion/studio-protocol';
import {
	getRequiredPackageForInsertableElement,
	isUrl,
	type ComponentProp,
	type DownloadRemoteAssetResponse,
	type ElementInstallExpectedFileState,
	type InsertableCompositionElement,
	type InsertableCompositionElementPosition,
	type InsertElementRequest,
	type InsertCompositionElementRequest,
	type InstallableElement,
} from '@remotion/studio-shared';
import {Internals, staticFile} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {getStaticFiles} from '../api/get-static-files';
import {writeStaticFile} from '../api/write-static-file';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {formatFigmaClipboardErrorNotification} from '../helpers/clipboard-figma';
import {
	detectAsset,
	getStaticAsset,
	type DetectedAsset,
} from '../helpers/detect-asset';
import {
	captureInsertedElementSelectionBaseline,
	requestInsertedElementSelection,
} from '../helpers/inserted-element-selection';
import {installRequiredPackages} from '../helpers/install-required-package';
import type {Dimensions} from '../helpers/is-current-selected-still';
import {getMediaMetadata} from '../helpers/use-media-metadata';
import {callApi} from './call-api';
import type {CompositionDragData} from './composition-drag-data';
import {installElement} from './element-install-api';
import {showNotification} from './Notifications/NotificationCenter';

export type InsertElementDropPosition = {
	readonly centerX: number;
	readonly centerY: number;
};

const isSvgFile = (file: File) => file.name.toLowerCase().endsWith('.svg');

export const hasSvgFile = (files: File[]) => files.some(isSvgFile);

export const getElementPositionForDrop = ({
	dimensions,
	dropPosition,
}: {
	dimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
}): InsertableCompositionElementPosition | null => {
	if (dimensions === null || dropPosition === null) {
		return null;
	}

	return {
		x: dropPosition.centerX - dimensions.width / 2,
		y: dropPosition.centerY - dimensions.height / 2,
	};
};

const getComponentPropNumber = (props: ComponentProp[], name: string) => {
	const prop = props.find((p) => p.name === name);
	return typeof prop?.value === 'number' ? prop.value : null;
};

export const getComponentDimensions = (
	component: ComponentDragData['component'],
): Dimensions | null => {
	if (component.dimensions) {
		return component.dimensions;
	}

	const width = getComponentPropNumber(component.props, 'width');
	const height = getComponentPropNumber(component.props, 'height');
	if (width !== null && height !== null) {
		return {width, height};
	}

	const radius = getComponentPropNumber(component.props, 'radius');
	if (radius !== null) {
		return {width: radius * 2, height: radius * 2};
	}

	return null;
};

const getImageDimensions = ({
	revokeObjectUrl,
	src,
}: {
	revokeObjectUrl: boolean;
	src: string;
}): Promise<Dimensions> => {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => {
			if (revokeObjectUrl) {
				URL.revokeObjectURL(src);
			}

			resolve({width: image.naturalWidth, height: image.naturalHeight});
		};

		image.onerror = () => {
			if (revokeObjectUrl) {
				URL.revokeObjectURL(src);
			}

			reject(new Error('Failed to load image dimensions'));
		};

		image.src = src;
	});
};

const getAssetForInsertion = async (
	src: string,
	{assetType, image, mediaMetadata}: DetectedAsset,
) => {
	if (assetType === 'audio' || assetType === 'video') {
		return {
			assetType,
			dimensions:
				assetType === 'video' &&
				mediaMetadata &&
				mediaMetadata.width !== null &&
				mediaMetadata.height !== null
					? {width: mediaMetadata.width, height: mediaMetadata.height}
					: null,
			durationInSeconds: mediaMetadata?.duration ?? null,
		};
	}

	const dimensions =
		image?.dimensions ??
		(await getImageDimensions({src, revokeObjectUrl: false}).catch(() => null));
	const isWebp = image
		? image.type === 'webp'
		: src.toLowerCase().endsWith('.webp');
	const durationInSeconds =
		assetType === 'gif' || assetType === 'animated-image'
			? await Internals.getAnimatedImageDurationInSeconds({
					resolvedSrc: src,
					signal: new AbortController().signal,
					contentType:
						assetType === 'gif'
							? 'image/gif'
							: isWebp
								? 'image/webp'
								: 'image/png',
				}).catch(() => null)
			: null;

	return {assetType, dimensions, durationInSeconds};
};

const getDroppedAsset = async (file: File) => {
	const src = URL.createObjectURL(file);
	try {
		const asset = await detectAsset({name: file.name, src, size: file.size});
		return asset === null ? null : await getAssetForInsertion(src, asset);
	} finally {
		URL.revokeObjectURL(src);
	}
};

export const pickFilesToImport = (
	{
		multiple = true,
		accept,
	}: {
		readonly multiple?: boolean;
		readonly accept: string | null;
	} = {accept: null},
): Promise<File[]> => {
	return new Promise((resolve) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.multiple = multiple;
		if (accept !== null) {
			input.accept = accept;
		}

		input.style.display = 'none';

		let didResolve = false;
		const resolveOnce = (files: File[]) => {
			if (didResolve) {
				return;
			}

			didResolve = true;
			input.removeEventListener('change', onChange);
			input.removeEventListener('cancel', onCancel);
			input.remove();
			resolve(files);
		};

		const onChange = () => resolveOnce(Array.from(input.files ?? []));
		const onCancel = () => resolveOnce([]);

		input.addEventListener('change', onChange);
		input.addEventListener('cancel', onCancel);
		document.body.appendChild(input);
		input.click();
	});
};

const notifyUnsupportedFiles = (unsupportedFiles: string[]) => {
	if (unsupportedFiles.length === 1) {
		showNotification(
			`Cannot add ${unsupportedFiles[0]}: Unsupported file type`,
			3000,
		);
	} else if (unsupportedFiles.length > 1) {
		showNotification(
			`Skipped ${unsupportedFiles.length} unsupported files`,
			3000,
		);
	}
};

export type AssetInsertion = typeof insertCompositionElement;

export const insertCompositionElement = async ({
	track,
	compositionFile,
	compositionId,
	element,
	from,
}: {
	compositionFile: string;
	compositionId: string;
	element: InsertableCompositionElement;
	from: number | null;
	track: InsertCompositionElementRequest['track'];
}) => {
	const requiredPackage = getRequiredPackageForInsertableElement(element);
	const browserStudioOperations = getBrowserStudioOperations();
	if (browserStudioOperations === null) {
		await installRequiredPackages(
			requiredPackage ? [{name: requiredPackage, version: null}] : [],
		);
	}

	const request = {
		track,
		compositionFile,
		compositionId,
		element,
		from,
	};
	const result = browserStudioOperations
		? await browserStudioOperations.insertCompositionElement(request)
		: await callApi('/api/insert-composition-element', request);

	if (!result.success) {
		showNotification(result.reason, 4000);
		return false;
	}

	return true;
};

const downloadRemoteAsset = (
	url: string,
): Promise<DownloadRemoteAssetResponse> => {
	const browserStudioOperations = getBrowserStudioOperations();
	if (browserStudioOperations) {
		return browserStudioOperations.downloadRemoteAsset({url});
	}

	return callApi('/api/download-remote-asset', {url});
};

export const importAssets = async ({
	insert,
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	files,
	fps,
	from,
	preferCompositionStart,
	svgImportMode,
}: {
	insert: AssetInsertion | null;
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	files: File[];
	fps: number;
	from: number | null;
	preferCompositionStart: boolean | null;
	svgImportMode: 'image' | 'inline';
}) => {
	if (files.length === 0) {
		return;
	}

	const staticFiles = getStaticFiles();
	const differentExistingFile = files.find((file) => {
		if (isSvgFile(file) && svgImportMode === 'inline') {
			return false;
		}

		return staticFiles.some(
			(existingStaticFile) =>
				existingStaticFile.name === file.name &&
				existingStaticFile.sizeInBytes !== file.size,
		);
	});
	if (differentExistingFile) {
		showNotification(
			`File with name ${differentExistingFile.name} already exists and is different`,
			4000,
		);
		return;
	}

	const addedStaticFiles: string[] = [];
	const unsupportedFiles: string[] = [];
	const notifyAddedStaticFiles = () => {
		if (addedStaticFiles.length === 1) {
			showNotification(`Created ${addedStaticFiles[0]} in public folder`, 3000);
		} else if (addedStaticFiles.length > 1) {
			showNotification(
				`Added ${addedStaticFiles.length} files to public folder`,
				3000,
			);
		}

		addedStaticFiles.length = 0;
	};

	let nextFileIndex = 0;
	try {
		for (const file of files) {
			nextFileIndex++;
			if (isSvgFile(file) && svgImportMode === 'inline') {
				const dimensions = await getImageDimensions({
					revokeObjectUrl: true,
					src: URL.createObjectURL(file),
				}).catch(() => null);
				const svgInserted = await (insert ?? insertCompositionElement)({
					track: null,
					compositionFile,
					compositionId,
					...getLayerAddition({
						element: {
							type: 'svg',
							markup: await file.text(),
							dimensions,
						},
						compositionDimensions: destinationDimensions,
						fps,
						dropPosition,
						frame: from,
						preferCompositionStart: preferCompositionStart === true,
					}),
				});

				if (!svgInserted) {
					notifyAddedStaticFiles();
					return;
				}

				continue;
			}

			const asset = await getDroppedAsset(file);
			if (asset === null) {
				unsupportedFiles.push(file.name);
				continue;
			}

			const alreadyExists = staticFiles.some(
				(existingStaticFile) =>
					existingStaticFile.name === file.name &&
					existingStaticFile.sizeInBytes === file.size,
			);

			if (!alreadyExists) {
				await writeStaticFile({
					contents: await file.arrayBuffer(),
					filePath: file.name,
				});
				addedStaticFiles.push(file.name);
			}

			const inserted = await (insert ?? insertCompositionElement)({
				track: null,
				compositionFile,
				compositionId,
				...getLayerAddition({
					element: {
						type: 'asset',
						...asset,
						src: file.name,
						srcType: 'static',
					},
					compositionDimensions: destinationDimensions,
					fps,
					dropPosition,
					frame: from,
					preferCompositionStart: preferCompositionStart === true,
				}),
			});

			if (!inserted) {
				notifyAddedStaticFiles();
				return;
			}
		}

		notifyAddedStaticFiles();
	} catch (error) {
		showNotification(
			`Could not add asset: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
	} finally {
		// A failed insertion stops the batch, but later unsupported files still need
		// to be reported. Do not read ahead during a successful import.
		for (const file of files.slice(nextFileIndex)) {
			if (isSvgFile(file) && svgImportMode === 'inline') {
				continue;
			}

			try {
				if ((await getDroppedAsset(file)) === null) {
					unsupportedFiles.push(file.name);
				}
			} catch (error) {
				showNotification(
					`Could not inspect ${file.name}: ${
						error instanceof Error ? error.message : String(error)
					}`,
					4000,
				);
			}
		}

		notifyUnsupportedFiles(unsupportedFiles);
	}
};

export const importFigmaClipboard = async ({
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	fps,
	html,
}: {
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	fps: number;
	html: string;
}) => {
	// Figma clipboard conversion requires the SVGR-based pipeline in
	// @remotion/studio-server, which remotion.new does not support.
	if (getBrowserStudioOperations()) {
		showNotification(
			'Importing Figma clipboard data is not supported in remotion.new',
			4000,
		);
		return;
	}

	try {
		const converted = await callApi('/api/convert-figma-clipboard-to-svg', {
			html,
		});
		if (!converted.success) {
			showNotification(
				formatFigmaClipboardErrorNotification(converted.reason),
				8000,
			);
			return;
		}

		await insertSvgMarkup({
			compositionFile,
			compositionId,
			destinationDimensions,
			dropPosition,
			fps,
			markup: converted.svg,
		});
	} catch (error) {
		showNotification(
			formatFigmaClipboardErrorNotification(
				error instanceof Error ? error.message : String(error),
			),
			8000,
		);
	}
};

export const insertSvgMarkup = async ({
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	fps,
	markup,
}: {
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	fps: number;
	markup: string;
}) => {
	try {
		const objectUrl = URL.createObjectURL(
			new Blob([markup], {type: 'image/svg+xml'}),
		);
		let dimensions: Dimensions | null = null;
		try {
			dimensions = await getImageDimensions({
				revokeObjectUrl: true,
				src: objectUrl,
			});
		} catch {
			dimensions = null;
		}

		await insertCompositionElement({
			track: null,
			compositionFile,
			compositionId,
			...getLayerAddition({
				element: {type: 'svg', markup, dimensions},
				compositionDimensions: destinationDimensions,
				fps,
				dropPosition,
				frame: null,
				preferCompositionStart: false,
			}),
		});
	} catch (error) {
		showNotification(
			`Could not add SVG: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
	}
};

export const importRemoteAsset = async ({
	insert,
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	fps,
	from,
	preferCompositionStart,
	url,
}: {
	insert: AssetInsertion | null;
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	fps: number;
	from: number | null;
	preferCompositionStart: boolean | null;
	url: string;
}) => {
	try {
		const {assetPath, created, element} = await downloadRemoteAsset(url);

		if (created) {
			showNotification(`Created ${assetPath} in public folder`, 3000);
		}

		if (element.type !== 'asset') {
			showNotification('Cannot add remote asset: Unsupported asset type', 3000);
			return;
		}

		const metadata = await getAssetForInsertion(staticFile(assetPath), {
			assetType: element.assetType,
			image: null,
			mediaMetadata: null,
		});
		await (insert ?? insertCompositionElement)({
			track: null,
			compositionFile,
			compositionId,
			...getLayerAddition({
				element: {
					type: 'asset',
					assetType: element.assetType,
					src: element.src,
					srcType: element.srcType,
					dimensions: element.dimensions ?? metadata.dimensions,
					durationInSeconds: metadata.durationInSeconds,
				},
				compositionDimensions: destinationDimensions,
				fps,
				dropPosition,
				frame: from,
				preferCompositionStart: preferCompositionStart === true,
			}),
		});
	} catch (error) {
		showNotification(
			`Could not add remote asset: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
	}
};

export const insertRemoteAudio = async ({
	insert,
	compositionFile,
	compositionId,
	fps,
	from,
	preferCompositionStart,
	url,
}: {
	insert: AssetInsertion | null;
	compositionFile: string;
	compositionId: string;
	fps: number;
	from: number | null;
	preferCompositionStart: boolean | null;
	url: string;
}) => {
	if (!isUrl(url)) {
		showNotification('Cannot add sound effect: Unsupported URL', 3000);
		return;
	}

	try {
		const metadata = await getMediaMetadata(url);
		await (insert ?? insertCompositionElement)({
			track: null,
			compositionFile,
			compositionId,
			...getLayerAddition({
				element: {
					type: 'asset',
					assetType: 'audio',
					src: url,
					srcType: 'remote',
					dimensions: null,
					durationInSeconds: metadata?.duration ?? null,
				},
				compositionDimensions: null,
				fps,
				dropPosition: null,
				frame: from,
				preferCompositionStart: preferCompositionStart === true,
			}),
		});
	} catch (error) {
		showNotification(
			`Could not add sound effect: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
	}
};

export const insertExistingAssets = async ({
	insert,
	assetPaths,
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	fps,
	from,
	preferCompositionStart,
}: {
	insert: AssetInsertion | null;
	assetPaths: string[];
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	fps: number;
	from: number | null;
	preferCompositionStart: boolean | null;
}) => {
	if (assetPaths.length === 0) {
		return;
	}

	const unsupportedFiles: string[] = [];

	try {
		for (const assetPath of assetPaths) {
			const asset = await getStaticAsset(assetPath);
			if (asset === null) {
				unsupportedFiles.push(assetPath);
				continue;
			}

			const metadata = await getAssetForInsertion(staticFile(assetPath), asset);
			const inserted = await (insert ?? insertCompositionElement)({
				track: null,
				compositionFile,
				compositionId,
				...getLayerAddition({
					element: {
						type: 'asset',
						...metadata,
						src: assetPath,
						srcType: 'static',
					},
					compositionDimensions: destinationDimensions,
					fps,
					dropPosition,
					frame: from,
					preferCompositionStart: preferCompositionStart === true,
				}),
			});

			if (!inserted) {
				return;
			}
		}

		notifyUnsupportedFiles(unsupportedFiles);
	} catch (error) {
		showNotification(
			`Could not add asset: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
	}
};

export const insertComponent = async ({
	insert,
	component,
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	fps,
	from,
	preferCompositionStart,
}: {
	insert: AssetInsertion | null;
	component: ComponentDragData['component'];
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	fps: number;
	from: number | null;
	preferCompositionStart: boolean | null;
}) => {
	try {
		await (insert ?? insertCompositionElement)({
			track: null,
			compositionFile,
			compositionId,
			...getLayerAddition({
				element: {
					type: 'component',
					supportsTiming: component.supportsTiming,
					componentName: component.componentName,
					importName: component.importName,
					importPath: component.importPath,
					props: component.props,
					dimensions: getComponentDimensions(component),
				},
				compositionDimensions: destinationDimensions,
				fps,
				dropPosition,
				frame: from,
				preferCompositionStart: preferCompositionStart === true,
			}),
		});
	} catch (error) {
		showNotification(
			`Could not add component: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
	}
};

const serializeResolvedPropsForSourceCode = (
	props: Record<string, unknown>,
) => {
	return NoReactInternals.serializeJSONWithSpecialTypes({
		data: props,
		indent: undefined,
		staticBase: window.remotion_staticBase,
	}).serializedString;
};

export const insertComposition = async ({
	composition,
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	fps,
	from,
	preferCompositionStart,
}: {
	composition: CompositionDragData;
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	fps: number;
	from: number | null;
	preferCompositionStart: boolean | null;
}) => {
	if (composition.compositionId === compositionId) {
		showNotification('Cannot add a composition to itself', 3000);
		return;
	}

	if (composition.compositionFile === null) {
		showNotification('Could not find composition source file', 3000);
		return;
	}

	try {
		const resolver = Internals.resolveCompositionsRef.current;
		if (!resolver) {
			throw new Error('No composition resolver available');
		}

		const calculated = await resolver.resolveComposition(
			composition.compositionId,
		);
		await insertCompositionElement({
			track: null,
			compositionFile,
			compositionId,
			...getLayerAddition({
				element: {
					type: 'composition',
					supportsTiming: composition.supportsTiming,
					supportsLayout: composition.supportsLayout,
					compositionId: composition.compositionId,
					compositionFile: composition.compositionFile,
					durationInFrames: calculated.durationInFrames,
					width: calculated.width,
					height: calculated.height,
					serializedResolvedPropsWithCustomSchema:
						serializeResolvedPropsForSourceCode(calculated.props),
				},
				compositionDimensions: destinationDimensions,
				fps,
				dropPosition,
				frame: from,
				preferCompositionStart: preferCompositionStart === true,
			}),
		});
	} catch (error) {
		showNotification(
			`Could not add composition: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
	}
};

export const insertElement = async ({
	installationName,
	compositionFile,
	compositionId,
	element,
	expectedFileState,
	position,
	from,
	overwriteExisting,
	undoRedoNavigation,
	newComposition,
	onInstalled,
}: {
	installationName: string | null;
	compositionFile: string;
	compositionId: string;
	element: InstallableElement;
	expectedFileState: ElementInstallExpectedFileState;
	position: InsertableCompositionElementPosition | null;
	from: number | null;
	overwriteExisting: boolean;
	undoRedoNavigation: InsertElementRequest['undoRedoNavigation'];
	newComposition: InsertElementRequest['newComposition'];
	// Runs before the inserted sequence selection is requested, so navigation
	// to its composition happens before the Timeline looks for it.
	onInstalled: (() => void) | null;
}) => {
	try {
		if (getBrowserStudioOperations() === null) {
			await installRequiredPackages(element.dependencies);
		}

		// Fast Refresh may commit the inserted sequence before the response
		// arrives, so compare against the Timeline from before the request.
		const baseline = captureInsertedElementSelectionBaseline();
		const response = await installElement({
			captionTarget: null,
			installationName,
			compositionFile,
			compositionId,
			element,
			expectedFileState,
			from,
			overwriteExisting,
			position,
			undoRedoNavigation,
			newComposition,
		});

		if (!response.success) {
			const reason =
				response.type === 'error'
					? response.reason
					: `Element file changed: ${response.conflict.filePath}`;
			showNotification(`Could not add Element: ${reason}`, 4000);
			return false;
		}

		onInstalled?.();
		const file = response.nodePathMutation.files[0];
		const insertedPath = file?.remappings.find(
			(remapping) => remapping.oldNodePath === null,
		)?.newNodePath;
		requestInsertedElementSelection({
			effect: null,
			compositionId,
			nodePath:
				baseline === null && insertedPath
					? {absolutePath: file.absolutePath, nodePath: insertedPath}
					: null,
			notification: `Installed ${element.displayName}`,
			baseline,
		});
		return true;
	} catch (error) {
		showNotification(
			`Could not add Element: ${
				error instanceof Error ? error.message : String(error)
			}`,
			4000,
		);
		return false;
	}
};
