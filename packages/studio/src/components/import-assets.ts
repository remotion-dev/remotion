import {getAssetType, getLayerAddition, type AssetType} from '@remotion/sdk';
import type {ComponentDragData} from '@remotion/studio-protocol';
import {
	detectFileType,
	getRequiredPackageForInsertableElement,
	isImageFileType,
	isUrl,
	type ComponentProp,
	type DownloadRemoteAssetResponse,
	type ElementInstallExpectedFileState,
	type FileType,
	type InsertableCompositionElement,
	type InsertableCompositionElementPosition,
	type InsertElementRequest,
	type InsertCompositionElementItem,
	type InsertCompositionElementRequest,
	type InstallableElement,
	type WriteStaticFileRequest,
} from '@remotion/studio-shared';
import {Internals, staticFile} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {getStaticFiles} from '../api/get-static-files';
import {writeStaticFile} from '../api/write-static-file';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {formatFigmaClipboardErrorNotification} from '../helpers/clipboard-figma';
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

type AssetMetadataForInsertion = {
	dimensions: Dimensions | null;
	durationInSeconds: number | null;
};

const getMediaAssetMetadata = async (
	src: string,
): Promise<AssetMetadataForInsertion> => {
	const metadata = await getMediaMetadata(src);
	return {
		dimensions:
			metadata?.width === null || metadata?.height === null || !metadata
				? null
				: {width: metadata.width, height: metadata.height},
		durationInSeconds: metadata?.duration ?? null,
	};
};

const getAnimatedImageAssetDuration = (
	src: string,
	contentType: string | null,
) => {
	return Internals.getAnimatedImageDurationInSeconds({
		resolvedSrc: src,
		signal: new AbortController().signal,
		contentType,
	});
};

const getFileMetadata = async ({
	file,
	fileType,
}: {
	file: File;
	fileType: FileType;
}): Promise<AssetMetadataForInsertion> => {
	if (fileType.type === 'unknown' && file.name.toLowerCase().endsWith('.svg')) {
		const objectUrl = URL.createObjectURL(file);
		return {
			dimensions: await getImageDimensions({
				revokeObjectUrl: true,
				src: objectUrl,
			}),
			durationInSeconds: null,
		};
	}

	if (
		fileType.type === 'wav' ||
		fileType.type === 'mp3' ||
		fileType.type === 'aac' ||
		fileType.type === 'flac'
	) {
		const objectUrl = URL.createObjectURL(file);
		try {
			return await getMediaAssetMetadata(objectUrl);
		} finally {
			URL.revokeObjectURL(objectUrl);
		}
	}

	if (
		fileType.type === 'png' ||
		fileType.type === 'jpeg' ||
		fileType.type === 'jxl' ||
		fileType.type === 'webp' ||
		fileType.type === 'bmp' ||
		fileType.type === 'apng' ||
		fileType.type === 'gif'
	) {
		const objectUrl = URL.createObjectURL(file);
		try {
			const dimensions =
				fileType.dimensions ??
				(await getImageDimensions({revokeObjectUrl: false, src: objectUrl}));
			const isAnimated =
				fileType.type === 'gif' ||
				fileType.type === 'apng' ||
				(fileType.type === 'webp' && fileType.animated);

			return {
				dimensions,
				durationInSeconds: isAnimated
					? await getAnimatedImageAssetDuration(
							objectUrl,
							fileType.type === 'gif'
								? 'image/gif'
								: fileType.type === 'webp'
									? 'image/webp'
									: 'image/png',
						)
					: null,
			};
		} finally {
			URL.revokeObjectURL(objectUrl);
		}
	}

	if (
		fileType.type === 'riff' ||
		fileType.type === 'webm' ||
		fileType.type === 'iso-base-media' ||
		fileType.type === 'transport-stream'
	) {
		const objectUrl = URL.createObjectURL(file);
		try {
			return await getMediaAssetMetadata(objectUrl);
		} finally {
			URL.revokeObjectURL(objectUrl);
		}
	}

	return {dimensions: null, durationInSeconds: null};
};

