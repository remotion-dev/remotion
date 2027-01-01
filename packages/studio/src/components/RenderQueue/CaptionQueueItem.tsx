import React, {useCallback, useContext, useEffect, useMemo} from 'react';
import {CURRENT_COLOR, FAIL_COLOR} from '../../helpers/colors';
import {getTabRoute, pushUrl} from '../../helpers/url-state';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import {Row, Spacing} from '../layout';
import {usePanelActions} from '../panel-menu-items';
import {useSelectAsset} from '../use-select-asset';
import type {CaptionJob} from './caption-job-types';
import {RenderQueueContext} from './context';
import {
	getRenderQueueRowProps,
	renderQueueActionGroupProps,
	renderQueueActionProps,
	RENDER_QUEUE_ITEM_SELECTED_CLASSNAME,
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

const subtitle: React.CSSProperties = {
	...renderQueueItemSubtitleStyle,
	cursor: 'default',
};

const statusIcon: React.CSSProperties = {
	height: RENDER_STATUS_INDICATOR_SIZE,
	width: RENDER_STATUS_INDICATOR_SIZE,
};

const CaptionJobStatus: React.FC<{readonly job: CaptionJob}> = ({job}) => {
	if (job.status === 'running' || job.status === 'saving') {
		return (
			<div
				style={statusIcon}
				role="progressbar"
				aria-label="Caption job progress"
				aria-valuetext={job.progress.message}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(job.progress.value * 100)}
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

export const CaptionQueueItem: React.FC<{
	readonly job: CaptionJob;
	readonly selected: boolean;
}> = ({job, selected}) => {
	const {removeCaptionJob} = useContext(RenderQueueContext);
	const selectAsset = useSelectAsset();
	const {openBeside} = usePanelActions();

	const scrollCurrentIntoView = useCallback(() => {
		document
			.querySelector(`.${RENDER_QUEUE_ITEM_SELECTED_CLASSNAME}`)
			?.scrollIntoView({behavior: 'smooth'});
	}, []);

	const onClick = useCallback(
		(event: React.MouseEvent) => {
			if (job.status !== 'done') {
				return;
			}

			if (job.target !== null) {
				return;
			}

			if (event.altKey) {
				openBeside({type: 'asset', asset: job.outName});
				return;
			}

			selectAsset(job.outName);
			pushUrl(getTabRoute({type: 'asset', asset: job.outName}));
		},
		[job, openBeside, selectAsset],
	);

	useEffect(() => {
		if (selected) {
			scrollCurrentIntoView();
		}
	}, [scrollCurrentIntoView, selected]);

	const onRemove: React.MouseEventHandler = useCallback(
		(event) => {
			event.stopPropagation();
			removeCaptionJob(job.id);
		},
		[job.id, removeCaptionJob],
	);

	const message = useMemo(() => {
		if (job.status === 'idle') {
			return 'Queued for transcription';
		}

		if (job.status === 'running' || job.status === 'saving') {
			return job.progress.message;
		}

		if (job.status === 'cancelled') {
			return 'Cancelled';
		}

		if (job.status === 'failed') {
			return job.error.message;
		}

		return job.target === null ? job.outName : 'Captions added to composition';
	}, [job]);

	return (
		<Row
			data-render-queue-item={job.id}
			{...getRenderQueueRowProps(selected)}
			align="center"
			onClick={onClick}
		>
			<CaptionJobStatus job={job} />
			<Spacing x={1} />
			<div style={renderQueueItemTextStyle}>
				<div style={renderQueueItemTitleStyle}>{job.displayName}</div>
				{job.status === 'cancelled' ? (
					<RenderQueueCancelledMessage />
				) : job.status === 'failed' ? (
					<QueueJobError error={job.error} modalTitle="Transcription failed" />
				) : (
					<span role="group" style={subtitle} aria-label={message}>
						{message}
					</span>
				)}
			</div>
			<div {...renderQueueActionGroupProps}>
				<Spacing x={0.5} />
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
