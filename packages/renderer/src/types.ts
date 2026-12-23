import type {Caption} from '@remotion/captions';
import type {RenderAssetInfo} from './assets/download-map';

export type RenderFramesOutput = {
	frameCount: number;
	assetsInfo: RenderAssetInfo;
	captions: Caption[] | null;
};

export type OnStartData = {
	frameCount: number;
	parallelEncoding: boolean;
	resolvedConcurrency: number;
};
