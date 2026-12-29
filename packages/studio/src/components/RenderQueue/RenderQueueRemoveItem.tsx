import React, {useCallback, useContext} from 'react';
import {unregisterClientRender} from '../../api/save-render-output';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import {showNotification} from '../Notifications/NotificationCenter';
import {removeRenderJob} from './actions';
import type {AnyRenderJob} from './context';
import {isClientRenderJob, RenderQueueContext} from './context';
import {renderQueueActionProps} from './item-style';
import {renderClearIcon} from './RenderQueueIcons';

export const RenderQueueRemoveItem: React.FC<{
	readonly job: AnyRenderJob;
}> = ({job}) => {
	const isClientJob = isClientRenderJob(job);
	const {removeClientJob} = useContext(RenderQueueContext);

	const onClick: React.MouseEventHandler = useCallback(
		(e) => {
			e.stopPropagation();

			if (isClientJob) {
				removeClientJob(job.id);
				unregisterClientRender(job.id).catch(() => {});
				return;
			}

			removeRenderJob(job).catch((err) => {
				showNotification(`Could not remove item: ${err.message}`, 2000);
			});
		},
		[job, isClientJob, removeClientJob],
	);

	return (
		<ActionTooltip label="Clear" shortcut={null} delay={800} dismissOnClick>
			<InlineAction
				{...renderQueueActionProps}
				aria-label="Clear"
				renderAction={renderClearIcon}
				onClick={onClick}
				variant={null}
			/>
		</ActionTooltip>
	);
};
