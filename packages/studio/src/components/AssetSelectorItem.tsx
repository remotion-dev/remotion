import {StudioProtocolInternals} from '@remotion/studio-protocol';
import React, {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {Internals, staticFile, type StaticFile} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {
	BACKGROUND,
	CURRENT_COLOR,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_06,
} from '../helpers/colors';
import {copyText} from '../helpers/copy-text';
import type {AssetFolder, AssetStructure} from '../helpers/create-folder-tree';
import {getFileManagerName} from '../helpers/get-file-manager-name';
import {getPreviewFileType} from '../helpers/get-preview-file-type';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	HOVER_GROUP_CLASS_NAME,
	HOVER_GROUP_REVEAL_CLASS_NAME,
	NO_HOVER_BACKGROUND_STYLE,
	hoverableStyle,
} from '../helpers/hoverable';
import {
	markAssetSidebarScrollFromRowClick,
	maybeScrollAssetSidebarRowIntoView,
} from '../helpers/sidebar-scroll-into-view';
import {pushUrl} from '../helpers/url-state';
import useAssetDragEvents, {
	isAssetUploadDragEvent,
} from '../helpers/use-asset-drag-events';
import {getCachedImageMetadata} from '../helpers/use-image-metadata';
import {getCachedMediaMetadata} from '../helpers/use-media-metadata';
import {EllipsisIcon} from '../icons/ellipsis';
import {CollapsedFolderIcon, ExpandedFolderIcon} from '../icons/folder';
import {ActionTooltip} from './ActionTooltip';
import {
	getAssetActionAvailability,
	useAssetContextMenuItems,
} from './asset-context-menu';
import {AssetFileIcon} from './AssetFileIcon';
import {ContextMenu} from './ContextMenu';
import {LUT_ASSET_DRAG_TYPE} from './effect-drag-and-drop';
import {getAssetElementFromPath} from './import-assets';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';
import {InlineDropdown} from './InlineDropdown';
import {
	COMPACT_CONTROL_ROW_HEIGHT,
	EXPLORER_CONTENT_PADDING_LEFT,
	Row,
	Spacing,
} from './layout';
import type {ComboboxValue} from './NewComposition/ComboBox';
import {showNotification} from './Notifications/NotificationCenter';
import {openInFileExplorer} from './RenderQueue/actions';

export {
	getAssetActionAvailability,
	getAssetContextMenuItems,
} from './asset-context-menu';

const iconStyle: React.CSSProperties = {
	width: 18,
	height: 18,
	flexShrink: 0,
};

const itemStyle: React.CSSProperties = {
	paddingTop: 5,
	paddingBottom: 5,
	fontSize: 13,
	display: 'flex',
	textDecoration: 'none',
	cursor: 'default',
	alignItems: 'center',
	marginBottom: 1,
	marginLeft: 4,
	appearance: 'none',
	border: 'none',
	borderRadius: 4,
	width: 'calc(100% - 4px)',
	textAlign: 'left',
	height: COMPACT_CONTROL_ROW_HEIGHT,
	userSelect: 'none',
	WebkitUserSelect: 'none',
};

const labelStyle: React.CSSProperties = {
	textAlign: 'left',
	textDecoration: 'none',
	fontSize: 13,
	flex: '1 1 0%',
	whiteSpace: 'nowrap',
	overflow: 'hidden',
	textOverflow: 'ellipsis',
};

const revealIconStyle: React.CSSProperties = {
	height: 12,
	color: CURRENT_COLOR,
};

const ellipsisIconStyle: React.SVGProps<SVGSVGElement> = {
	style: {
		height: 12,
	},
};

const inlineActionsStyle: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
};

const renderContextMenuAction: RenderInlineAction = (color) => {
	return <EllipsisIcon svgProps={ellipsisIconStyle} fill={color} />;
};

export const getCanDragAsset = ({
	readOnlyStudio,
	relativePath,
}: {
	readOnlyStudio: boolean;
	relativePath: string;
}) => {
	return (
		!readOnlyStudio &&
		(getAssetElementFromPath(relativePath) !== null ||
			getPreviewFileType(relativePath) === 'lut')
	);
};

