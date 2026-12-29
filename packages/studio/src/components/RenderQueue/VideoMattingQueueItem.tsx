import React, {useCallback, useContext, useMemo} from 'react';
import {CURRENT_COLOR, FAIL_COLOR} from '../../helpers/colors';
import {getTabRoute, pushUrl} from '../../helpers/url-state';
import {EllipsisIcon} from '../../icons/ellipsis';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import {InlineDropdown} from '../InlineDropdown';
import {Row, Spacing} from '../layout';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {usePanelActions} from '../panel-menu-items';
import {useSelectAsset} from '../use-select-asset';
import {RenderQueueContext} from './context';
import {
	getRenderQueueRowProps,
	renderQueueActionGroupProps,
	renderQueueActionProps,
	renderQueueItemTextStyle,
	renderQueueItemTitleStyle,
	renderQueueItemSubtitleStyle,
} from './item-style';
import {QueueJobError} from './QueueJobError';
import {RenderQueueCancelledMessage} from './RenderQueueCancelledMessage';
import {
	CircularProgress,
	QueuedIcon,
	renderClearIcon,
	RENDER_STATUS_INDICATOR_SIZE,
	StoppedIcon,
	SuccessIcon,
} from './RenderQueueIcons';
import {RenderQueueCancelButton} from './RenderQueueItemCancelButton';
import {RenderQueueRepeatItem} from './RenderQueueRepeat';
import type {VideoMattingJob} from './video-matting-job-types';

const subtitle: React.CSSProperties = {
	...renderQueueItemSubtitleStyle,
	cursor: 'default',
};
const subtitles: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
};
const statusIcon: React.CSSProperties = {
	height: RENDER_STATUS_INDICATOR_SIZE,
	width: RENDER_STATUS_INDICATOR_SIZE,
};
const ellipsisIconStyle: React.SVGProps<SVGSVGElement> = {
	style: {height: 12},
};

const Status: React.FC<{readonly job: VideoMattingJob}> = ({job}) => {
	if (job.status === 'running' || job.status === 'saving') {
		return (
			<div
				style={statusIcon}
				role="progressbar"
				aria-label="Background removal progress"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(job.progress.value * 100)}
				aria-valuetext={job.progress.message}
			>
				<CircularProgress
					color={CURRENT_COLOR}
					progress={Math.max(0.07, job.progress.value)}
				/>
			</div>
		);
	}

	if (job.status === 'done') {
		return <SuccessIcon color={CURRENT_COLOR} />;
	}

	if (job.status === 'failed' || job.status === 'cancelled') {
		return <StoppedIcon color={FAIL_COLOR} />;
	}

	return <QueuedIcon />;
};

export const VideoMattingQueueItem: React.FC<{
	readonly job: VideoMattingJob;
	readonly selected: boolean;
}> = ({job, selected}) => {
	const {removeVideoMattingJob} = useContext(RenderQueueContext);
	const selectAsset = useSelectAsset();
	const {openBeside, openItem} = usePanelActions();
	const done = job.status === 'done';
	const messages =
		job.status === 'idle'
			? ['Queued for background removal']
			: job.status === 'running' || job.status === 'saving'
				? [job.progress.message, job.progress.detail].filter(
						(message): message is string => message !== null,
					)
				: job.status === 'failed'
					? [job.error.message]
					: job.status === 'cancelled'
						? ['Cancelled']
						: [job.outName];
	const tooltip = messages.join('\n');
	const revealAsset = useCallback(
		(assetName: string) => {
			selectAsset(assetName);
			pushUrl(getTabRoute({type: 'asset', asset: assetName}));
		},
		[selectAsset],
	);
	const outputName = job.outName;
	const onClick = useCallback(
		(event: React.MouseEvent) => {
			if (!done) {
				return;
			}

			if (event.altKey) {
				openBeside({type: 'asset', asset: outputName});
				return;
			}

			revealAsset(outputName);
		},
		[done, openBeside, outputName, revealAsset],
	);
	const revealItems = useMemo((): ComboboxValue[] => {
		return [
			{
				disabled: false,
				id: 'reveal-output',
				keyHint: null,
				label: 'Reveal output',
				leftItem: null,
				onClick: () => revealAsset(outputName),
				quickSwitcherLabel: null,
				subMenu: null,
				type: 'item',
				value: 'reveal-output',
			},
			openItem({type: 'asset', asset: outputName}),
		];
	}, [openItem, outputName, revealAsset]);
	const onRemove: React.MouseEventHandler = useCallback(
		(event) => {
			event.stopPropagation();
			removeVideoMattingJob(job.id);
		},
		[job.id, removeVideoMattingJob],
	);

	return (
		<Row
			data-render-queue-item={job.id}
			{...getRenderQueueRowProps(selected)}
			align="center"
			onClick={onClick}
		>
			<Status job={job} />
			<Spacing x={1} />
			<div style={renderQueueItemTextStyle}>
				<div style={renderQueueItemTitleStyle}>{job.displayName}</div>
				<div role="group" style={subtitles} aria-label={tooltip}>
					{job.status === 'cancelled' ? (
						<RenderQueueCancelledMessage />
					) : job.status === 'failed' ? (
						<QueueJobError
							error={job.error}
							modalTitle="Background removal failed"
						/>
					) : (
						messages.map((message) => (
							<span key={message} style={subtitle}>
								{message}
							</span>
						))
					)}
				</div>
			</div>
			<div {...renderQueueActionGroupProps}>
				<Spacing x={0.5} />
				{done ? (
					<ActionTooltip
						label="Reveal output"
						shortcut={null}
						delay={800}
						dismissOnClick
					>
						<InlineDropdown
							{...renderQueueActionProps}
							placement="cursor"
							renderAction={(color) => (
								<EllipsisIcon fill={color} svgProps={ellipsisIconStyle} />
							)}
							aria-label="Reveal output"
							values={revealItems}
							variant={null}
						/>
					</ActionTooltip>
				) : null}
				{job.status === 'done' ||
				job.status === 'failed' ||
				job.status === 'cancelled' ? (
					<RenderQueueRepeatItem job={job} />
				) : null}
				{job.status === 'running' ? (
					<RenderQueueCancelButton job={job} />
				) : job.status === 'saving' ? null : (
					<ActionTooltip
						label="Clear"
						shortcut={null}
						delay={800}
						dismissOnClick
					>
						<InlineAction
							{...renderQueueActionProps}
							renderAction={renderClearIcon}
							onClick={onRemove}
							aria-label="Clear"
							variant={null}
						/>
					</ActionTooltip>
				)}
			</div>
		</Row>
	);
};
