import type {CaptionTrack} from 'remotion/no-react';
import type {ImageSequenceOutput} from './image-sequence';
import type {ExpensiveChunk} from './most-expensive-chunks';
import type {RenderMetadata} from './render-metadata';
import type {SeparateAudioOutput} from './shared-constants';
import type {ChunkRetry, CostsInfo, ReceivedArtifact} from './types';
import type {EnhancedErrorInfo} from './write-error-to-storage';

export type CleanupInfo = {
	doneIn: number | null;
	minFilesToDelete: number;
	filesDeleted: number;
};

type EncodingProgress = {
	framesEncoded: number;
	combinedFrames: number;
	timeToCombine: number | null;
};

export type GenericRenderProgress = {
	chunks: number;
	done: boolean;
	encodingStatus: EncodingProgress | null;
	costs: CostsInfo;
	renderId: string;
	renderMetadata: RenderMetadata | null;
	bucket: string;
	outputFile: string | null;
	/** Captions in output time, available once a media render is complete. */
	captionTrack: CaptionTrack | null;
	/** True if Lambda omitted the track to fit its response limit. Use skipLambdaInvocation to read it from S3. */
	captionTrackTooLarge: boolean;
	separateAudio: SeparateAudioOutput | null;
	outputSequence: ImageSequenceOutput | null;
	framesUploaded: number | null;
	outKey: string | null;
	outBucket: string | null;
	timeToFinish: number | null;
	errors: EnhancedErrorInfo[];
	fatalErrorEncountered: boolean;
	currentTime: number;
	renderSize: number;
	lambdasInvoked: number;
	cleanup: CleanupInfo | null;
	timeToFinishChunks: number | null;
	timeToRenderFrames: number | null;
	timeToEncode: number | null;
	overallProgress: number;
	retriesInfo: ChunkRetry[];
	mostExpensiveFrameRanges: ExpensiveChunk[] | null;
	framesRendered: number;
	outputSizeInBytes: number | null;
	type: 'success';
	estimatedBillingDurationInMilliseconds: number | null;
	combinedFrames: number;
	timeToCombine: number | null;
	timeoutTimestamp: number;
	functionLaunched: number;
	serveUrlOpened: number | null;
	compositionValidated: number | null;
	artifacts: ReceivedArtifact[];
};
