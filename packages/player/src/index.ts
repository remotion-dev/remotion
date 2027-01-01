import './_check-rsc.js';
import {BufferingIndicator} from './BufferingIndicator.js';
import {calculateCanvasTransformation} from './calculate-scale.js';
import {
	CanvasContentContext,
	CanvasOverlayContext,
} from './canvas-overlay-context.js';
import {PlayerEventEmitterContext} from './emitter-context.js';
import {PlayerEmitterProvider} from './EmitterProvider.js';
import type {CallbackListener, PlayerEventTypes} from './event-emitter.js';
import {PlayerEmitter} from './event-emitter.js';
import {PlaybackRangeContext} from './playback-range-context.js';
import {Controls} from './PlayerControls.js';
import {TimelineSequenceObserverContext} from './timeline-sequence-observer-context.js';
import {useHoverState} from './use-hover-state.js';
import {usePlayback} from './use-playback.js';
import {usePlayerMethods} from './use-player-methods.js';
import {
	updateAllElementsSizes,
	useElementSize,
} from './utils/use-element-size.js';

export type {AudioContextMode} from 'remotion';
export type {RenderMuteButton} from './MediaVolumeSlider.js';
export type {
	PlayerMethods,
	PlayerRef,
	RenderCustomControls,
	ThumbnailMethods,
	ThumbnailRef,
} from './player-methods.js';
export {Player} from './Player.js';
export type {PlayerProps, PlayerPropsWithoutZod} from './Player.js';
export type {
	RenderFullscreenButton,
	RenderPlayPauseButton,
} from './PlayerControls.js';
export type {ErrorFallback, RenderLoading, RenderPoster} from './PlayerUI.js';
export type {RenderVolumeSlider} from './render-volume-slider.js';
export {Thumbnail} from './Thumbnail.js';
export type {ThumbnailProps, ThumbnailPropsWithoutZod} from './Thumbnail.js';
export type {Size} from './utils/use-element-size.js';
export type {CallbackListener, PlayerEventTypes as EventTypes};

export const PlayerInternals = {
	PlayerEventEmitterContext,
	PlayerEmitter,
	usePlayerMethods,
	usePlayback,
	useElementSize,
	calculateCanvasTransformation,
	useHoverState,
	updateAllElementsSizes,
	PlayerEmitterProvider,
	PlaybackRangeContext,
	BufferingIndicator,
	PlayerControls: Controls,
	TimelineSequenceObserverContext,
	CanvasOverlayContext,
	CanvasContentContext,
};
