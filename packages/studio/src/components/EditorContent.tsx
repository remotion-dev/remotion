import React, {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {AudioLevelsContext} from '../state/audio-levels';
import {ActivePanelContext} from '../state/editor-panels';
import {Transform3DModeStateProvider} from '../state/transform-3d-mode';
import {AudioLevels} from './AudioLevels';
import {TitleUpdater} from './CurrentCompositionSideEffects';
import {Diagnostics} from './Diagnostics';
import {ElementLibraryTab} from './ElementLibraryTab';
import {ElementsTab} from './ElementsTab';
import {GlobalKeybindings} from './GlobalKeybindings';
import {InitialCompositionLoader} from './InitialCompositionLoader';
import {PanelToolbar} from './PanelToolbar';
import {SettingsCanvas} from './SettingsCanvas';
import {SplitterContainer} from './Splitter/SplitterContainer';
import {SplitterElement} from './Splitter/SplitterElement';
import {SplitterHandle} from './Splitter/SplitterHandle';
import {shouldClearSelectionOnPointerDown} from './Timeline/should-clear-selection-on-pointer-down';
import {Timeline} from './Timeline/Timeline';
import {useTimelineRefs} from './Timeline/timeline-refs';
import {TimelineEmptyState} from './Timeline/TimelineEmptyState';
import {TimelineKeyframeDragStateProvider} from './Timeline/TimelineKeyframeDragState';
import {
	deselectOnBackgroundClick,
	TimelineSelectionProvider,
	useCurrentTimelineSelectionStateAsRef,
} from './Timeline/TimelineSelection';
import {WebMcpPanel} from './WebMcp';
import {WelcomeActions} from './WelcomeActions';
import {WorkspaceCorners} from './WorkspaceCorners';

const noop = () => undefined;

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	height: 0,
};

const StudioClearSelectionArea: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const currentSelection = useCurrentTimelineSelectionStateAsRef();

	const onPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (!shouldClearSelectionOnPointerDown(e)) {
				return;
			}

			deselectOnBackgroundClick(currentSelection.current);
		},
		[currentSelection],
	);

	return (
		<div style={container} onPointerDown={onPointerDown}>
			{children}
		</div>
	);
};

export const EditorContent: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const {timelineViewportRef} = useTimelineRefs();

	const active = useContext(ActivePanelContext);
	const {visible: audioLevelsVisible} = useContext(AudioLevelsContext);
	const {canvasContent, currentAssetMetadata} = useContext(
		Internals.CompositionManager,
	);

	const showTimeline =
		canvasContent?.type === 'composition' || currentAssetMetadata !== null;

	const content = (
		<SplitterContainer
			header={null}
			orientation="horizontal"
			width={null}
			id="top-to-bottom"
			maxFlex={0.9}
			minFlex={0.2}
			defaultFlex={0.75}
			maxFlexerSize={null}
			minFlexerSize={null}
			maxAntiFlexerSize={null}
			minAntiFlexerSize={null}
		>
			<SplitterElement sticky={null} type="flexer">
				{children}
			</SplitterElement>
			<SplitterHandle
				label="Preview height"
				allowToCollapse="none"
				onCollapse={noop}
				onCollapseDuringDrag={null}
			/>
			<SplitterElement sticky={null} type="anti-flexer">
				<div style={{display: 'flex', flex: 1, minHeight: 0}}>
					<div
						ref={timelineViewportRef}
						className="__remotion-timeline-viewport"
						role="region"
						aria-label="Timeline"
						style={{
							display: 'flex',
							flexDirection: 'column',
							flex: 1,
							minWidth: 0,
							position: 'relative',
							overflow: 'hidden',
						}}
					>
						{showTimeline ? <Timeline /> : <TimelineEmptyState />}
					</div>
					{audioLevelsVisible ? <AudioLevels /> : null}
				</div>
			</SplitterElement>
		</SplitterContainer>
	);

	return (
		<TimelineSelectionProvider>
			<WebMcpPanel />
			{active ? <Diagnostics /> : null}
			<Transform3DModeStateProvider>
				<StudioClearSelectionArea>
					<InitialCompositionLoader />
					{active ? (
						<>
							<TitleUpdater />
							<GlobalKeybindings />
						</>
					) : null}
					<PanelToolbar />
					<div style={{...container, position: 'relative'}}>
						{canvasContent?.type === 'elements' ? (
							<ElementsTab />
						) : canvasContent?.type === 'element-library' ? (
							<ElementLibraryTab
								key={canvasContent.libraryUrl}
								libraryUrl={canvasContent.libraryUrl}
							/>
						) : canvasContent?.type === 'settings' ? (
							<SettingsCanvas />
						) : canvasContent?.type === 'new' ? (
							<WelcomeActions />
						) : (
							<TimelineKeyframeDragStateProvider>
								{content}
							</TimelineKeyframeDragStateProvider>
						)}
						<WorkspaceCorners />
					</div>
				</StudioClearSelectionArea>
			</Transform3DModeStateProvider>
		</TimelineSelectionProvider>
	);
};
