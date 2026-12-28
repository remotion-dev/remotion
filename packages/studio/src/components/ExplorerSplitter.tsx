import React, {useCallback, useContext} from 'react';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {SidebarContext} from '../state/sidebar';
import {ExplorerPanel} from './ExplorerPanel';
import {MenuToolbar} from './MenuToolbar';
import {SplitterContainer} from './Splitter/SplitterContainer';
import {SplitterElement} from './Splitter/SplitterElement';
import {SplitterHandle} from './Splitter/SplitterHandle';

export const MIN_SIDEBAR_WIDTH = 250;
export const MAX_SIDEBAR_WIDTH = 350;

export const ExplorerSplitter: React.FC<{
	readonly readOnlyStudio: boolean;
	readonly hideSidebar: boolean;
	readonly children: React.ReactNode;
}> = ({readOnlyStudio, hideSidebar, children}) => {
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
			header={<MenuToolbar readOnlyStudio={readOnlyStudio} />}
			width={null}
			minFlex={0.15}
			maxFlex={0.4}
			defaultFlex={0.2}
			maxFlexerSize={MAX_SIDEBAR_WIDTH}
			minFlexerSize={MIN_SIDEBAR_WIDTH}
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
