import type {CanvasContent} from 'remotion';
import {getRenderJobOutputPath} from '../../helpers/output-path';
import type {AnyRenderJob} from './context';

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

		if ('localOutput' in job && job.localOutput !== null) {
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

	if (
		!match ||
		('deletedOutputLocation' in match && match.deletedOutputLocation)
	) {
		return null;
	}

	return match;
};
