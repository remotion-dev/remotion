import type {LogLevel} from '@remotion/renderer';
import {callFunctionSyncImplementation} from './call-lambda-sync';
import type {RenderProgress} from './constants';
import {getRenderProgressPayload} from './make-lambda-payload';
import {getProgress} from './progress';
import type {AwsRegion} from './regions';
import {ServerlessRoutines, type CustomCredentials} from './shared-constants';
import type {RequestHandler} from './types';

export type GetRenderProgressInput = {
	functionName: string;
	bucketName: string;
	renderId: string;
	region: AwsRegion;
	logLevel?: LogLevel;
	s3OutputProvider?: CustomCredentials;
	forcePathStyle?: boolean;
	skipLambdaInvocation?: boolean;
	requestHandler?: RequestHandler;
};

/*
 * @description Gets the current status of a render triggered via renderMediaOnLambda() or renderFramesOnLambda().
 * @see [Documentation](https://remotion.dev/docs/lambda/getrenderprogress)
 */
export const getRenderProgress = async (
	input: GetRenderProgressInput,
): Promise<RenderProgress> => {
	if (input.skipLambdaInvocation) {
		return getProgress({
			bucketName: input.bucketName,
			renderId: input.renderId,
			region: input.region,
			forcePathStyle: input.forcePathStyle ?? false,
			customCredentials: input.s3OutputProvider ?? null,
			expectedBucketOwner: null,
			functionName: input.functionName,
			requestHandler: input.requestHandler,
		});
	}

	const payload = getRenderProgressPayload(input);
	const parts: Uint8Array[] = [];
	while (true) {
		const {captionTrack, ...result} =
			await callFunctionSyncImplementation<ServerlessRoutines.status>({
				functionName: input.functionName,
				type: ServerlessRoutines.status,
				payload,
				region: input.region,
				timeoutInTest: 120000,
				requestHandler: input.requestHandler,
			});
		if (!captionTrack || !('base64' in captionTrack)) {
			return {
				...result,
				captionTrack: captionTrack ?? null,
				separateAudio: result.separateAudio ?? null,
			};
		}

		parts.push(new Uint8Array(Buffer.from(captionTrack.base64, 'base64')));
		if (captionTrack.nextOffset === null) {
			return {
				...result,
				captionTrack: JSON.parse(Buffer.concat(parts).toString('utf8')),
			};
		}

		payload.captionTrackOffset = captionTrack.nextOffset;
	}
};
