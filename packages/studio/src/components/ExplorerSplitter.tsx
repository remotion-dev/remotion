import React, {useCallback, useContext} from 'react';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {SidebarContext} from '../state/sidebar';
import {ExplorerPanel} from './ExplorerPanel';
import {SplitterContainer} from './Splitter/SplitterContainer';
import {SplitterElement} from './Splitter/SplitterElement';
import {SplitterHandle} from './Splitter/SplitterHandle';

export const MAX_SIDEBAR_WIDTH = 350;

export const ExplorerSplitter: React.FC<{
	readonly readOnlyStudio: boolean;
	readonly hideSidebar: boolean;
	readonly children: React.ReactNode;
	readonly header: React.ReactNode;
}> = ({readOnlyStudio, hideSidebar, header, children}) => {
	const {
		leftSidebarOverlayOpen,
		setSidebarCollapsedState,
		setSidebarCollapsedDuringDrag,
	} = useContext(SidebarContext);
	const leftSidebarStatus = useResponsiveSidebarStatus('left');
	const showSidebar =
		!hideSidebar && leftSidebarStatus === 'expanded' && !leftSidebarOverlayOpen;
	const onCollapse = useCallback(() => {
		setSidebarCollapsedState({left: 'collapsed', right: null});
	}, [setSidebarCollapsedState]);

	return (
		<SplitterContainer
			header={header}
			width={null}
			minFlex={0.15}
			maxFlex={0.4}
			defaultFlex={0.2}
			maxFlexerSize={MAX_SIDEBAR_WIDTH}
			minFlexerSize={getStudioExperimentalNewLayout() ? 250 : null}
			maxAntiFlexerSize={null}
			minAntiFlexerSize={null}
			id="sidebar-to-preview"
			orientation="vertical"
		>
			{showSidebar ? (
				<SplitterElement sticky={null} type="flexer">
					<ExplorerPanel
						readOnlyStudio={readOnlyStudio}
						onCompositionSelected={null}
					/>
				</SplitterElement>
			) : null}
			{showSidebar ? (
				<SplitterHandle
					label="Left sidebar width"
					allowToCollapse="left"
					onCollapse={onCollapse}
					onCollapseDuringDrag={setSidebarCollapsedDuringDrag}
				/>
			) : null}
			<SplitterElement sticky={null} type="anti-flexer">
				{children}
			</SplitterElement>
		</SplitterContainer>
	);
};
