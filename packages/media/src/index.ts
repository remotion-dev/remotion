import {Audio} from './audio/audio';
import {Video} from './video/video';
/**
 * @deprecated Now just `Audio`
 */
export const experimental_Audio = Audio;

/**
 * @deprecated Now just `Video`
 */
export const experimental_Video = Video;

export {AudioForPreview} from './audio/audio-for-preview';
export {AudioProps, FallbackHtml5AudioProps} from './audio/props';
export {MediaErrorAction} from './on-error';
export type {PlaybackRateSchedule} from './playback-rate-schedule';
export type {MediaRequestInit} from './request-init';
export {
	FallbackOffthreadVideoProps,
	MaxCanvasSinkFrameSize,
	VideoObjectFit,
	VideoProps,
} from './video/props';
export {getTargetSampleRate} from './convert-audiodata/resample-audiodata';
export {Audio, Video};
