import React, {useCallback} from 'react';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import type {ClientRenderJob} from './client-side-render-types';
import {renderQueueActionProps} from './item-style';
import {renderDownloadIcon} from './RenderQueueIcons';

export const RenderQueueDownloadItem: React.FC<{
	readonly job: ClientRenderJob;
}> = ({job}) => {
	const onClick: React.MouseEventHandler = useCallback(
		(e) => {
			e.stopPropagation();
			if (job.status === 'done') {
				job.localOutput?.download();
			}
		},
		[job],
	);

	return (
		<ActionTooltip label="Download" shortcut={null} delay={800} dismissOnClick>
			<InlineAction
				{...renderQueueActionProps}
				aria-label="Download"
				variant={null}
				renderAction={renderDownloadIcon}
				onClick={onClick}
			/>
		</ActionTooltip>
	);
};
