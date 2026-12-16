import type { PreviewZoom } from "../preview/bridge";

export type PlaybackSettings = {
  loop: boolean;
  playbackRate: number;
  inFrame: number | null;
  outFrame: number | null;
  zoom: PreviewZoom;
  showOutlines: boolean;
  checkerboard: boolean;
};

export type PlaybackState = { playback: PlaybackSettings };

export type PlaybackAction = {
  type: "set-playback";
  patch: Partial<PlaybackSettings>;
};

export const initialPlaybackState: PlaybackState = {
  playback: {
    loop: true,
    playbackRate: 1,
    inFrame: null,
    outFrame: null,
    zoom: "fit",
    showOutlines: true,
    checkerboard: false,
  },
};

export const reducePlayback = <State extends PlaybackState>(
  state: State,
  action: PlaybackAction,
): State => ({ ...state, playback: { ...state.playback, ...action.patch } });
