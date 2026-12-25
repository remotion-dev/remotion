import type {ScheduleAudioNodeOptions, ScheduleAudioNodeResult} from 'remotion';

export type SharedAudioContextForMediaPlayer = {
	audioContext: AudioContext;
	gainNode: GainNode;
	audioSyncAnchor: {value: number; advancing: boolean | null};
	scheduleAudioNode: (
		options: ScheduleAudioNodeOptions,
	) => ScheduleAudioNodeResult;
	unscheduleAudioNode: (node: AudioBufferSourceNode) => boolean | void;
};
