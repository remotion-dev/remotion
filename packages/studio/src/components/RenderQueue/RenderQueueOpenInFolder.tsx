import React, {useCallback} from 'react';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {getRenderOutputSrc} from '../../helpers/get-asset-metadata';
import {getRenderJobOutputPath} from '../../helpers/output-path';
import {ActionTooltip} from '../ActionTooltip';
import {InlineAction} from '../InlineAction';
import {showNotification} from '../Notifications/NotificationCenter';
import {openInFileExplorer} from './actions';
import type {AnyRenderJob} from './context';
import {renderQueueActionProps} from './item-style';
import {renderOpenInFolderIcon} from './RenderQueueIcons';

export const openRenderOutputInFileExplorer = (job: AnyRenderJob) => {
	const outputPath = getRenderJobOutputPath(job);
	return openInFileExplorer({directory: outputPath}).catch(() => {
		if (job.type === 'sequence') {
			showNotification('Could not open folder on the Studio server.', 3000);
			return;
		}

		showNotification(
			'Could not open folder on the Studio server, downloading the file instead.',
			3000,
		);
		const a = document.createElement('a');
		a.href = getRenderOutputSrc(outputPath);
		a.download = job.outName.split(/[/\\]/).at(-1) ?? job.outName;
		a.click();
	});
};

export const RenderQueueOpenInFinderItem: React.FC<{
	readonly job: AnyRenderJob;
	readonly inQueue: boolean;
}> = ({job, inQueue}) => {
	const isBrowserStudio = getBrowserStudioOperations() !== null;
	const onClick: React.MouseEventHandler = useCallback(
		(e) => {
			e.stopPropagation();
			openRenderOutputInFileExplorer(job);
		},
		[job],
	);

	return isBrowserStudio ? null : (
		<ActionTooltip
			label="Open in Folder"
			shortcut={null}
			delay={800}
			dismissOnClick
		>
			<InlineAction
				{...(inQueue ? renderQueueActionProps : {})}
				aria-label="Open in Folder"
				renderAction={renderOpenInFolderIcon}
				onClick={onClick}
				variant={null}
			/>
		</ActionTooltip>
	);
};
