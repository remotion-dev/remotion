import React, {useCallback, useContext, useEffect, useRef} from 'react';
import {
	FAIL_COLOR,
	LIGHT_TEXT,
	PRIMARY_BUTTON_BACKGROUND,
	TIMELINE_BACKGROUND_COLOR,
	TRANSPARENT,
	WARNING_COLOR,
	WHITE,
	WHITE_ALPHA_08,
} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {isAssetUploadDragEvent} from '../helpers/use-asset-drag-events';
import {useResponsiveSidebarStatus} from '../helpers/use-responsive-sidebar-status';
import {PicIcon} from '../icons/frame';
import {GearIcon} from '../icons/gear';
import {ThinRenderIcon} from '../icons/render';
import {FilmIcon} from '../icons/video';
import {SelectedModalContext, SetSelectedModalContext} from '../state/modals';
import {SidebarContext, type SidebarPanel} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {InlineAction, type RenderInlineAction} from './InlineAction';
import {RenderQueueContext} from './RenderQueue/context';
import {useUpdateStatus} from './UpdateStatusContext';

export const ACTIVITY_BAR_WIDTH = 44;

const rail: React.CSSProperties = {
	position: 'relative',
	zIndex: 1,
	width: ACTIVITY_BAR_WIDTH,
	flexShrink: 0,
	display: 'flex',
	flexDirection: 'column',
	alignItems: 'center',
	gap: 2,
	padding: '4px 0',
	backgroundColor: TIMELINE_BACKGROUND_COLOR,
};

const workspaceCornerRadius = 6;
const workspaceCorner: React.CSSProperties = {
	position: 'absolute',
	left: '100%',
	width: workspaceCornerRadius,
	height: workspaceCornerRadius,
	pointerEvents: 'none',
};
const cornerColors = `${TRANSPARENT} ${workspaceCornerRadius - 0.5}px, ${TIMELINE_BACKGROUND_COLOR} ${workspaceCornerRadius}px`;
const topCorner: React.CSSProperties = {
	...workspaceCorner,
	top: 0,
	backgroundImage: `radial-gradient(circle at bottom right, ${cornerColors})`,
};
const bottomCorner: React.CSSProperties = {
	...workspaceCorner,
	bottom: 0,
	backgroundImage: `radial-gradient(circle at top right, ${cornerColors})`,
};

const button: React.CSSProperties = {
	position: 'relative',
	width: 35,
	height: 36,
	borderRadius: 8,
};

const selectedButton: React.CSSProperties = {
	...button,
	backgroundColor: WHITE_ALPHA_08,
};

const icon: React.CSSProperties = {
	width: 19,
	height: 19,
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

const updateDot: React.CSSProperties = {
	position: 'absolute',
	top: 5,
	right: 5,
	width: 7,
	height: 7,
	borderRadius: '50%',
	border: `1px solid ${TIMELINE_BACKGROUND_COLOR}`,
};

const activities: readonly {
	readonly panel: SidebarPanel | 'settings';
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
	{
		panel: 'settings',
		label: 'Settings',
		renderIcon: (color) => <GearIcon color={color} style={icon} />,
	},
];

export const ActivityBar: React.FC = () => {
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
	const activePanel = settingsOpen
		? 'settings'
		: expanded
			? selectedSidebarPanel
			: null;
	const {info, knownBugs} = useUpdateStatus();
	const updateAvailable = info?.updateAvailable || info?.skillsUpdateAvailable;
	const bugfixAvailable = info?.updateAvailable && Boolean(knownBugs?.length);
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

	const details: Partial<Record<SidebarPanel | 'settings', string | null>> = {
		settings: updateAvailable
			? bugfixAvailable
				? 'Bugfixes available'
				: 'Update available'
			: null,
		renders:
			jobCount > 0 ? `${jobCount} ${jobCount === 1 ? 'job' : 'jobs'}` : null,
	};

	return (
		<nav
			aria-label="Studio sidebar"
			className="css-reset"
			style={rail}
			onPointerDown={(event) => event.stopPropagation()}
		>
			<span aria-hidden style={topCorner} />
			<span aria-hidden style={bottomCorner} />
			{activities.map(({panel, label, renderIcon}) => {
				const selected = activePanel === panel;
				const detail = details[panel];
				return (
					<ActionTooltip
						key={panel}
						label={detail ? `${label} · ${detail}` : label}
						shortcut={null}
						delay={400}
						side="right"
						dismissOnClick
						triggerStyle={
							panel === 'settings' ? {marginTop: 'auto'} : undefined
						}
					>
						<InlineAction
							variant={null}
							className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
							style={selected ? selectedButton : button}
							unhoveredColor={selected ? WHITE : LIGHT_TEXT}
							aria-label={label}
							aria-description={detail ?? undefined}
							aria-haspopup={panel === 'settings' ? 'dialog' : undefined}
							aria-expanded={selected}
							aria-controls={
								selected && panel !== 'settings'
									? 'remotion-explorer-panel'
									: undefined
							}
							data-sidebar-panel={panel}
							onClick={() => {
								if (panel === 'settings') {
									setSelectedModal(
										settingsOpen
											? null
											: {
													type: 'settings',
													initialTab: updateAvailable ? 'updates' : 'studio',
													initialPublicLicenseKey:
														window.remotion_renderDefaults?.publicLicenseKey ??
														null,
												},
									);
								} else if (selected) {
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
									{panel === 'settings' && updateAvailable ? (
										<span
											aria-hidden
											style={{
												...updateDot,
												backgroundColor: bugfixAvailable
													? WARNING_COLOR
													: WHITE,
											}}
										/>
									) : null}
								</>
							)}
						/>
					</ActionTooltip>
				);
			})}
		</nav>
	);
};
