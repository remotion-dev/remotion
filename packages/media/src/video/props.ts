import type React from 'react';
import type {PlaybackRate} from 'remotion';
import type {
	EffectDefinitionAndStack,
	EffectsProp,
	EffectsOutputSize,
	InteractiveBaseProps,
	InteractiveCropProps,
	InteractivePremountProps,
	LogLevel,
	LoopVolumeCurveBehavior,
	VolumeProp,
} from 'remotion';
import type {MediaOnError} from '../on-error';
import type {MediaRequestInit} from '../request-init';
import type {ToneFrequency} from '../validate-tone-frequency';

export type MediaErrorEvent = {
	error: Error;
};

export type VideoFrameMetadata = {
	localFrame: number;
	mediaTime: number;
};

export type OnVideoFrame = (
	frame: CanvasImageSource,
	metadata: VideoFrameMetadata,
) => void;

export type VideoObjectFit =
	| 'fill'
	| 'contain'
	| 'cover'
	| 'none'
	| 'scale-down';

export type MaxCanvasSinkFrameSize =
	| {width: number; height?: number}
	| {width?: number; height: number};

export type FallbackOffthreadVideoProps = {
	acceptableTimeShiftInSeconds?: number;
	transparent?: boolean;
	toneMapped?: boolean;
	onError?: (err: Error) => void;
	crossOrigin?: '' | 'anonymous' | 'use-credentials' | undefined;
	useWebAudioApi?: boolean;
	pauseWhenBuffering?: boolean;
	onAutoPlayError?: null | (() => void);
	preservePitch?: boolean;
};

type MandatoryVideoProps = {
	src: string;
};

type OuterVideoProps = {
	trimBefore: number | undefined;
	/**
	 * @deprecated Use `durationInFrames` instead. See https://github.com/remotion-dev/remotion/pull/11685
	 */
	trimAfter: number | undefined;
};

type OptionalVideoProps = {
	className: string | undefined;
	volume: VolumeProp;
	loopVolumeCurveBehavior: LoopVolumeCurveBehavior;
	onVideoFrame: OnVideoFrame | undefined;
	playbackRate: PlaybackRate;
	/** Keep the original pitch when changing playback speed. Default: false. */
	preservePitch: boolean;
	muted: boolean;
	delayRenderRetries: number | null;
	delayRenderTimeoutInMilliseconds: number | null;
	style: React.CSSProperties;
	logLevel: LogLevel;
	loop: boolean;
	audioStreamIndex: number;
	disallowFallbackToOffthreadVideo: boolean;
	fallbackOffthreadVideoProps: FallbackOffthreadVideoProps;
	/**
	 * @deprecated Use `durationInFrames` instead. See https://github.com/remotion-dev/remotion/pull/11685
	 */
	trimAfter: number | undefined;
	trimBefore: number | undefined;
	toneFrequency: ToneFrequency;
	showInTimeline: boolean;
	debugOverlay: boolean;
	headless: boolean;
	onError: MediaOnError | undefined;
	/**
	 * @deprecated Use `requestInit={{credentials: ...}}` instead. If both are
	 * passed, `requestInit.credentials` wins over this prop.
	 */
	credentials: RequestCredentials | undefined;
	requestInit: MediaRequestInit | undefined;
	objectFit: VideoObjectFit;
	maxCanvasSinkFrameSize: MaxCanvasSinkFrameSize | null;
	/**
	 * Pause the Player while this video cannot show the current frame. Default: true.
	 * When false, playback continues. A decoder that falls behind keeps decoding forward
	 * without drawing and resumes drawing once it has caught up with playback.
	 * Can change while mounted. Has no effect during rendering.
	 */
	pauseWhenBuffering: boolean;
	_experimentalInitiallyDrawCachedFrame: boolean;
	effects: EffectsProp;
	effectsOutputSize: EffectsOutputSize | null;
};

export type NativeVideoProps = Omit<
	React.HTMLAttributes<HTMLElement>,
	| keyof MandatoryVideoProps
	| keyof OuterVideoProps
	| keyof OptionalVideoProps
	| 'onError'
> &
	Record<`data-${string}`, string | undefined>;

export type InnerVideoProps = MandatoryVideoProps &
	OuterVideoProps &
	Omit<
		OptionalVideoProps,
		'effects' | 'preservePitch' | 'audioStreamIndex' | 'pauseWhenBuffering'
	> &
	NativeVideoProps & {
		preservePitch: boolean | null;
		audioStreamIndex: number | null;
		pauseWhenBuffering: boolean | null;
		effects: EffectDefinitionAndStack<unknown>[];
		_remotionInternalStack: string | undefined;
	};

export type VideoProps = MandatoryVideoProps &
	Partial<OuterVideoProps> &
	Partial<OptionalVideoProps> &
	NativeVideoProps &
	InteractiveBaseProps &
	InteractiveCropProps &
	InteractivePremountProps;
