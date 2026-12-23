import type {Caption} from '@remotion/captions';
import type {RenderAssetInfo} from './assets/download-map';

export type RenderFramesOutput = {
	frameCount: number;
	assetsInfo: RenderAssetInfo;
	/** Captions from Interactive.captionsSchema in output time, or an empty array if none were rendered. */
	captions: Caption[];
};

export type OnStartData = {
	frameCount: number;
	parallelEncoding: boolean;
	resolvedConcurrency: number;
};
