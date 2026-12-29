import React, {useCallback, useContext, useEffect, useRef} from 'react';
import {DIVIDER_BORDER} from '../helpers/colors';
import {isAssetUploadDragEvent} from '../helpers/use-asset-drag-events';
import {SidebarContext} from '../state/sidebar';
import {EXPLORER_ROW_HORIZONTAL_MARGIN} from './explorer-row-style';
import {RenderQueueContext} from './RenderQueue/context';
import {SidebarSegmentedControl} from './SegmentedControl';

const header: React.CSSProperties = {
	padding: `5px ${EXPLORER_ROW_HORIZONTAL_MARGIN}px`,
	borderBottom: DIVIDER_BORDER,
};

const labelStyle: React.CSSProperties = {font: 'inherit', color: 'inherit'};

const compositionsLabel = (
	<>
		<span className="__remotion-compositions-full" style={labelStyle}>
			Compositions
		</span>
		<span className="__remotion-compositions-short" style={labelStyle}>
			Comps
		</span>
	</>
);

export const SidebarPanelButtons: React.FC = () => {
	const {selectedSidebarPanel, setSelectedSidebarPanel} =
		useContext(SidebarContext);
	const {jobs, captionJobs, videoMattingJobs} = useContext(RenderQueueContext);
	const jobCount = jobs.length + captionJobs.length + videoMattingJobs.length;

	const assetTabFocusTimer = useRef<number | null>(null);
	const cancelAssetHover = useCallback(() => {
		if (assetTabFocusTimer.current !== null) {
			window.clearTimeout(assetTabFocusTimer.current);
			assetTabFocusTimer.current = null;
		}
	}, []);
	useEffect(() => cancelAssetHover, [cancelAssetHover]);

	const onAssetDragEnter: React.DragEventHandler = (event) => {
		if (
			selectedSidebarPanel === 'assets' ||
			!isAssetUploadDragEvent(event) ||
			assetTabFocusTimer.current !== null
		) {
			return;
		}

		assetTabFocusTimer.current = window.setTimeout(() => {
			assetTabFocusTimer.current = null;
			setSelectedSidebarPanel('assets');
		}, 500);
	};

	return (
		<div style={header}>
			<SidebarSegmentedControl
				items={[
					{
						key: 'compositions',
						'aria-label': 'Compositions',
						label: compositionsLabel,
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
						label: 'Renders',
						selected: selectedSidebarPanel === 'renders',
						onClick: () => setSelectedSidebarPanel('renders'),
					},
				]}
			/>
			<style>{`
				.__remotion-compositions-short {
					display: none;
				}
				@container (width < 7em) {
					.__remotion-compositions-full {
						display: none;
					}
					.__remotion-compositions-short {
						display: inline;
					}
				}
			`}</style>
		</div>
	);
};
