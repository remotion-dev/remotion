export type SharedAudioContextForMediaPlayer = {
	audioContext: AudioContext;
	gainNode: GainNode;
	audioSyncAnchor: {value: number};
	subscribeToAudioPlayback: (
		listener: (playing: boolean) => void,
	) => () => void;
};
