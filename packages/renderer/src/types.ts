import type {CaptionTrack} from 'remotion/no-react';
import type {RenderAssetInfo} from './assets/download-map';

export type RenderFramesOutput = {
	frameCount: number;
	assetsInfo: RenderAssetInfo;
	/** Captions in output time. Join ranges with `concatCaptionTracks()` from `@remotion/captions`. */
	captionTrack: CaptionTrack;
	cleanup: () => void;
};

export type OnStartData = {
	frameCount: number;
	parallelEncoding: boolean;
	resolvedConcurrency: number;
};
