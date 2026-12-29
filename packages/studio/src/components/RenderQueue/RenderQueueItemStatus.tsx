import React, {useCallback, useContext} from 'react';
import {CURRENT_COLOR, FAIL_COLOR} from '../../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {SetSelectedModalContext} from '../../state/modals';
import type {AnyRenderJob} from './context';
import {isClientRenderJob} from './context';
import {
	CircularProgress,
	QueuedIcon,
	StoppedIcon,
	SuccessIcon,
} from './RenderQueueIcons';

const invisibleStyle: React.CSSProperties = {
	appearance: 'none',
	border: 'none',
	padding: 0,
	cursor: 'default',
	display: 'flex',
};

export const RenderQueueItemStatus: React.FC<{
	readonly job: AnyRenderJob;
}> = ({job}) => {
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const isClientJob = isClientRenderJob(job);

	const onClick: React.MouseEventHandler = useCallback(
		(e) => {
			e.stopPropagation();
			setSelectedModal({
				type: 'render-progress',
				jobId: job.id,
			});
		},
		[job.id, setSelectedModal],
	);

	if (job.status === 'failed') {
		return (
			<button
				type="button"
				aria-label="Show render details"
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				style={invisibleStyle}
				onClick={onClick}
			>
				<StoppedIcon color={FAIL_COLOR} />
			</button>
		);
	}

	if (job.status === 'idle') {
		return <QueuedIcon />;
	}

	if (job.status === 'done') {
		return (
			<button
				type="button"
				aria-label="Show render details"
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				style={invisibleStyle}
				onClick={onClick}
			>
				<SuccessIcon color={CURRENT_COLOR} />
			</button>
		);
	}

	if (job.status === 'running') {
		let progressValue: number;
		if (isClientJob) {
			progressValue = job.progress.progress;
		} else {
			progressValue = job.progress.value;
		}

		return (
			<button
				type="button"
				aria-label="Show render details"
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				style={invisibleStyle}
				onClick={onClick}
			>
				<CircularProgress
					color={CURRENT_COLOR}
					progress={Math.max(0.07, progressValue)}
				/>
			</button>
		);
	}

	if (job.status === 'saving') {
		return (
			<button
				type="button"
				aria-label="Show render details"
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				style={invisibleStyle}
				onClick={onClick}
			>
				<CircularProgress color={CURRENT_COLOR} progress={0.95} />
			</button>
		);
	}

	if (job.status === 'cancelled') {
		return <StoppedIcon color={CURRENT_COLOR} />;
	}

	throw new Error('Unknown job status');
};
