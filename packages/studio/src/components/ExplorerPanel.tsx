import React, {useContext, useState} from 'react';
import {BACKGROUND, TIMELINE_BACKGROUND_COLOR} from '../helpers/colors';
import {SidebarContext} from '../state/sidebar';
import {AssetSelector} from './AssetSelector';
import {CompositionSelector} from './CompositionSelector';
import {CompSelectorRef} from './CompSelectorRef';
import {ProjectBar} from './ProjectBar';
import {QuickSwitcherButton} from './QuickSwitcher/QuickSwitcherButton';
import {RenderQueue} from './RenderQueue';
import {SettingsButton} from './SettingsButton';
import {SidebarPanelButtons} from './SidebarPanelButtons';

const container = {
	height: '100%',
	width: '100%',
	maxWidth: '100%',
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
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
	const {selectedSidebarPanel} = useContext(SidebarContext);

	const [draggingOutput, setDraggingOutput] = useState(false);
	const showQueue = selectedSidebarPanel === 'renders';

	return (
		<CompSelectorRef>
			<div
				id="remotion-explorer-panel"
				role="region"
				aria-label={selectedSidebarPanel}
				style={container}
				className="css-reset"
				onPointerDown={(event) => event.stopPropagation()}
			>
				<ProjectBar>
					<QuickSwitcherButton
						mode={selectedSidebarPanel === 'assets' ? 'assets' : 'compositions'}
					/>
					<SettingsButton />
				</ProjectBar>
				<div style={panelContent}>
					<SidebarPanelButtons />
					{selectedSidebarPanel === 'compositions' ? (
						<CompositionSelector
							onCompositionSelected={onCompositionSelected}
						/>
					) : null}
					{selectedSidebarPanel === 'assets' ? (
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
				</div>
			</div>
		</CompSelectorRef>
	);
};
