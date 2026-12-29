import type {CanvasContent} from 'remotion';
import {getRenderJobOutputPath} from '../../helpers/output-path';
import {type AnyRenderJob, isClientRenderJob} from './context';

export const getOutputForRenderJob = (
	job: AnyRenderJob,
): CanvasContent | null => {
	if (
		job.status !== 'done' ||
		job.type === 'sequence' ||
		job.deletedOutputLocation
	) {
		return null;
	}

	if (isClientRenderJob(job) && job.localOutput !== null) {
		return {
			type: 'output-blob',
			displayName: job.outName,
			getBlob: job.localOutput.getBlob,
			width: job.metadata.width,
			height: job.metadata.height,
			sizeInBytes: job.metadata.sizeInBytes,
		};
	}

	return {type: 'output', path: getRenderJobOutputPath(job)};
};

export const getRenderJobForOutput = ({
	jobs,
	canvasContent,
}: {
	jobs: readonly AnyRenderJob[];
	canvasContent: Extract<CanvasContent, {type: 'output' | 'output-blob'}>;
}): AnyRenderJob | null => {
	const match = jobs.findLast((job) => {
		if (job.status !== 'done' || job.type === 'sequence') {
			return false;
		}

		if (isClientRenderJob(job) && job.localOutput !== null) {
			return (
				canvasContent.type === 'output-blob' &&
				canvasContent.getBlob === job.localOutput.getBlob &&
				canvasContent.displayName === job.outName
			);
		}

		return (
			canvasContent.type === 'output' &&
			canvasContent.path === getRenderJobOutputPath(job)
		);
	});

	if (!match || match.deletedOutputLocation) {
		return null;
	}

	return match;
};
