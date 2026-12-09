import React, {useCallback, useContext, useEffect} from 'react';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {SelectedModalContext, SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {HigherZIndex} from '../state/z-index';
import {ACTIVITY_BAR_WIDTH, ActivityBar} from './ActivityBar';
import {ElementLibraryModal} from './ElementLibraryModal';
import {MenuToolbar} from './MenuToolbar';
import MobilePanel from './MobilePanel';
import {SettingsModal} from './SettingsModal';
import {WorkspaceCorners} from './WorkspaceCorners';

const grid: React.CSSProperties = {
	display: 'grid',
	isolation: 'isolate',
	gridTemplateAreas: '"toolbar toolbar" "picker workspace"',
	gridTemplateColumns: `${ACTIVITY_BAR_WIDTH}px minmax(0, 1fr)`,
	gridTemplateRows: 'auto minmax(0, 1fr)',
	flex: 1,
	minHeight: 0,
};

const classicToolbar: React.CSSProperties = {flexShrink: 0};
const hiddenToolbar: React.CSSProperties = {visibility: 'hidden'};

const content: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	minHeight: 0,
};

const chrome: React.CSSProperties = {display: 'contents'};
const toolbar: React.CSSProperties = {gridArea: 'toolbar'};
const picker: React.CSSProperties = {gridArea: 'picker', display: 'flex'};

const workspace: React.CSSProperties = {
	gridArea: 'workspace',
	zIndex: 0,
	minHeight: 0,
	display: 'flex',
	flexDirection: 'column',
	minWidth: 0,
};

const hiddenWorkspace: React.CSSProperties = {
	...workspace,
	// Keep the canvas measurable and hide even descendants with visibility: visible.
	opacity: 0,
	visibility: 'hidden',
};

export const StudioPanels: React.FC<{
	readonly children: React.ReactNode;
	readonly readOnlyStudio: boolean;
}> = ({children, readOnlyStudio}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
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
		<div style={grid}>
			<HigherZIndex
				disabled={settings === null}
				containerStyle={chrome}
				onEscape={dismiss}
				onOutsideClick={null}
			>
				<div
					style={toolbar}
					inert={library !== null}
					aria-hidden={library !== null}
				>
					<MenuToolbar readOnlyStudio={readOnlyStudio} />
				</div>
				<div
					style={picker}
					inert={library !== null}
					aria-hidden={library !== null}
				>
					{leftSidebarOverlayOpen && selectedModal === null ? (
						<MobilePanel
							readOnlyStudio={readOnlyStudio}
							onClose={closeLeftSidebarOverlay}
						/>
					) : (
						<ActivityBar />
					)}
				</div>
				{settingsPanel ? (
					<div style={{...workspace, position: 'relative'}}>
						{settingsPanel}
						<WorkspaceCorners />
					</div>
				) : null}
			</HigherZIndex>
			<div
				inert={hideWorkspace}
				aria-hidden={hideWorkspace}
				style={hideWorkspace ? hiddenWorkspace : workspace}
			>
				{children}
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
		</div>
	);
};
