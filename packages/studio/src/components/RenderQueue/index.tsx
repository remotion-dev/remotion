import React, {useContext, useEffect, useMemo} from 'react';
import {Internals} from 'remotion';
import {BACKGROUND, LIGHT_TEXT} from '../../helpers/colors';
import {EXPLORER_CONTENT_PADDING_LEFT} from '../layout';
import {VERTICAL_SCROLLBAR_CLASSNAME} from '../Menu/is-menu-item';
import {isCaptionJob} from './caption-job-types';
import {CaptionQueueItem} from './CaptionQueueItem';
import {RenderQueueContext} from './context';
import {getRenderJobForOutput} from './get-render-job-for-output';
import {RenderQueueItem} from './RenderQueueItem';
import {isVideoMattingJob} from './video-matting-job-types';
import {VideoMattingQueueItem} from './VideoMattingQueueItem';

const sidebarExplanation: React.CSSProperties = {
	fontSize: 13,
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	lineHeight: 1.5,
	userSelect: 'none',
	padding: '8px 12px',
	paddingLeft: EXPLORER_CONTENT_PADDING_LEFT,
	textAlign: 'left',
};

const renderQueue: React.CSSProperties = {
	background: BACKGROUND,
	flex: 1,
	overflowY: 'auto',
	paddingTop: 4,
	paddingBottom: 4,
};

export const RenderQueue: React.FC = () => {
	const {jobs, captionJobs, videoMattingJobs} = useContext(RenderQueueContext);
	const {canvasContent} = useContext(Internals.CompositionManager);
	const allJobs = useMemo(
		() =>
			[...jobs, ...captionJobs, ...videoMattingJobs].sort(
				(a, b) => a.startedAt - b.startedAt,
			),
		[jobs, captionJobs, videoMattingJobs],
	);
	const previousJobCount = React.useRef(allJobs.length);
	const jobCount = allJobs.length;

	const divRef = React.useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!divRef.current) {
			return;
		}

		// Scroll down to bottom of render queue if new jobs have been added
		if (jobCount > previousJobCount.current) {
			divRef.current.scrollTo({
				top: divRef.current.scrollHeight,
				behavior: 'smooth',
			});
		}

		previousJobCount.current = jobCount;
	}, [jobCount]);

	const selectedJob = useMemo(() => {
		if (!canvasContent) {
			return null;
		}

		if (
			canvasContent.type === 'output' ||
			canvasContent.type === 'output-blob'
		) {
			return getRenderJobForOutput({jobs, canvasContent});
		}

		if (canvasContent.type === 'asset') {
			for (const job of allJobs) {
				if (
					isCaptionJob(job) &&
					job.target === null &&
					job.status === 'done' &&
					canvasContent.asset === job.outName
				) {
					return job;
				}

				if (
					isVideoMattingJob(job) &&
					job.status === 'done' &&
					canvasContent.asset === job.outName
				) {
					return job;
				}
			}
		}

		return null;
	}, [allJobs, canvasContent, jobs]);

	if (jobCount === 0) {
		return (
			<div style={sidebarExplanation}>
				Renders, transcriptions and background removal jobs will show up here.
			</div>
		);
	}

	return (
		<div
			ref={divRef}
			style={renderQueue}
			className={['css-reset', VERTICAL_SCROLLBAR_CLASSNAME].join(' ')}
		>
			{allJobs.map((job) => {
				return isCaptionJob(job) ? (
					<CaptionQueueItem
						key={job.id}
						job={job}
						selected={selectedJob === job}
					/>
				) : isVideoMattingJob(job) ? (
					<VideoMattingQueueItem
						key={job.id}
						job={job}
						selected={selectedJob === job}
					/>
				) : (
					<RenderQueueItem
						key={job.id}
						selected={selectedJob === job}
						job={job}
					/>
				);
			})}
		</div>
	);
};
