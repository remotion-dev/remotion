import React, {useCallback, useContext, useEffect} from 'react';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {SelectedModalContext, SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {HigherZIndex, ZIndexContext} from '../state/z-index';
import {ElementLibraryModal} from './ElementLibraryModal';
import {ExplorerSplitter} from './ExplorerSplitter';
import {MenuToolbar} from './MenuToolbar';
import MobilePanel from './MobilePanel';
import {SettingsModal} from './SettingsModal';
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
	display: 'grid',
	gridTemplateRows: 'minmax(0, 1fr)',
	gridTemplateColumns: 'minmax(0, 1fr)',
	position: 'relative',
	flex: 1,
	minHeight: 0,
};

const workspacePanel: React.CSSProperties = {
	...content,
	gridArea: '1 / 1',
};

const hiddenWorkspace: React.CSSProperties = {
	...workspacePanel,
	// Keep the canvas measurable and hide even descendants with visibility: visible.
	opacity: 0,
	visibility: 'hidden',
};

export const StudioPanels: React.FC<{
	readonly children: React.ReactNode;
	readonly readOnlyStudio: boolean;
}> = ({children, readOnlyStudio}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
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
		if (
			experimentalLayout &&
			selectedModal !== null &&
			selectedModal.type !== 'settings'
		) {
			closeLeftSidebarOverlay();
		}
	}, [closeLeftSidebarOverlay, experimentalLayout, selectedModal]);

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
				style={content}
				inert={library !== null}
				aria-hidden={library !== null}
			>
				<HigherZIndex
					disabled={settings === null && !leftSidebarOverlayOpen}
					containerStyle={chrome}
					onEscape={settings ? dismiss : closeLeftSidebarOverlay}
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
						hideSidebar={hideWorkspace}
					>
						<div style={workspace}>
							<div
								inert={hideWorkspace}
								aria-hidden={hideWorkspace}
								style={hideWorkspace ? hiddenWorkspace : workspacePanel}
							>
								<ZIndexContext.Provider value={editorZIndex}>
									{children}
								</ZIndexContext.Provider>
							</div>
							{settingsPanel ? (
								<div style={workspacePanel}>{settingsPanel}</div>
							) : (
								<WorkspaceCorners />
							)}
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
