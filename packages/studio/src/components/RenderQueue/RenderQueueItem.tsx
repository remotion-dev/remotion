import type {RenderJob} from '@remotion/studio-shared';
import React, {useCallback, useContext, useEffect, useMemo} from 'react';
import type {CanvasContent} from 'remotion';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {
	getOutputRoute,
	getRenderJobOutputPath,
} from '../../helpers/output-path';
import {getRoute, pushUrl, settingsRoute} from '../../helpers/url-state';
import {ContextMenu} from '../ContextMenu';
import {Row, Spacing} from '../layout';
import {usePanelActions} from '../panel-menu-items';
import type {ClientRenderJob} from './client-side-render-types';
import {isRestoredClientJob} from './client-side-render-types';
import type {AnyRenderJob} from './context';
import {isClientRenderJob} from './context';
import {
	getRenderQueueRowProps,
	renderQueueActionGroupProps,
	RENDER_QUEUE_ITEM_SELECTED_CLASSNAME,
	renderQueueItemTextStyle,
	renderQueueItemTitleStyle,
	renderQueueItemSubtitleStyle,
} from './item-style';
import {RenderQueueCancelledMessage} from './RenderQueueCancelledMessage';
import {
	RenderQueueCopyToClipboard,
	supportsCopyingToClipboard,
} from './RenderQueueCopyToClipboard';
import {RenderQueueDownloadItem} from './RenderQueueDownloadItem';
import {RenderQueueError} from './RenderQueueError';
import {RenderQueueCancelButton} from './RenderQueueItemCancelButton';
import {RenderQueueItemStatus} from './RenderQueueItemStatus';
import {RenderQueueOpenInFinderItem} from './RenderQueueOpenInFolder';
import {RenderQueueOutputName} from './RenderQueueOutputName';
import {RenderQueueProgressMessage} from './RenderQueueProgressMessage';
import {RenderQueueRemoveItem} from './RenderQueueRemoveItem';
import {RenderQueueRepeatItem} from './RenderQueueRepeat';
import {RenderQueueSavingMessage} from './RenderQueueSavingMessage';
import {useIsRenderJobCancelling} from './use-is-render-job-cancelling';
import {useRenderOutputFileDrag} from './use-render-output-file-drag';

export const RenderQueueItem: React.FC<{
	readonly job: AnyRenderJob;
	readonly selected: boolean;
}> = ({job, selected}) => {
	const cancelling = useIsRenderJobCancelling(job.id);

	const {setCanvasContent} = useContext(Internals.CompositionSetters);

	const isClientJob = isClientRenderJob(job);
	const outputPath = getRenderJobOutputPath(job);
	const isBrowserStudio = getBrowserStudioOperations() !== null;
	const {canDrag, isDragging, onDragEnd, onDragStart} =
		useRenderOutputFileDrag(job);

	const scrollCurrentIntoView = useCallback(() => {
		document
			.querySelector(`.${RENDER_QUEUE_ITEM_SELECTED_CLASSNAME}`)
			?.scrollIntoView({behavior: 'smooth'});
	}, []);

	const clientBlobInfo = useMemo(() => {
		if (!isClientJob || job.status !== 'done' || !job.localOutput) {
			return null;
		}

		return {
			getBlob: job.localOutput.getBlob,
			width: job.metadata.width,
			height: job.metadata.height,
			sizeInBytes: job.metadata.sizeInBytes,
		};
	}, [isClientJob, job]);

	const {openItem, openBeside} = usePanelActions();
	const output: CanvasContent | null = useMemo(() => {
		if (job.status !== 'done' || (!isClientJob && job.type === 'sequence')) {
			return null;
		}

		return clientBlobInfo
			? {type: 'output-blob', displayName: job.outName, ...clientBlobInfo}
			: {type: 'output', path: outputPath};
	}, [clientBlobInfo, isClientJob, job, outputPath]);
	const getItems = useCallback(
		() => (output ? [openItem(output)] : []),
		[openItem, output],
	);

	const onClick: React.MouseEventHandler = useCallback(
		(event) => {
			if (!output) {
				return;
			}

			if (event.altKey) {
				openBeside(output);
				return;
			}

			if (output.type === 'output-blob') {
				if (getRoute() === settingsRoute) {
					pushUrl('/');
				}

				setCanvasContent((current) =>
					current?.type === 'output-blob' &&
					current.getBlob === output.getBlob &&
					current.displayName === output.displayName
						? current
						: output,
				);
				return;
			}

			setCanvasContent((current) => {
				if (
					current?.type === 'output' &&
					current.path === outputPath &&
					!selected
				) {
					scrollCurrentIntoView();
					return current;
				}

				return output;
			});
			pushUrl(getOutputRoute(outputPath));
		},
		[
			outputPath,
			scrollCurrentIntoView,
			selected,
			setCanvasContent,
			openBeside,
			output,
		],
	);

	useEffect(() => {
		if (selected) {
			scrollCurrentIntoView();
		}
	}, [scrollCurrentIntoView, selected]);

	const canCopyToClipboard =
		job.status === 'done' &&
		!isClientJob &&
		supportsCopyingToClipboard(job as RenderJob);

	const canRepeat =
		(job.status === 'done' ||
			job.status === 'failed' ||
			job.status === 'cancelled') &&
		!(isClientRenderJob(job) && isRestoredClientJob(job));

	return (
		<ContextMenu getItems={getItems}>
			<Row
				data-render-queue-item={job.id}
				{...getRenderQueueRowProps(selected)}
				align="center"
				onClick={onClick}
				draggable={canDrag}
				onDragStart={onDragStart}
				onDragEnd={onDragEnd}
			>
				<RenderQueueItemStatus job={job} />
				<Spacing x={1} />
				<div style={renderQueueItemTextStyle}>
					<div style={renderQueueItemTitleStyle}>{job.compositionId}</div>
					{cancelling ? (
						<span role="status" style={renderQueueItemSubtitleStyle}>
							Cancelling…
						</span>
					) : job.status === 'done' ? (
						<RenderQueueOutputName job={job} />
					) : job.status === 'failed' ? (
						<RenderQueueError job={job} />
					) : job.status === 'running' ? (
						<RenderQueueProgressMessage job={job} />
					) : job.status === 'saving' ? (
						<RenderQueueSavingMessage />
					) : job.status === 'cancelled' ? (
						<RenderQueueCancelledMessage />
					) : null}
				</div>
				{!isDragging ? (
					<div {...renderQueueActionGroupProps}>
						<Spacing x={0.5} />
						{canCopyToClipboard ? (
							<RenderQueueCopyToClipboard job={job as RenderJob} />
						) : null}
						{canRepeat ? <RenderQueueRepeatItem job={job} /> : null}
						{job.status === 'running' || job.status === 'idle' ? (
							<RenderQueueCancelButton job={job} />
						) : job.status === 'saving' || isBrowserStudio ? null : (
							<RenderQueueRemoveItem job={job} />
						)}
						{job.status === 'done' ? (
							clientBlobInfo ? (
								<RenderQueueDownloadItem job={job as ClientRenderJob} />
							) : isBrowserStudio ? null : (
								<RenderQueueOpenInFinderItem job={job} inQueue />
							)
						) : null}
					</div>
				) : null}
			</Row>
		</ContextMenu>
	);
};
