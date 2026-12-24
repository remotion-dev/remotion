import React, {useContext} from 'react';
import {
	DIVIDER_BORDER,
	FAIL_COLOR,
	PRIMARY_BUTTON_BACKGROUND,
	WHITE,
} from '../helpers/colors';
import {SidebarContext} from '../state/sidebar';
import {EXPLORER_ROW_MARGIN_LEFT} from './explorer-row-style';
import {RenderQueueContext} from './RenderQueue/context';
import {SidebarSegmentedControl} from './SegmentedControl';

const header: React.CSSProperties = {
	padding: `5px 32px 5px ${EXPLORER_ROW_MARGIN_LEFT}px`,
	borderBottom: DIVIDER_BORDER,
};

const jobBadge: React.CSSProperties = {
	marginLeft: 3,
	alignSelf: 'center',
	padding: '0 2px',
	minWidth: 15,
	borderRadius: 8,
	color: WHITE,
	fontSize: 10,
	lineHeight: '13px',
	textAlign: 'center',
	pointerEvents: 'none',
};

export const SidebarPanelButtons: React.FC<{
	readonly onAssetDragEnter: React.DragEventHandler;
	readonly cancelAssetHover: () => void;
}> = ({onAssetDragEnter, cancelAssetHover}) => {
	const {selectedSidebarPanel, setSelectedSidebarPanel} =
		useContext(SidebarContext);
	const {jobs, captionJobs, videoMattingJobs} = useContext(RenderQueueContext);
	const jobCount = jobs.length + captionJobs.length + videoMattingJobs.length;
	const hasFailedJobs = [jobs, captionJobs, videoMattingJobs].some((queue) =>
		queue.some((job) => job.status === 'failed'),
	);

	return (
		<div style={header}>
			<SidebarSegmentedControl
				items={[
					{
						key: 'compositions',
						label: 'Compositions',
						selected: selectedSidebarPanel === 'compositions',
						onClick: () => setSelectedSidebarPanel('compositions'),
					},
					{
						key: 'assets',
						label: 'Assets',
						selected: selectedSidebarPanel === 'assets',
						onClick: () => setSelectedSidebarPanel('assets'),
						onDragEnter: onAssetDragEnter,
						onDragLeave: cancelAssetHover,
						onDrop: cancelAssetHover,
					},
					{
						key: 'renders',
						'aria-description':
							jobCount > 0
								? `${jobCount} ${jobCount === 1 ? 'job' : 'jobs'}`
								: undefined,
						label: (
							<>
								Renders
								{jobCount > 0 ? (
									<span
										aria-hidden
										style={{
											...jobBadge,
											backgroundColor: hasFailedJobs
												? FAIL_COLOR
												: PRIMARY_BUTTON_BACKGROUND,
										}}
									>
										{jobCount > 99 ? '99+' : jobCount}
									</span>
								) : null}
							</>
						),
						selected: selectedSidebarPanel === 'renders',
						onClick: () => setSelectedSidebarPanel('renders'),
					},
				]}
			/>
		</div>
	);
};
