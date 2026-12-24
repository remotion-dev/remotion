import type {CaptionTrack} from 'remotion/no-react';
import type {RenderAssetInfo} from './assets/download-map';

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
