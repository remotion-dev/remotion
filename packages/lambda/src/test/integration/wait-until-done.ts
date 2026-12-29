import {getRenderProgress} from '@remotion/lambda-client';

export const waitUntilDone = async (bucketName: string, renderId: string) => {
	while (true) {
		const progress = await getRenderProgress({
			bucketName,
			renderId,
			functionName: 'remotion-dev-lambda',
			region: 'eu-central-1',
			logLevel: 'error',
		});
		if (progress.done) {
			return progress;
		}

		if (progress.fatalErrorEncountered) {
			throw new Error(progress.errors.map((error) => error.message).join('\n'));
		}

		await new Promise((resolve) => {
			setTimeout(resolve, 1000);
		});
	}
};