const getStaticAssetMetadata = (
	assetPath: string,
	assetType: AssetType,
): AssetMetadataForInsertion | Promise<AssetMetadataForInsertion> => {
	const extension = assetPath.split('.').pop()?.toLowerCase();
	const src = staticFile(assetPath);

	if (
		extension &&
		['png', 'jpg', 'jpeg', 'jxl', 'webp', 'bmp', 'gif', 'apng', 'svg'].includes(
			extension,
		)
	) {
		return Promise.all([
			getImageDimensions({revokeObjectUrl: false, src}),
			assetType === 'gif' || assetType === 'animated-image'
				? getAnimatedImageAssetDuration(
						src,
						extension === 'gif'
							? 'image/gif'
							: extension === 'webp'
								? 'image/webp'
								: 'image/png',
					)
				: null,
		]).then(([dimensions, durationInSeconds]) => ({
			dimensions,
			durationInSeconds,
		}));
	}

	if (assetType === 'video' || assetType === 'audio') {
		return getMediaAssetMetadata(src);
	}

	return {dimensions: null, durationInSeconds: null};
};

const getFileMetadataOrNull = async ({
	file,
	fileType,
}: {
	file: File;
	fileType: FileType;
}): Promise<AssetMetadataForInsertion> => {
	try {
		return await getFileMetadata({file, fileType});
	} catch {
		return {dimensions: null, durationInSeconds: null};
	}
};

const getStaticAssetMetadataOrNull = async (
	assetPath: string,
	assetType: AssetType,
): Promise<AssetMetadataForInsertion> => {
	try {
		return await getStaticAssetMetadata(assetPath, assetType);
	} catch {
		return {dimensions: null, durationInSeconds: null};
	}
};

const getFileTypeDimensions = (fileType: FileType): Dimensions | null =>
	isImageFileType(fileType) ? fileType.dimensions : null;

const getStaticAssetContents = async (
	assetPath: string,
): Promise<Uint8Array | null> => {
	const extension = assetPath.split('.').pop()?.toLowerCase();
	if (extension !== 'png' && extension !== 'apng' && extension !== 'webp') {
		return null;
	}

	try {
		const response = await fetch(staticFile(assetPath));
		if (!response.ok) {
			return null;
		}

		return new Uint8Array(await response.arrayBuffer());
	} catch {
		return null;
	}
};

