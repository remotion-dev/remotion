import {PlayerInternals} from '@remotion/player';
import React, {useCallback, useContext, useEffect, useState} from 'react';
import {Internals} from 'remotion';
import {useFullscreenElement} from '../helpers/use-is-fullscreen';
import {useSyncExternalStore} from '../helpers/use-sync-external-store';
import {drawRef} from '../state/canvas-ref';
import {useTimelineInOutFramePosition} from '../state/in-out';

const noop = () => undefined;
const controlsHideDelay = 3000;

const FullscreenControlsInner: React.FC<{
	readonly fps: number;
	readonly durationInFrames: number;
}> = ({fps, durationInFrames}) => {
	const {inFrame, outFrame} = useTimelineInOutFramePosition();
	const {play, pause} = PlayerInternals.usePlayerMethods();
	const {subscribePlaying, isPlaying} = useContext(
		Internals.SetTimelineContext,
	);
	const playing = useSyncExternalStore(subscribePlaying, isPlaying, isPlaying);
	const scaleContext = useContext(Internals.CurrentScaleContext);
	const canvasSize =
		scaleContext?.type === 'canvas-size' ? scaleContext.canvasSize : null;
	const [recentInteraction, setRecentInteraction] = useState(false);

	useEffect(() => {
		const canvas = drawRef.current;
		if (!canvas) {
			return;
		}

		let timeout: ReturnType<typeof setTimeout>;
		const revealControls = () => {
			setRecentInteraction(true);
			clearTimeout(timeout);
			timeout = setTimeout(
				() => setRecentInteraction(false),
				controlsHideDelay,
			);
		};

		const onPointerMove = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') {
				revealControls();
			}
		};

		const {ownerDocument} = canvas;
		ownerDocument.addEventListener('keydown', revealControls, true);
		canvas.addEventListener('focusin', revealControls, true);
		canvas.addEventListener('pointerdown', revealControls, true);
		canvas.addEventListener('pointermove', onPointerMove, true);

		return () => {
			ownerDocument.removeEventListener('keydown', revealControls, true);
			canvas.removeEventListener('focusin', revealControls, true);
			canvas.removeEventListener('pointerdown', revealControls, true);
			canvas.removeEventListener('pointermove', onPointerMove, true);
			clearTimeout(timeout);
		};
	}, []);

	const toggle = useCallback(() => {
		if (playing) {
			pause();
		} else {
			play();
		}
	}, [pause, play, playing]);

	const exitFullscreen = useCallback(() => {
		document.exitFullscreen();
	}, []);

	return (
		<PlayerInternals.PlayerControls
			fps={fps}
			durationInFrames={durationInFrames}
			showVolumeControls
			onFullscreenButtonClick={exitFullscreen}
			isFullscreen
			allowFullscreen
			onExitFullscreenButtonClick={exitFullscreen}
			spaceKeyToPlayOrPause={false}
			onSeekEnd={noop}
			onSeekStart={noop}
			inFrame={inFrame}
			outFrame={outFrame}
			initiallyShowControls={controlsHideDelay}
			canvasSize={canvasSize}
			renderPlayPauseButton={null}
			renderFullscreenButton={null}
			alwaysShowControls={recentInteraction}
			showPlaybackRateControl={false}
			containerRef={drawRef}
			buffering={false}
			hideControlsWhenPointerDoesntMove={controlsHideDelay}
			onPointerDown={undefined}
			onDoubleClick={undefined}
			renderMuteButton={null}
			renderVolumeSlider={null}
			playing={playing}
			toggle={toggle}
			renderCustomControls={null}
		/>
	);
};

export const FullscreenControls: React.FC = () => {
	const fullscreenElement = useFullscreenElement();
	const config = Internals.useUnsafeVideoConfig();

	if (!fullscreenElement || fullscreenElement !== drawRef.current || !config) {
		return null;
	}

	return (
		<FullscreenControlsInner
			fps={config.fps}
			durationInFrames={config.durationInFrames}
		/>
	);
};
