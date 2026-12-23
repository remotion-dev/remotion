import type {RenderAssetInfo} from './assets/download-map';
import type {CaptionTrack} from './merge-captions';

export type RenderFramesOutput = {
	frameCount: number;
	assetsInfo: RenderAssetInfo;
	/** Captions in output time. Use concatCaptionTracks() to join separately rendered ranges. */
	captionTrack: CaptionTrack;
};

export type OnStartData = {
	frameCount: number;
	parallelEncoding: boolean;
	resolvedConcurrency: number;
};
