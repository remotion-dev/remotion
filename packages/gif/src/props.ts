import type {EffectsOutputSize, PlaybackRate} from 'remotion';
export type GifLoopBehavior =
	| 'loop'
	| 'pause-after-finish'
	| 'unmount-after-finish';

export type RemotionGifProps = {
	effectsOutputSize?: EffectsOutputSize;
	src: string;
	width?: number;
	height?: number;
	onLoad?: (info: {
		width: number;
		height: number;
		delays: number[];
		frames: ImageData[];
	}) => void;
	onError?: (error: Error) => void;
	fit?: GifFillMode;
	playbackRate?: PlaybackRate;

	style?: React.CSSProperties;
	loopBehavior?: GifLoopBehavior;
	id?: string;
	delayRenderTimeoutInMilliseconds?: number;
	requestInit?: RequestInit;
};

export type GifState = {
	delays: number[];
	frames: ImageData[];
	width: number;
	height: number;
};

export type GifFillMode = 'contain' | 'cover' | 'fill';
