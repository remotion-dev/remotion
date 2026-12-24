import React, {
	useCallback,
	useContext,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from 'react';
import {BACKGROUND, TIMELINE_BACKGROUND_COLOR} from '../helpers/colors';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {isAssetUploadDragEvent} from '../helpers/use-asset-drag-events';
import {SidebarContext} from '../state/sidebar';
import {AssetSelector} from './AssetSelector';
import {CompositionSelector} from './CompositionSelector';
import {CompSelectorRef} from './CompSelectorRef';
import {
	explorerSidebarTabs,
	type ExplorerSidebarPanel,
} from './ExplorerPanelRef';
import {ProjectBar} from './ProjectBar';
import {QuickSwitcherButton} from './QuickSwitcher/QuickSwitcherButton';
import {RenderQueue} from './RenderQueue';
import {SettingsButton} from './SettingsButton';
import {SidebarPanelButtons} from './SidebarPanelButtons';
import {Tab, Tabs} from './Tabs';

const container: React.CSSProperties = {
	height: '100%',
	width: '100%',
	maxWidth: '100%',
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
};

const activityPanel = {
	...container,
	gap: 4,
	minHeight: 0,
	'--remotion-studio-background': TIMELINE_BACKGROUND_COLOR,
	backgroundColor: BACKGROUND,
} as React.CSSProperties;

const panelContent: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	position: 'relative',
	flex: 1,
	minHeight: 0,
};

const renderQueue: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	minHeight: 0,
};

const draggingQueue: React.CSSProperties = {
	...renderQueue,
	position: 'absolute',
	inset: 0,
	opacity: 0,
	pointerEvents: 'none',
};

export const ExplorerPanel: React.FC<{
	readonly readOnlyStudio: boolean;
	readonly onCompositionSelected: (() => void) | null;
}> = ({readOnlyStudio, onCompositionSelected}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const {
		selectedSidebarPanel,
		setSelectedSidebarPanel,
		leftSidebarOverlayOpen,
	} = useContext(SidebarContext);
	const [explorerPanel, setExplorerPanel] = useState<ExplorerSidebarPanel>(() =>
		!leftSidebarOverlayOpen &&
		window.localStorage.getItem('remotion.sidebarPanel') === 'assets'
			? 'assets'
			: 'compositions',
	);
	const selectExplorerPanel = useCallback((selection: ExplorerSidebarPanel) => {
		setExplorerPanel(selection);
		window.localStorage.setItem('remotion.sidebarPanel', selection);
	}, []);
	useImperativeHandle(
		experimentalLayout ? null : explorerSidebarTabs,
		() => ({
			getSelectedPanel: () => explorerPanel,
			selectAssetsPanel: () => selectExplorerPanel('assets'),
			selectCompositionPanel: () => selectExplorerPanel('compositions'),
		}),
		[explorerPanel, selectExplorerPanel],
	);

	const assetTabFocusTimer = useRef<number | null>(null);
	const cancelAssetHover = useCallback(() => {
		if (assetTabFocusTimer.current !== null) {
			window.clearTimeout(assetTabFocusTimer.current);
			assetTabFocusTimer.current = null;
		}
	}, []);
	useEffect(() => cancelAssetHover, [cancelAssetHover]);

	const [draggingOutput, setDraggingOutput] = useState(false);
	const panel = experimentalLayout ? selectedSidebarPanel : explorerPanel;
	const showQueue = panel === 'renders';
	const onAssetDragEnter: React.DragEventHandler = (event) => {
		if (
			panel === 'assets' ||
			!isAssetUploadDragEvent(event) ||
			assetTabFocusTimer.current !== null
		) {
			return;
		}

		assetTabFocusTimer.current = window.setTimeout(() => {
			assetTabFocusTimer.current = null;
			if (experimentalLayout) {
				setSelectedSidebarPanel('assets');
			} else {
				selectExplorerPanel('assets');
			}
		}, 500);
	};

	const panels = (
		<>
			{experimentalLayout ? (
				<SidebarPanelButtons
					onAssetDragEnter={onAssetDragEnter}
					cancelAssetHover={cancelAssetHover}
				/>
			) : (
				<Tabs style={{backgroundColor: BACKGROUND}}>
					<Tab
						selected={panel === 'compositions'}
						onClick={() => selectExplorerPanel('compositions')}
					>
						Compositions
					</Tab>
					<Tab
						selected={panel === 'assets'}
						onClick={() => selectExplorerPanel('assets')}
						onDragEnter={onAssetDragEnter}
						onDragLeave={cancelAssetHover}
					>
						Assets
					</Tab>
				</Tabs>
			)}
			{panel === 'compositions' ? (
				<CompositionSelector onCompositionSelected={onCompositionSelected} />
			) : null}
			{panel === 'assets' ? (
				<AssetSelector readOnlyStudio={readOnlyStudio} />
			) : null}
			{/* Keep the native drag source mounted when hovering Assets. */}
			{showQueue || draggingOutput ? (
				<div
					style={showQueue ? renderQueue : draggingQueue}
					aria-hidden={!showQueue}
					inert={!showQueue}
					onDragStart={(event) => {
						if (!event.defaultPrevented) setDraggingOutput(true);
					}}
					onDragEnd={() => setDraggingOutput(false)}
				>
					<RenderQueue />
				</div>
			) : null}
		</>
	);

	return (
		<CompSelectorRef>
			<div
				id={experimentalLayout ? 'remotion-explorer-panel' : undefined}
				role={experimentalLayout ? 'region' : undefined}
				aria-label={experimentalLayout ? panel : undefined}
				style={experimentalLayout ? activityPanel : container}
				className="css-reset"
				onPointerDown={(event) => event.stopPropagation()}
			>
				{experimentalLayout ? (
					<>
						<ProjectBar>
							<QuickSwitcherButton
								variant="toolbar"
								mode={panel === 'assets' ? 'assets' : 'compositions'}
							/>
							<SettingsButton />
						</ProjectBar>
						<div style={panelContent}>{panels}</div>
					</>
				) : (
					panels
				)}
			</div>
		</CompSelectorRef>
	);
};
