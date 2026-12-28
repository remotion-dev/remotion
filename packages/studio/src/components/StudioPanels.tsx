import React, {useCallback, useContext, useEffect} from 'react';
import {Internals} from 'remotion';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {SelectedModalContext, SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {HigherZIndex, ZIndexContext} from '../state/z-index';
import {ElementLibraryModal} from './ElementLibraryModal';
import {ExplorerSplitter} from './ExplorerSplitter';
import {MenuToolbar} from './MenuToolbar';
import MobilePanel from './MobilePanel';
import {SettingsCanvas, SettingsModal} from './SettingsModal';
import {WorkspaceCorners} from './WorkspaceCorners';

const classicToolbar: React.CSSProperties = {flexShrink: 0};
const hiddenToolbar: React.CSSProperties = {visibility: 'hidden'};

const content: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	minHeight: 0,
};

const chrome: React.CSSProperties = {display: 'contents'};
const workspace: React.CSSProperties = {
	...content,
	position: 'relative',
};

export const StudioPanels: React.FC<{
	readonly children: React.ReactNode;
	readonly readOnlyStudio: boolean;
}> = ({children, readOnlyStudio}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const {canvasContent} = useContext(Internals.CompositionManager);
	const settingsActive = canvasContent?.type === 'settings';
	const editorZIndex = useContext(ZIndexContext);
	const selectedModal = useContext(SelectedModalContext);
	const {leftSidebarOverlayOpen, setLeftSidebarOverlayOpen} =
		useContext(SidebarContext);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const library =
		selectedModal?.type === 'element-library'
			? selectedModal
			: selectedModal?.type === 'element-install' ||
				  selectedModal?.type === 'confirmation-dialog'
				? selectedModal.library
				: null;
	const settings = selectedModal?.type === 'settings' ? selectedModal : null;
	const hideWorkspace = settings !== null || library !== null;
	const dismiss = useCallback(() => {
		setSelectedModal(null);
	}, [setSelectedModal]);
	const closeLeftSidebarOverlay = useCallback(() => {
		setLeftSidebarOverlayOpen(false);
	}, [setLeftSidebarOverlayOpen]);
	useEffect(() => {
		if (experimentalLayout && (selectedModal !== null || settingsActive)) {
			closeLeftSidebarOverlay();
		}
	}, [
		closeLeftSidebarOverlay,
		experimentalLayout,
		selectedModal,
		settingsActive,
	]);

	const settingsPanel = settings ? (
		<SettingsModal
			key={`${settings.initialTab}-${settings.initialPublicLicenseKey}`}
			initialTab={settings.initialTab}
			initialPublicLicenseKey={settings.initialPublicLicenseKey}
		/>
	) : null;
	const libraryPanel = library ? (
		<ElementLibraryModal
			name={library.name}
			url={library.url}
			installState={
				selectedModal?.type === 'element-install' ? selectedModal : null
			}
			confirmationState={
				selectedModal?.type === 'confirmation-dialog' ? selectedModal : null
			}
		/>
	) : null;

	if (!experimentalLayout) {
		return (
			<>
				<div style={classicToolbar}>
					<div
						inert={hideWorkspace}
						aria-hidden={hideWorkspace}
						style={hideWorkspace ? hiddenToolbar : undefined}
					>
						<MenuToolbar readOnlyStudio={readOnlyStudio} />
					</div>
					<HigherZIndex
						disabled={!hideWorkspace}
						onEscape={dismiss}
						onOutsideClick={null}
					>
						{settingsPanel}
						{libraryPanel}
					</HigherZIndex>
				</div>
				<div
					inert={hideWorkspace}
					aria-hidden={hideWorkspace}
					style={{...content, visibility: hideWorkspace ? 'hidden' : undefined}}
				>
					{children}
				</div>
			</>
		);
	}

	return (
		<>
			<div
				style={{...content, visibility: library ? 'hidden' : undefined}}
				inert={library !== null}
				aria-hidden={library !== null}
			>
				<HigherZIndex
					disabled={!leftSidebarOverlayOpen}
					containerStyle={chrome}
					onEscape={closeLeftSidebarOverlay}
					onOutsideClick={null}
				>
					{leftSidebarOverlayOpen && selectedModal === null ? (
						<MobilePanel
							readOnlyStudio={readOnlyStudio}
							onClose={closeLeftSidebarOverlay}
						/>
					) : null}
					<ExplorerSplitter
						header={<MenuToolbar readOnlyStudio={readOnlyStudio} />}
						readOnlyStudio={readOnlyStudio}
						hideSidebar={library !== null}
					>
						<div style={workspace}>
							<ZIndexContext.Provider value={editorZIndex}>
								{settingsActive ? <SettingsCanvas /> : children}
							</ZIndexContext.Provider>
							<WorkspaceCorners />
						</div>
					</ExplorerSplitter>
				</HigherZIndex>
			</div>
			{libraryPanel === null ? null : (
				<HigherZIndex
					onEscape={dismiss}
					onOutsideClick={null}
					containerStyle={chrome}
				>
					{libraryPanel}
				</HigherZIndex>
			)}
		</>
	);
};
