import React, {useCallback, useContext, useEffect, useRef} from 'react';
import {
	FAIL_COLOR,
	LIGHT_TEXT,
	PRIMARY_BUTTON_BACKGROUND,
	TIMELINE_BACKGROUND_COLOR,
	WHITE,
	WHITE_ALPHA_08,
} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {isAssetUploadDragEvent} from '../helpers/use-asset-drag-events';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {PicIcon} from '../icons/frame';
import {ThinRenderIcon} from '../icons/render';
import {FilmIcon} from '../icons/video';
import {SelectedModalContext, SetSelectedModalContext} from '../state/modals';
import {SidebarContext, type SidebarPanel} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {InlineAction, type RenderInlineAction} from './InlineAction';
import {navigationIconButtonStyle} from './layout';
import {QuickSwitcherButton} from './QuickSwitcher/QuickSwitcherButton';
import {RenderQueueContext} from './RenderQueue/context';
import {SettingsButton} from './SettingsButton';

const button: React.CSSProperties = {
	...navigationIconButtonStyle,
	position: 'relative',
	height: 24,
	borderRadius: 4,
};

const selectedButton: React.CSSProperties = {
	...button,
	backgroundColor: WHITE_ALPHA_08,
};

const icon: React.CSSProperties = {
	width: 16,
	height: 16,
	pointerEvents: 'none',
};

const jobBadge: React.CSSProperties = {
	position: 'absolute',
	right: 0,
	bottom: 2,
	padding: '0 3px',
	minWidth: 15,
	borderRadius: 8,
	border: `1px solid ${TIMELINE_BACKGROUND_COLOR}`,
	color: WHITE,
	fontSize: 10,
	lineHeight: '13px',
	textAlign: 'center',
	pointerEvents: 'none',
};

const panels: readonly {
	readonly panel: SidebarPanel;
	readonly label: string;
	readonly renderIcon: RenderInlineAction;
}[] = [
	{
		panel: 'compositions',
		label: 'Compositions',
		renderIcon: (color) => <FilmIcon color={color} style={icon} />,
	},
	{
		panel: 'assets',
		label: 'Assets',
		renderIcon: (color) => <PicIcon color={color} style={icon} />,
	},
	{
		panel: 'renders',
		label: 'Renders',
		renderIcon: (color) => (
			<ThinRenderIcon fill={color} svgProps={{style: icon}} />
		),
	},
];

export const SidebarPanelButtons: React.FC<{
	readonly showUpdates: boolean;
}> = ({showUpdates}) => {
	const {
		selectedSidebarPanel,
		leftSidebarOverlayOpen,
		openSidebarPanel,
		toggleSidebarPanel,
	} = useContext(SidebarContext);
	const leftSidebarStatus = useResponsiveSidebarStatus('left');
	const settingsOpen = useContext(SelectedModalContext)?.type === 'settings';
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const expanded = leftSidebarOverlayOpen || leftSidebarStatus === 'expanded';
	const activePanel = expanded && !settingsOpen ? selectedSidebarPanel : null;
	const {jobs, captionJobs, videoMattingJobs} = useContext(RenderQueueContext);
	const jobCount = jobs.length + captionJobs.length + videoMattingJobs.length;
	const hasFailedJobs = [jobs, captionJobs, videoMattingJobs].some((queue) =>
		queue.some((job) => job.status === 'failed'),
	);
	const hoverTimer = useRef<number | null>(null);
	const cancelAssetHover = useCallback(() => {
		if (hoverTimer.current !== null) {
			window.clearTimeout(hoverTimer.current);
			hoverTimer.current = null;
		}
	}, []);
	useEffect(() => cancelAssetHover, [cancelAssetHover]);

	const showSidebarPanel = (panel: SidebarPanel) => {
		if (settingsOpen) {
			setSelectedModal(null);
		}

		openSidebarPanel(panel);
	};

	const onAssetDragEnter: React.DragEventHandler<HTMLButtonElement> = (
		event,
	) => {
		if (
			activePanel === 'assets' ||
			!isAssetUploadDragEvent(event) ||
			hoverTimer.current !== null
		)
			return;
		hoverTimer.current = window.setTimeout(() => {
			hoverTimer.current = null;
			showSidebarPanel('assets');
		}, 500);
	};

	return (
		<>
			<QuickSwitcherButton
				variant="toolbar"
				mode={selectedSidebarPanel === 'assets' ? 'assets' : 'compositions'}
			/>
			{panels.map(({panel, label, renderIcon}) => {
				const selected = activePanel === panel;
				const detail =
					panel === 'renders' && jobCount > 0
						? `${jobCount} ${jobCount === 1 ? 'job' : 'jobs'}`
						: null;
				return (
					<ActionTooltip
						key={panel}
						label={detail ? `${label} · ${detail}` : label}
						shortcut={null}
						delay={400}
						dismissOnClick
					>
						<InlineAction
							variant={null}
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							style={selected ? selectedButton : button}
							unhoveredColor={selected ? WHITE : LIGHT_TEXT}
							aria-label={label}
							aria-description={detail ?? undefined}
							aria-expanded={selected}
							aria-controls={selected ? 'remotion-explorer-panel' : undefined}
							data-sidebar-panel={panel}
							onClick={() => {
								if (selected) {
									toggleSidebarPanel(panel);
								} else {
									showSidebarPanel(panel);
								}
							}}
							onDragEnter={panel === 'assets' ? onAssetDragEnter : undefined}
							onDragLeave={panel === 'assets' ? cancelAssetHover : undefined}
							onDrop={panel === 'assets' ? cancelAssetHover : undefined}
							renderAction={(color) => (
								<>
									{renderIcon(color)}
									{panel === 'renders' && jobCount > 0 ? (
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
							)}
						/>
					</ActionTooltip>
				);
			})}
			<SettingsButton showUpdates={showUpdates} />
		</>
	);
};
