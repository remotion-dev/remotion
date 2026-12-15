import type {PlaybackRate} from 'remotion';
import type {
	InteractiveBaseProps,
	InteractivePremountProps,
	LogLevel,
	LoopVolumeCurveBehavior,
	VolumeProp,
} from 'remotion';
import type {MediaOnError} from '../on-error';
import type {MediaRequestInit} from '../request-init';
import type {ToneFrequency} from '../validate-tone-frequency';

export type FallbackHtml5AudioProps = {
	crossOrigin?: '' | 'anonymous' | 'use-credentials' | undefined;
	onError?: (err: Error) => void;
	useWebAudioApi?: boolean;
	acceptableTimeShiftInSeconds?: number;
	pauseWhenBuffering?: boolean;
	preservePitch?: boolean;
};

export type AudioProps = {
	src: string;
	trimBefore?: number;
	/**
	 * @deprecated Use `durationInFrames` instead. See https://github.com/remotion-dev/remotion/pull/11685
	 */
	trimAfter?: number;
	volume?: VolumeProp;
	loopVolumeCurveBehavior?: LoopVolumeCurveBehavior;
	loopBehavior?: LoopVolumeCurveBehavior;
	playbackRate?: PlaybackRate;
	/** Keep the original pitch when changing playback speed. Default: false. */
	preservePitch?: boolean;
	muted?: boolean;
	style?: React.CSSProperties;
	logLevel?: LogLevel;
	loop?: boolean;
	audioStreamIndex?: number;
	_remotionInternalNativeLoopPassed?: boolean;
	fallbackHtml5AudioProps?: FallbackHtml5AudioProps;
	disallowFallbackToHtml5Audio?: boolean;
	toneFrequency?: ToneFrequency;
	delayRenderRetries?: number;
	delayRenderTimeoutInMilliseconds?: number;
	onError?: MediaOnError;
	/**
	 * @deprecated Use `requestInit={{credentials: ...}}` instead. If both are
	 * passed, `requestInit.credentials` wins over this prop.
	 */
	credentials?: RequestCredentials;
	requestInit?: MediaRequestInit;
} & InteractiveBaseProps &
	Pick<InteractivePremountProps, 'premountFor' | 'postmountFor'>;