const getStaticAssetType = async (
	assetPath: string,
): Promise<{assetType: AssetType; dimensions: Dimensions | null} | null> => {
	const contents = await getStaticAssetContents(assetPath);
	if (contents !== null) {
		const detectedType = getAssetType({src: assetPath, contents});
		if (detectedType !== null) {
			return {
				assetType: detectedType,
				dimensions: getFileTypeDimensions(detectFileType(contents)),
			};
		}
	}

	const assetType = getAssetType({src: assetPath, contents: null});
	return assetType === null ? null : {assetType, dimensions: null};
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

const FILE_TYPE_DETECTION_BYTE_LIMIT = 256 * 1024;

export type PendingStaticFile = {
	file: File;
	filePath: string;
};

export type AssetInsertion = (input: {
	compositionFile: string;
	compositionId: string;
	items: readonly {
		element: InsertableCompositionElement;
		from: number | null;
	}[];
	staticFiles: readonly PendingStaticFile[] | null;
}) => Promise<boolean>;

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

export const insertCompositionElements = async ({
	compositionFile,
	compositionId,
	items,
	staticFiles,
}: {
	compositionFile: string;
	compositionId: string;
	items: InsertCompositionElementItem[];
	staticFiles: readonly PendingStaticFile[] | null;
}) => {
	if (items.length === 0) {
		return true;
	}

	const requiredPackages = [
		...new Set(
			items
				.map((item) => getRequiredPackageForInsertableElement(item.element))
				.filter((pkg): pkg is string => pkg !== null),
		),
	];
	const browserStudioOperations = getBrowserStudioOperations();
	if (browserStudioOperations === null) {
		await installRequiredPackages(
			requiredPackages.map((name) => ({name, version: null})),
		);
		if (staticFiles !== null) {
			for (const pending of staticFiles) {
				await writeStaticFile({
					contents: await pending.file.arrayBuffer(),
					filePath: pending.filePath,
				});
			}
		}
	}

	const request = {
		compositionFile,
		compositionId,
		items,
	};
	let resolvedStaticFiles: WriteStaticFileRequest[] | null = null;
	if (
		browserStudioOperations !== null &&
		staticFiles !== null &&
		staticFiles.length > 0
	) {
		resolvedStaticFiles = [];
		for (const pending of staticFiles) {
			resolvedStaticFiles.push({
				contents: await pending.file.arrayBuffer(),
				filePath: pending.filePath,
			});
		}
	}

	const result = browserStudioOperations
		? await browserStudioOperations.insertCompositionElements({
				...request,
				staticFiles: resolvedStaticFiles,
			})
		: await callApi('/api/insert-composition-elements', request);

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
	const differentExistingFile = files.find((file, index) => {
		if (isSvgFile(file) && svgImportMode === 'inline') {
			return false;
		}

		if (
			staticFiles.some(
				(existingStaticFile) =>
					existingStaticFile.name === file.name &&
					existingStaticFile.sizeInBytes !== file.size,
			)
		) {
			return true;
		}

		return files.some(
			(otherFile, otherIndex) =>
				otherIndex < index &&
				!(isSvgFile(otherFile) && svgImportMode === 'inline') &&
				otherFile.name === file.name &&
				otherFile.size !== file.size,
		);
	});
	if (differentExistingFile) {
		showNotification(
			`File with name ${differentExistingFile.name} already exists and is different`,
			4000,
		);
		return;
	}

	const existingFileNames = new Set(staticFiles.map((file) => file.name));
	const pendingItems: {
		element: InsertableCompositionElement;
		from: number | null;
	}[] = [];
	const pendingStaticFiles: PendingStaticFile[] = [];
	const unsupportedFiles: string[] = [];
	const notifyAddedStaticFiles = (fileNames: readonly string[]) => {
		if (fileNames.length === 1) {
			showNotification(`Created ${fileNames[0]} in public folder`, 3000);
		} else if (fileNames.length > 1) {
			showNotification(
				`Added ${fileNames.length} files to public folder`,
				3000,
			);
		}
	};

	try {
		for (const file of files) {
			if (isSvgFile(file) && svgImportMode === 'inline') {
				const svgMetadata = await getFileMetadataOrNull({
					file,
					fileType: {type: 'unknown'},
				});
				pendingItems.push(
					getLayerAddition({
						element: {
							type: 'svg',
							markup: await file.text(),
							dimensions: svgMetadata.dimensions,
						},
						compositionDimensions: destinationDimensions,
						fps,
						dropPosition,
						frame: from,
						preferCompositionStart: preferCompositionStart === true,
					}),
				);
				continue;
			}

			const headerBytes = new Uint8Array(
				await file.slice(0, FILE_TYPE_DETECTION_BYTE_LIMIT).arrayBuffer(),
			);
			const fileType = detectFileType(headerBytes);
			const assetType = getAssetType({src: file.name, contents: headerBytes});

			if (assetType === null) {
				unsupportedFiles.push(file.name);
				continue;
			}

			const metadata = await getFileMetadataOrNull({file, fileType});

			if (!existingFileNames.has(file.name)) {
				existingFileNames.add(file.name);
				pendingStaticFiles.push({
					file,
					filePath: file.name,
				});
			}

			pendingItems.push(
				getLayerAddition({
					element: {
						type: 'asset',
						assetType,
						src: file.name,
						srcType: 'static',
						dimensions: getFileTypeDimensions(fileType) ?? metadata.dimensions,
						durationInSeconds: metadata.durationInSeconds,
					},
					compositionDimensions: destinationDimensions,
					fps,
					dropPosition,
					frame: from,
					preferCompositionStart: preferCompositionStart === true,
				}),
			);
		}

		if (pendingItems.length > 0) {
			const filesToWrite =
				pendingStaticFiles.length > 0 ? pendingStaticFiles : null;
			const inserted = insert
				? await insert({
						compositionFile,
						compositionId,
						items: pendingItems,
						staticFiles: filesToWrite,
					})
				: await insertCompositionElements({
						compositionFile,
						compositionId,
						items: pendingItems.map((item) => ({...item, track: null})),
						staticFiles: filesToWrite,
					});

			if (!inserted) {
				if (getBrowserStudioOperations() === null) {
					notifyAddedStaticFiles(
						pendingStaticFiles.map((file) => file.filePath),
					);
				}

				return;
			}

			notifyAddedStaticFiles(pendingStaticFiles.map((file) => file.filePath));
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

		const metadata = await getStaticAssetMetadataOrNull(
			assetPath,
			element.assetType,
		);
		const addition = getLayerAddition({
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
		});
		if (insert) {
			await insert({
				compositionFile,
				compositionId,
				items: [addition],
				staticFiles: null,
			});
		} else {
			await insertCompositionElement({
				track: null,
				compositionFile,
				compositionId,
				...addition,
			});
		}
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
		const metadata = await getMediaAssetMetadata(url);
		const addition = getLayerAddition({
			element: {
				type: 'asset',
				assetType: 'audio',
				src: url,
				srcType: 'remote',
				dimensions: null,
				durationInSeconds: metadata.durationInSeconds,
			},
			compositionDimensions: null,
			fps,
			dropPosition: null,
			frame: from,
			preferCompositionStart: preferCompositionStart === true,
		});
		if (insert) {
			await insert({
				compositionFile,
				compositionId,
				items: [addition],
				staticFiles: null,
			});
		} else {
			await insertCompositionElement({
				track: null,
				compositionFile,
				compositionId,
				...addition,
			});
		}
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

	const pendingItems: {
		element: InsertableCompositionElement;
		from: number | null;
	}[] = [];
	const unsupportedFiles: string[] = [];

	try {
		for (const assetPath of assetPaths) {
			const asset = await getStaticAssetType(assetPath);
			if (asset === null) {
				unsupportedFiles.push(assetPath);
				continue;
			}

			const metadata = await getStaticAssetMetadataOrNull(
				assetPath,
				asset.assetType,
			);
			pendingItems.push(
				getLayerAddition({
					element: {
						type: 'asset',
						assetType: asset.assetType,
						src: assetPath,
						srcType: 'static',
						dimensions: asset.dimensions ?? metadata.dimensions,
						durationInSeconds: metadata.durationInSeconds,
					},
					compositionDimensions: destinationDimensions,
					fps,
					dropPosition,
					frame: from,
					preferCompositionStart: preferCompositionStart === true,
				}),
			);
		}

		if (pendingItems.length > 0) {
			const inserted = insert
				? await insert({
						compositionFile,
						compositionId,
						items: pendingItems,
						staticFiles: null,
					})
				: await insertCompositionElements({
						compositionFile,
						compositionId,
						items: pendingItems.map((item) => ({...item, track: null})),
						staticFiles: null,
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
	component,
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	fps,
	from,
	preferCompositionStart,
}: {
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
		await insertCompositionElement({
			track: null,
			compositionFile,
			compositionId,
			...getLayerAddition({
				element: {
					type: 'component',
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
		requestInsertedElementSelection({
			effect: null,
			compositionId,
			nodePath: null,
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
