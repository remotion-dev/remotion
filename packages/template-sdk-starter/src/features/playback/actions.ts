import type { PreviewZoom } from "../preview/bridge";
import type { ActionCore } from "../editor/use-editor-actions";

const zoomLevels = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

export const createPlaybackActions = (core: ActionCore) => {
  const { ref, dispatch, playback, currentFrame } = core;

  const getPlayer = () => playback.getPlayer();

  const seek = (frame: number) => {
    const { compositionDurationInFrames } = ref.current;
    const clamped = Math.max(
      0,
      Math.min(compositionDurationInFrames - 1, Math.round(frame)),
    );
    getPlayer()?.seekTo(clamped);
  };

  const setZoom = (zoom: PreviewZoom) => {
    dispatch({ type: "set-playback", patch: { zoom } });
  };

  const getCurrentZoom = () => {
    const { zoom } = ref.current.state.playback;
    if (zoom !== "fit") {
      return zoom;
    }

    return getPlayer()?.getScale() ?? 1;
  };

  return {
    play: () => getPlayer()?.play(),
    pause: () => getPlayer()?.pause(),
    togglePlayback: () => getPlayer()?.toggle(),
    seek,
    step: (delta: number) => {
      const player = getPlayer();
      if (!player) {
        return;
      }

      player.pause();
      seek(player.getCurrentFrame() + delta);
    },
    seekToStart: () => seek(ref.current.state.playback.inFrame ?? 0),
    seekToEnd: () =>
      seek(
        ref.current.state.playback.outFrame ??
          ref.current.compositionDurationInFrames - 1,
      ),
    returnToStart: () => {
      getPlayer()?.pause();
      seek(ref.current.state.playback.inFrame ?? 0);
    },
    setPlaybackRate: (playbackRate: number) => {
      dispatch({ type: "set-playback", patch: { playbackRate } });
      ref.current.host?.setOptions({ playbackRate });
    },
    setInPoint: () => {
      const frame = currentFrame();
      const { outFrame } = ref.current.state.playback;
      dispatch({
        type: "set-playback",
        patch: {
          inFrame: frame,
          outFrame: outFrame !== null && outFrame <= frame ? null : outFrame,
        },
      });
    },
    setOutPoint: () => {
      const frame = currentFrame();
      const { inFrame } = ref.current.state.playback;
      dispatch({
        type: "set-playback",
        patch: {
          outFrame: frame,
          inFrame: inFrame !== null && inFrame >= frame ? null : inFrame,
        },
      });
    },
    setInOut: (inFrame: number | null, outFrame: number | null) =>
      dispatch({ type: "set-playback", patch: { inFrame, outFrame } }),
    clearInOut: () =>
      dispatch({
        type: "set-playback",
        patch: { inFrame: null, outFrame: null },
      }),
    toggleLoop: () =>
      dispatch({
        type: "set-playback",
        patch: { loop: !ref.current.state.playback.loop },
      }),
    toggleMute: () => {
      const player = getPlayer();
      if (!player) {
        return;
      }

      if (player.isMuted()) {
        player.unmute();
      } else {
        player.mute();
      }
    },
    setVolume: (volume: number) => getPlayer()?.setVolume(volume),
    setZoom,
    zoomIn: () => {
      const current = getCurrentZoom();
      setZoom(
        zoomLevels.find((level) => level > current + 0.001) ??
          zoomLevels.at(-1)!,
      );
    },
    zoomOut: () => {
      const current = getCurrentZoom();
      setZoom(
        [...zoomLevels].reverse().find((level) => level < current - 0.001) ??
          zoomLevels[0],
      );
    },
    toggleOutlines: () =>
      dispatch({
        type: "set-playback",
        patch: { showOutlines: !ref.current.state.playback.showOutlines },
      }),
    toggleCheckerboard: () =>
      dispatch({
        type: "set-playback",
        patch: { checkerboard: !ref.current.state.playback.checkerboard },
      }),
    toggleFullscreen: () => {
      const player = getPlayer();
      if (!player) {
        return;
      }

      if (player.isFullscreen()) {
        player.exitFullscreen();
      } else {
        player.requestFullscreen();
      }
    },
  };
};
