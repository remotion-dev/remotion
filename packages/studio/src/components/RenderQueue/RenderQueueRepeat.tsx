import React, {useCallback, useContext} from 'react';
import {SetSelectedModalContext} from '../../state/modals';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import type {CaptionJob} from './caption-job-types';
import type {AnyRenderJob} from './context';
import {renderQueueActionProps} from './item-style';
import {useRenderJobRetry} from './render-retry';
import {renderRetryIcon} from './RenderQueueIcons';
import type {VideoMattingJob} from './video-matting-job-types';

export const RenderQueueRepeatItem: React.FC<{
	readonly job: AnyRenderJob | CaptionJob | VideoMattingJob;
}> = ({job}) => {
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {getRetryState, openRenderJobSettings} = useRenderJobRetry();
	const retryState =
		job.type === 'caption' || job.type === 'video-matting'
			? {canRetry: true, reason: null}
			: getRetryState(job.id);

	const onClick: React.MouseEventHandler = useCallback(
		(e) => {
			e.stopPropagation();

			if (job.type === 'caption') {
				setSelectedModal({
					type: 'transcribe',
					captionStyle: job.captionStyle,
					src: job.src,
					displayName: job.displayName,
					audioStreamIndex: job.audioStreamIndex,
					requestInit: job.requestInit,
					target: job.target,
				});
			} else if (job.type === 'video-matting') {
				setSelectedModal({
					type: 'video-matting',
					src: job.src,
					displayName: job.displayName,
					target: job.target,
				});
			} else {
				openRenderJobSettings(job.id);
			}
		},
		[job, openRenderJobSettings, setSelectedModal],
	);

	return (
		<ActionTooltip
			label={retryState.reason ?? 'Retry'}
			shortcut={null}
			delay={800}
			dismissOnClick
		>
			<InlineAction
				{...renderQueueActionProps}
				aria-label="Retry"
				disabled={!retryState.canRetry}
				onClick={onClick}
				renderAction={renderRetryIcon}
				variant={null}
			/>
		</ActionTooltip>
	);
};