export const getAssetFolderContextMenuItems = ({
	folderPath,
	fileManagerName,
	copyFolderPath,
	copyAbsolutePath,
	openFolderInExplorer,
	uploadAssets,
	fileExplorerAvailable,
	fileExplorerDisabled,
	mutationsDisabled,
}: {
	folderPath: string;
	fileManagerName: string;
	copyFolderPath: () => void;
	copyAbsolutePath: (() => void) | null;
	openFolderInExplorer: () => void;
	uploadAssets: () => void;
	fileExplorerAvailable: boolean;
	fileExplorerDisabled: boolean;
	mutationsDisabled: boolean;
}): ComboboxValue[] => {
	const items: (ComboboxValue | null)[] = [
		fileExplorerAvailable
			? {
					id: 'open-asset-folder-in-explorer',
					keyHint: null,
					label: `Show in ${fileManagerName}`,
					leftItem: null,
					onClick: openFolderInExplorer,
					quickSwitcherLabel: `Show asset folder in ${fileManagerName}`,
					subMenu: null,
					type: 'item',
					value: 'open-asset-folder-in-explorer',
					disabled: fileExplorerDisabled,
				}
			: null,
		{
			id: 'copy-asset-folder-path',
			keyHint: null,
			label: 'Copy folder path',
			leftItem: null,
			onClick: copyFolderPath,
			quickSwitcherLabel: 'Copy asset folder path',
			subMenu: null,
			type: 'item',
			value: 'copy-asset-folder-path',
		},
		copyAbsolutePath
			? {
					id: 'copy-asset-folder-absolute-path',
					keyHint: null,
					label: 'Copy absolute path',
					leftItem: null,
					onClick: copyAbsolutePath,
					quickSwitcherLabel: 'Copy asset folder absolute path',
					subMenu: null,
					type: 'item',
					value: 'copy-asset-folder-absolute-path',
				}
			: null,
		{
			type: 'divider',
			id: 'asset-folder-upload-divider',
		},
		{
			id: 'upload-assets-to-folder',
			keyHint: null,
			label: 'Upload...',
			leftItem: null,
			onClick: uploadAssets,
			quickSwitcherLabel: `Upload assets to ${folderPath}...`,
			subMenu: null,
			type: 'item',
			value: 'upload-assets-to-folder',
			disabled: mutationsDisabled,
		},
	];

	return items.filter(NoReactInternals.truthy);
};

