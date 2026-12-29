import React, {useCallback, useContext} from 'react';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import type {CaptionJob} from './caption-job-types';
import type {AnyRenderJob} from './context';
import {RenderQueueActionsContext, RenderQueueContext} from './context';
import {renderQueueActionProps} from './item-style';
import {renderCancelIcon} from './RenderQueueIcons';
import {useIsRenderJobCancelling} from './use-is-render-job-cancelling';
import type {VideoMattingJob} from './video-matting-job-types';

export const RenderQueueCancelButton: React.FC<{
	readonly job: AnyRenderJob | CaptionJob | VideoMattingJob;
}> = ({job}) => {
	const {cancelClientJob} = useContext(RenderQueueContext);
	const {cancelJob, canCancelJob} = useContext(RenderQueueActionsContext);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const cancelling = useIsRenderJobCancelling(job.id);
	const isRender = job.type !== 'caption' && job.type !== 'video-matting';
	const isServerRender =
		isRender && job.type !== 'client-still' && job.type !== 'client-video';
	const disabled =
		isRender &&
		(cancelling ||
			!canCancelJob(job.id) ||
			(isServerRender && previewServerState.type !== 'connected'));

	const onClick: React.MouseEventHandler = useCallback(
		(e) => {
			e.stopPropagation();

			if (job.type === 'caption' || job.type === 'video-matting') {
				cancelClientJob(job.id);
				return;
			}

			cancelJob(job.id);
		},
		[job, cancelClientJob, cancelJob],
	);

	return (
		<ActionTooltip
			label={cancelling ? 'Cancelling…' : 'Cancel'}
			shortcut={null}
			delay={800}
			dismissOnClick
		>
			<InlineAction
				{...renderQueueActionProps}
				disabled={disabled}
				aria-label={
					cancelling
						? 'Cancelling render'
						: job.type === 'caption'
							? 'Cancel transcription'
							: job.type === 'video-matting'
								? 'outName' in job
									? 'Cancel background removal'
									: 'Cancel video matting'
								: 'Cancel render'
				}
				renderAction={renderCancelIcon}
				onClick={onClick}
				variant={null}
			/>
		</ActionTooltip>
	);
};
