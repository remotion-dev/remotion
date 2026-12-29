import {getDroppedMediaUrl} from '@remotion/sdk';
import type {Dimensions} from '../helpers/is-current-selected-still';
import {
	getAssetDragPath,
	getComponentDragData,
	getCompositionDragData,
	getSfxDragUrl,
	isAssetDragEvent,
	isCompositionDragEvent,
	isFileDragEvent,
	isSfxDragEvent,
} from './drop-handler-data';
import {getElementDragData} from './element-drag-and-drop';
import {enqueueElementInstallRequest} from './element-install-request';
import type {AssetInsertion, InsertElementDropPosition} from './import-assets';
import {
	getElementPositionForDrop,
	hasSvgFile,
	importAssets,
	importRemoteAsset,
	insertComponent,
	insertComposition,
	insertExistingAssets,
	insertRemoteAudio,
} from './import-assets';
import type {SvgImportMode} from './SvgImportDialog';

export const handleDrop = async ({
	insert,
	chooseSvgImportMode,
	compositionFile,
	compositionId,
	destinationDimensions,
	dropPosition,
	event,
	fps,
	from,
	localFiles,
	preferCompositionStart,
}: {
	insert: AssetInsertion | null;
	chooseSvgImportMode: () => Promise<SvgImportMode | null>;
	compositionFile: string;
	compositionId: string;
	destinationDimensions: Dimensions | null;
	dropPosition: InsertElementDropPosition | null;
	event: DragEvent;
	fps: number;
	from: number | null;
	localFiles: File[] | null;
	preferCompositionStart: boolean;
}) => {
	if (localFiles !== null || isFileDragEvent(event)) {
		const files = localFiles ?? Array.from(event.dataTransfer?.files ?? []);
		if (files.length === 0) {
			return;
		}

		const svgImportMode = hasSvgFile(files)
			? await chooseSvgImportMode()
			: 'image';
		if (svgImportMode === null) {
			return;
		}

		await importAssets({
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
		});
		return;
	}

	if (isAssetDragEvent(event)) {
		const assetPath = getAssetDragPath(event);
		if (assetPath === null) {
			return;
		}

		await insertExistingAssets({
			insert,
			assetPaths: [assetPath],
			compositionFile,
			compositionId,
			destinationDimensions,
			dropPosition,
			fps,
			from,
			preferCompositionStart,
		});
		return;
	}

	if (isSfxDragEvent(event)) {
		const sfxUrl = getSfxDragUrl(event);
		if (sfxUrl === null) {
			return;
		}

		await insertRemoteAudio({
			insert,
			compositionFile,
			compositionId,
			fps,
			from,
			preferCompositionStart,
			url: sfxUrl,
		});
		return;
	}

	if (
		insert !== null &&
		(isCompositionDragEvent(event) ||
			getElementDragData(event.dataTransfer) !== null ||
			getComponentDragData(event) !== null)
	) {
		throw new Error(
			'Drop an asset or an existing timeline item into this Track',
		);
	}

	if (isCompositionDragEvent(event)) {
		const composition = getCompositionDragData(event);
		if (composition === null) {
			return;
		}

		await insertComposition({
			composition,
			compositionFile,
			compositionId,
			destinationDimensions,
			dropPosition,
			fps,
			from,
			preferCompositionStart,
		});
		return;
	}

	const element = getElementDragData(event.dataTransfer);
	if (element !== null) {
		enqueueElementInstallRequest({
			id: crypto.randomUUID(),
			clientId: 'drag-and-drop',
			createdAt: Date.now(),
			compositionFile,
			compositionId,
			element: {
				...element.element,
				durationInFrames: element.element.durationInFrames ?? null,
				initialProps: element.element.initialProps ?? null,
				installationMode: element.element.installationMode ?? null,
				isCaptionStyle: element.element.isCaptionStyle ?? false,
			},
			from,
			position: getElementPositionForDrop({
				dimensions: element.element.dimensions,
				dropPosition,
			}),
			source: {type: 'drag-and-drop'},
		});
		return;
	}

	const component = getComponentDragData(event);
	if (component !== null) {
		await insertComponent({
			component: component.component,
			compositionFile,
			compositionId,
			destinationDimensions,
			dropPosition,
			fps,
			from,
			preferCompositionStart,
		});
		return;
	}

	const remoteAssetUrl = event.dataTransfer
		? getDroppedMediaUrl({dataTransfer: event.dataTransfer})
		: null;
	if (remoteAssetUrl === null) {
		return;
	}

	await importRemoteAsset({
		insert,
		compositionFile,
		compositionId,
		destinationDimensions,
		dropPosition,
		fps,
		from,
		preferCompositionStart,
		url: remoteAssetUrl,
	});
};