const AssetFolderItem: React.FC<{
	readonly item: AssetFolder;
	readonly tabIndex: number;
	readonly level: number;
	readonly parentFolder: string;
	readonly toggleFolder: (
		folderName: string,
		parentName: string | null,
	) => void;
	readonly dropLocation: string | null;
	readonly setDropLocation: React.Dispatch<React.SetStateAction<string | null>>;
	readonly readOnlyStudio: boolean;
	readonly uploadAssets: (assetPath: string | null) => void;
}> = ({
	tabIndex,
	item,
	level,
	parentFolder,
	toggleFolder,
	dropLocation,
	setDropLocation,
	readOnlyStudio,
	uploadAssets,
}) => {
	const openFolderTimerRef = useRef<number | null>(null);
	const connectionStatus = useContext(StudioServerConnectionCtx)
		.previewServerState.type;
	const fileManagerName = getFileManagerName(
		window.remotion_fileSystemPlatform,
	);
	const folderPath = useMemo(() => {
		return parentFolder ? `${parentFolder}/${item.name}` : item.name;
	}, [item.name, parentFolder]);

	const {isDropDiv, onDragEnter, onDragLeave} = useAssetDragEvents({
		name: item.name,
		parentFolder,
		dropLocation,
		setDropLocation,
	});

	const folderStyle: React.CSSProperties = useMemo(() => {
		return {
			...itemStyle,
			paddingLeft: `calc(${EXPLORER_CONTENT_PADDING_LEFT} + ${(level - 1) * 11}px)`,
			...hoverableStyle({
				idleBackground: TRANSPARENT,
				hoverBackground: WHITE_ALPHA_06,
				idleColor: LIGHT_TEXT,
				hoverColor: WHITE,
			}),
		};
	}, [level]);

	const onClick = useCallback(() => {
		toggleFolder(item.name, parentFolder);
	}, [item.name, parentFolder, toggleFolder]);

	const copyFolderPath = useCallback(() => {
		copyText(folderPath)
			.then(() => {
				showNotification(`Copied '${folderPath}' to clipboard`, 1000);
			})
			.catch((err) => {
				showNotification(`Could not copy: ${err.message}`, 2000);
			});
	}, [folderPath]);

	const copyAbsolutePath = useCallback(() => {
		if (window.remotion_publicFolderExists === null) {
			return;
		}

		const content = `${window.remotion_publicFolderExists}/${folderPath}`;
		copyText(content)
			.then(() => {
				showNotification(`Copied '${content}' to clipboard`, 1000);
			})
			.catch((err) => {
				showNotification(`Could not copy: ${err.message}`, 2000);
			});
	}, [folderPath]);

	const openFolderInExplorer = useCallback(() => {
		if (!window.remotion_publicFolderExists) {
			showNotification('Could not find the public folder', 2000);
			return;
		}

		openInFileExplorer({
			directory: `${window.remotion_publicFolderExists}/${folderPath}`,
		}).catch((err) => {
			showNotification(`Could not open folder: ${err.message}`, 2000);
		});
	}, [folderPath]);

	const uploadAssetsToFolder = useCallback(() => {
		uploadAssets(folderPath);
	}, [folderPath, uploadAssets]);

	const {mutationsDisabled, fileExplorerDisabled} = getAssetActionAvailability({
		browserStudioCanMutateAssets:
			getBrowserStudioOperations() === null ? null : true,
		readOnlyStudio,
		connectionStatus,
		publicFolderExists: window.remotion_publicFolderExists,
	});

	const getContextMenuItems = useCallback((): ComboboxValue[] => {
		return getAssetFolderContextMenuItems({
			folderPath,
			fileManagerName,
			copyFolderPath,
			copyAbsolutePath:
				window.remotion_publicFolderExists === null ? null : copyAbsolutePath,
			openFolderInExplorer,
			uploadAssets: uploadAssetsToFolder,
			fileExplorerAvailable: getBrowserStudioOperations() === null,
			fileExplorerDisabled,
			mutationsDisabled,
		});
	}, [
		copyAbsolutePath,
		copyFolderPath,
		fileExplorerDisabled,
		fileManagerName,
		folderPath,
		mutationsDisabled,
		openFolderInExplorer,
		uploadAssetsToFolder,
	]);

	const Icon = item.expanded ? ExpandedFolderIcon : CollapsedFolderIcon;

	return (
		<div
			onDragEnter={onDragEnter}
			onDragLeave={onDragLeave}
			style={{
				backgroundColor: isDropDiv ? WHITE_ALPHA_06 : BACKGROUND,
			}}
		>
			<ContextMenu getItems={getContextMenuItems}>
				<Row align="center">
					<div
						role="group"
						style={folderStyle}
						className={`${HOVERABLE_CLASS_NAME} ${HOVER_GROUP_CLASS_NAME}`}
						tabIndex={tabIndex}
						aria-label={item.name}
						onClick={onClick}
						onDragEnter={(event) => {
							if (!isAssetUploadDragEvent(event)) {
								return;
							}

							if (!item.expanded) {
								openFolderTimerRef.current = window.setTimeout(() => {
									toggleFolder(item.name, parentFolder);
								}, 1000);
							}
						}}
						onDragLeave={(event) => {
							if (!isAssetUploadDragEvent(event)) {
								return;
							}

							if (openFolderTimerRef.current) {
								clearTimeout(openFolderTimerRef.current);
							}
						}}
					>
						<Icon style={iconStyle} color={CURRENT_COLOR} />
						<Spacing x={1} />
						<div style={labelStyle}>{item.name}</div>
						<div
							className={HOVER_GROUP_REVEAL_CLASS_NAME}
							style={inlineActionsStyle}
						>
							<Spacing x={0.5} />
							<ActionTooltip
								label="More actions"
								shortcut={null}
								delay={800}
								dismissOnClick
							>
								<InlineDropdown
									variant={null}
									aria-label="More actions"
									renderAction={renderContextMenuAction}
									getItems={getContextMenuItems}
									style={NO_HOVER_BACKGROUND_STYLE}
									className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
								/>
							</ActionTooltip>
						</div>
					</div>
				</Row>
			</ContextMenu>

			{item.expanded ? (
				<AssetFolderTree
					key={item.name}
					item={item.items}
					name={item.name}
					level={level}
					parentFolder={parentFolder}
					tabIndex={tabIndex}
					toggleFolder={toggleFolder}
					dropLocation={dropLocation}
					setDropLocation={setDropLocation}
					readOnlyStudio={readOnlyStudio}
					uploadAssets={uploadAssets}
				/>
			) : null}
		</div>
	);
};

