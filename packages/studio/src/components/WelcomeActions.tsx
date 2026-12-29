import React, {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {writeStaticFile} from '../api/write-static-file';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {BACKGROUND, WHITE} from '../helpers/colors';
import {getTabRoute, pushUrl} from '../helpers/url-state';
import {useBrowseElements} from '../helpers/use-browse-elements';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {BrowseElementsIcon} from '../icons/browse-elements';
import {SearchIcon} from '../icons/search';
import {UploadIcon} from '../icons/upload';
import {FilmIcon} from '../icons/video';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {SetSelectedModalContext} from '../state/modals';
import {pickFilesToImport} from './import-assets';
import {
	InspectorQuickAction,
	inspectorActionIconStyle,
	largeInspectorActionIconContainerStyle,
	largeInspectorActionIconStyle,
} from './InspectorPanel/common';
import {showNotification} from './Notifications/NotificationCenter';
import {loaderLabel} from './RunningCalculateMetadata';
import {useSelectAsset} from './use-select-asset';
import {useStaticFiles} from './use-static-files';

const container: React.CSSProperties = {
	color: WHITE,
	flex: 1,
	justifyContent: 'center',
	alignItems: 'center',
	display: 'flex',
	backgroundColor: BACKGROUND,
	flexDirection: 'column',
};

const welcomeActions: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	padding: '4px 0',
	width: 220,
};

const welcomeLabel: React.CSSProperties = {
	...loaderLabel,
	textAlign: 'center',
};

export const WelcomeActions: React.FC = () => {
	const browseElements = useBrowseElements();
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {canvasContent, compositions} = useContext(
		Internals.CompositionManager,
	);
	const {id: panelId} = useContext(EditorPanelContext)!;
	const {dispatch} = useContext(EditorPanelsContext);
	const leftSidebarStatus = useResponsiveSidebarStatus('left');
	const showOpenComposition =
		compositions.length > 0 &&
		(canvasContent?.type === 'new' || leftSidebarStatus === 'collapsed');
	const selectAsset = useSelectAsset();
	const staticFiles = useStaticFiles();
	const canMutateProject =
		getBrowserStudioOperations() !== null ||
		(previewServerState.type === 'connected' &&
			!window.remotion_isReadOnlyStudio);

	const newComposition = useCallback(() => {
		setSelectedModal({
			type: 'new-comp',
			folderName: null,
			parentName: null,
			stack: null,
			canvasCapture: null,
			openTimeline: null,
		});
	}, [setSelectedModal]);

	const importFiles = useCallback(
		async (files: File[]) => {
			const differentExistingFile = files.find((file) => {
				return staticFiles.some(
					(staticFile) =>
						staticFile.name === file.name &&
						staticFile.sizeInBytes !== file.size,
				);
			});
			if (differentExistingFile) {
				showNotification(
					`File with name ${differentExistingFile.name} already exists and is different`,
					4000,
				);
				return;
			}

			for (const file of files) {
				await writeStaticFile({
					contents: await file.arrayBuffer(),
					filePath: file.name,
				});
			}

			if (files.length > 1 && files.length <= 5) {
				dispatch({
					type: 'add-tabs',
					panelId,
					tabs: files.map((file) => ({type: 'asset', asset: file.name})),
				});
			}

			selectAsset(files[0].name);
			pushUrl(getTabRoute({type: 'asset', asset: files[0].name}));
			showNotification(
				files.length === 1
					? `Uploaded ${files[0].name} to public folder`
					: `Uploaded ${files.length} assets to public folder`,
				3000,
			);
		},
		[dispatch, panelId, selectAsset, staticFiles],
	);

	const importAsset = useCallback(async () => {
		try {
			const files = await pickFilesToImport();
			if (files.length === 0) {
				return;
			}

			await importFiles(files);
		} catch (error) {
			showNotification(`Error during upload: ${error}`, 3000);
		}
	}, [importFiles]);

	const onDragOver: React.DragEventHandler<HTMLDivElement> = useCallback(
		(event) => {
			if (
				!canMutateProject ||
				!Array.from(event.dataTransfer.types).includes('Files')
			) {
				return;
			}

			event.preventDefault();
			event.dataTransfer.dropEffect = 'copy';
		},
		[canMutateProject],
	);

	const onDrop: React.DragEventHandler<HTMLDivElement> = useCallback(
		async (event) => {
			if (
				!canMutateProject ||
				!Array.from(event.dataTransfer.types).includes('Files')
			) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			const files = Array.from(event.dataTransfer.files);
			if (files.length === 0) {
				return;
			}

			dispatch({type: 'focus', panelId});
			try {
				await importFiles(files);
			} catch (error) {
				showNotification(`Error during upload: ${error}`, 3000);
			}
		},
		[canMutateProject, dispatch, importFiles, panelId],
	);

	const openComposition = useCallback(() => {
		setSelectedModal({
			type: 'quick-switcher',
			mode: 'compositions',
			invocationTimestamp: Date.now(),
			assetSelection: null,
			compositionSelection: null,
		});
	}, [setSelectedModal]);

	return (
		<div
			style={container}
			className="css-reset"
			onDragOver={onDragOver}
			onDrop={onDrop}
		>
			{canMutateProject || showOpenComposition ? (
				<div style={welcomeActions}>
					{showOpenComposition ? (
						<InspectorQuickAction
							disabled={false}
							onClick={openComposition}
							renderIcon={(color) => (
								<SearchIcon color={color} style={inspectorActionIconStyle} />
							)}
						>
							Open composition
						</InspectorQuickAction>
					) : null}
					{canMutateProject ? (
						<>
							<InspectorQuickAction
								disabled={false}
								onClick={newComposition}
								renderIcon={(color) => (
									<FilmIcon color={color} style={inspectorActionIconStyle} />
								)}
							>
								New composition
							</InspectorQuickAction>
							<InspectorQuickAction
								disabled={false}
								onClick={importAsset}
								renderIcon={(color) => (
									<UploadIcon color={color} style={inspectorActionIconStyle} />
								)}
							>
								Import asset
							</InspectorQuickAction>
							<InspectorQuickAction
								disabled={false}
								iconContainerStyle={largeInspectorActionIconContainerStyle}
								onClick={browseElements}
								renderIcon={(color) => (
									<BrowseElementsIcon
										color={color}
										style={largeInspectorActionIconStyle}
									/>
								)}
							>
								Browse Elements
							</InspectorQuickAction>
						</>
					) : null}
				</div>
			) : (
				<div style={welcomeLabel}>Select a composition to get started.</div>
			)}
		</div>
	);
};
