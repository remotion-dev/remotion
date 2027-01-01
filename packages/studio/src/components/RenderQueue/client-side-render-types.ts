import type {CompletedClientRender} from '@remotion/studio-shared';
import type {
	RenderStillOnWebImageFormat,
	WebRendererAudioCodec,
	WebRendererContainer,
	WebRendererPageResponsiveness,
	WebRendererQuality,
	WebRendererVideoCodec,
} from '@remotion/web-renderer';
import type {PreferredEffectBackend} from 'remotion';
import type {LogLevel} from 'remotion';

export type ClientRenderJobProgress = {
	encodedFrames: number;
	totalFrames: number;
	doneIn: number | null;
	renderEstimatedTime: number;
	progress: number;
};

export type GetBlobCallback = () => Promise<Blob>;

export type LocalRenderOutput = {
	getBlob: GetBlobCallback;
	download: () => void;
};

type ClientRenderJobDynamicStatus =
	| {status: 'idle'}
	| {status: 'running'; progress: ClientRenderJobProgress}
	| {status: 'saving'}
	| {
			status: 'done';
			localOutput: LocalRenderOutput | null;
			metadata: CompletedClientRender['metadata'];
	  }
	| {status: 'cancelled'}
	| {
			status: 'failed';
			error: {message: string; stack: string | undefined};
	  };

type ClientRenderJobBase = {
	id: string;
	startedAt: number;
	compositionId: string;
	outName: string;
	deletedOutputLocation: boolean;
	downloadOutput: boolean;
	inputProps: Record<string, unknown>;
	delayRenderTimeout: number;
	mediaCacheSizeInBytes: number | null;
	preferredEffectBackend: PreferredEffectBackend;
	logLevel: LogLevel;
	scale: number;
	allowHtmlInCanvas: boolean;
};

export type ClientStillRenderJob = ClientRenderJobBase & {
	type: 'client-still';
	imageFormat: RenderStillOnWebImageFormat;
	frame: number;
} & ClientRenderJobDynamicStatus;

export type ClientVideoRenderJob = ClientRenderJobBase & {
	type: 'client-video';
	licenseKey: string | null;
	container: WebRendererContainer;
	videoCodec: WebRendererVideoCodec | null;
	audioCodec: WebRendererAudioCodec;
	startFrame: number;
	endFrame: number;
	audioBitrate: WebRendererQuality;
	videoBitrate: WebRendererQuality;
	hardwareAcceleration: string;
	keyframeIntervalInSeconds: number;
	transparent: boolean;
	muted: boolean;
	pageResponsiveness: WebRendererPageResponsiveness;
} & ClientRenderJobDynamicStatus;

export type RestoredClientRenderJob = CompletedClientRender & {
	status: 'done';
	localOutput: null;
};

export type ClientRenderJob =
	| ClientStillRenderJob
	| ClientVideoRenderJob
	| RestoredClientRenderJob;

export const isRestoredClientJob = (
	job: ClientRenderJob,
): job is RestoredClientRenderJob => {
	return !('inputProps' in job);
};