export const AssetFolderTree: React.FC<{
	readonly item: AssetStructure;
	readonly name: string | null;
	readonly parentFolder: string | null;
	readonly level: number;
	readonly tabIndex: number;
	readonly toggleFolder: (
		folderName: string,
		parentName: string | null,
	) => void;
	readonly dropLocation: string | null;
	readonly setDropLocation: React.Dispatch<React.SetStateAction<string | null>>;
	readonly readOnlyStudio: boolean;
	readonly uploadAssets: (assetPath: string | null) => void;
}> = ({
	item,
	level,
	name,
	parentFolder,
	toggleFolder,
	tabIndex,
	dropLocation,
	setDropLocation,
	readOnlyStudio,
	uploadAssets,
}) => {
	const combinedParents = useMemo(() => {
		return [parentFolder, name].filter(NoReactInternals.truthy).join('/');
	}, [name, parentFolder]);
	return (
		<div>
			{item.folders.map((folder) => {
				return (
					<AssetFolderItem
						key={folder.name}
						item={folder}
						tabIndex={tabIndex}
						level={level + 1}
						parentFolder={combinedParents}
						toggleFolder={toggleFolder}
						dropLocation={dropLocation}
						setDropLocation={setDropLocation}
						readOnlyStudio={readOnlyStudio}
						uploadAssets={uploadAssets}
					/>
				);
			})}
			{item.files.map((file) => {
				return (
					<AssetSelectorItem
						key={file.src}
						item={file}
						tabIndex={tabIndex}
						level={level}
						parentFolder={combinedParents}
						readOnlyStudio={readOnlyStudio}
					/>
				);
			})}
		</div>
	);
};

const AssetSelectorItem: React.FC<{
	readonly item: StaticFile | AssetFolder;
	readonly tabIndex: number;
	readonly level: number;
	readonly parentFolder: string;
	readonly readOnlyStudio: boolean;
}> = ({item, tabIndex, level, parentFolder, readOnlyStudio}) => {
	const [isDragging, setIsDragging] = useState(false);
	const {setCanvasContent} = useContext(Internals.CompositionSetters);
	const {canvasContent} = useContext(Internals.CompositionManager);

	const relativePath = useMemo(() => {
		return parentFolder ? parentFolder + '/' + item.name : item.name;
	}, [parentFolder, item.name]);
	const {fileExplorerDisabled, fileManagerName, getContextMenuItems} =
		useAssetContextMenuItems({
			relativePath,
			readOnlyStudio,
		});
	const previewFileType = useMemo(() => {
		return getPreviewFileType(relativePath);
	}, [relativePath]);

	const selected = useMemo(() => {
		if (canvasContent && canvasContent.type === 'asset') {
			return canvasContent.asset === relativePath;
		}

		return false;
	}, [canvasContent, relativePath]);

	const canDragAsset = useMemo(() => {
		return getCanDragAsset({readOnlyStudio, relativePath});
	}, [readOnlyStudio, relativePath]);

	const rowRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		maybeScrollAssetSidebarRowIntoView({
			element: rowRef.current,
			assetPath: relativePath,
			selected,
		});
	}, [relativePath, selected]);

	const onClick = useCallback(() => {
		markAssetSidebarScrollFromRowClick(relativePath);
		setCanvasContent({type: 'asset', asset: relativePath});
		pushUrl(`/assets/${relativePath}`);
	}, [relativePath, setCanvasContent]);

	const onDragStart: React.DragEventHandler<HTMLDivElement> = useCallback(
		(e) => {
			if (!canDragAsset) {
				e.preventDefault();
				return;
			}

			setIsDragging(true);
			e.dataTransfer.effectAllowed = 'copy';
			const src = staticFile(relativePath);
			const imageMetadata =
				previewFileType === 'image' ? getCachedImageMetadata(src) : null;
			const mediaMetadata =
				previewFileType === 'audio' || previewFileType === 'video'
					? getCachedMediaMetadata(src)
					: null;
			const width = imageMetadata?.width ?? mediaMetadata?.width ?? null;
			const height = imageMetadata?.height ?? mediaMetadata?.height ?? null;
			const hasDimensions =
				width !== null &&
				height !== null &&
				Number.isInteger(width) &&
				Number.isInteger(height) &&
				width > 0 &&
				height > 0;
			const durationInSeconds =
				mediaMetadata?.duration !== undefined &&
				Number.isFinite(mediaMetadata.duration) &&
				mediaMetadata.duration > 0
					? mediaMetadata.duration
					: null;

			const dragData = StudioProtocolInternals.makeDragData({
				type: 'asset',
				assetPath: relativePath,
				width: hasDimensions ? width : null,
				height: hasDimensions ? height : null,
				durationInSeconds,
			});
			e.dataTransfer.setData(dragData.mimeType, dragData.payload);
			if (previewFileType === 'lut') {
				e.dataTransfer.setData(LUT_ASSET_DRAG_TYPE, '');
			}
		},
		[canDragAsset, previewFileType, relativePath],
	);

	const onDragEnd: React.DragEventHandler<HTMLDivElement> = useCallback(() => {
		setIsDragging(false);
	}, []);

	const style: React.CSSProperties = useMemo(() => {
		return {
			...itemStyle,
			...hoverableStyle({
				idleBackground: selected ? WHITE_ALPHA_06 : TRANSPARENT,
				hoverBackground: WHITE_ALPHA_06,
				idleColor: selected ? WHITE : LIGHT_TEXT,
				hoverColor: WHITE,
			}),
			paddingLeft: `calc(${EXPLORER_CONTENT_PADDING_LEFT} + ${level * 11}px)`,
		};
	}, [level, selected]);

	const renderFileExplorerAction: RenderInlineAction = useCallback((color) => {
		return <ExpandedFolderIcon style={revealIconStyle} color={color} />;
	}, []);

	const openAssetInExplorer = useCallback(() => {
		if (!window.remotion_publicFolderExists) {
			showNotification('Could not find the public folder', 2000);
			return;
		}

		openInFileExplorer({
			directory: window.remotion_publicFolderExists + '/' + relativePath,
		}).catch((err) => {
			showNotification(`Could not open file: ${err.message}`, 2000);
		});
	}, [relativePath]);

	const revealInExplorer: React.MouseEventHandler<HTMLButtonElement> =
		useCallback(
			(e) => {
				e.stopPropagation();
				openAssetInExplorer();
			},
			[openAssetInExplorer],
		);

	return (
		<ContextMenu getItems={getContextMenuItems}>
			<Row align="center">
				<div
					ref={rowRef}
					role="group"
					style={style}
					className={`${HOVERABLE_CLASS_NAME} ${HOVER_GROUP_CLASS_NAME}`}
					onClick={onClick}
					draggable={canDragAsset}
					onDragStart={onDragStart}
					onDragEnd={onDragEnd}
					tabIndex={tabIndex}
					aria-label={item.name}
				>
					<AssetFileIcon
						fileType={previewFileType}
						style={iconStyle}
						color={CURRENT_COLOR}
					/>
					<Spacing x={1} />
					<div style={labelStyle}>{item.name}</div>
					{!isDragging ? (
						<div
							className={HOVER_GROUP_REVEAL_CLASS_NAME}
							style={inlineActionsStyle}
						>
							<Spacing x={0.5} />
							<ActionTooltip
								label="More actions"
								shortcut={null}
								delay={800}
								dismissOnClick
							>
								<InlineDropdown
									variant={null}
									aria-label="More actions"
									renderAction={renderContextMenuAction}
									getItems={getContextMenuItems}
									style={NO_HOVER_BACKGROUND_STYLE}
									className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
								/>
							</ActionTooltip>
							{fileExplorerDisabled ? null : (
								<>
									<Spacing x={0.5} />
									<ActionTooltip
										label={`Show in ${fileManagerName}`}
										shortcut={null}
										delay={800}
										dismissOnClick
									>
										<InlineAction
											variant={null}
											aria-label={`Show in ${fileManagerName}`}
											renderAction={renderFileExplorerAction}
											onClick={revealInExplorer}
											style={NO_HOVER_BACKGROUND_STYLE}
											className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
										/>
									</ActionTooltip>
								</>
							)}
						</div>
					) : null}
				</div>
			</Row>
		</ContextMenu>
	);
};
