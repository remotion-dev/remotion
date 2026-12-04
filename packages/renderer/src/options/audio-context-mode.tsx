import type {AudioContextMode} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {AnyRemotionOption} from './option';

const cliFlag = 'audio-context-mode' as const;
export const legacyKeepAudioContextAliveFlag =
	'experimental-keep-audio-context-alive' as const;
let configured: AudioContextMode = 'suspend-when-idle';

export const audioContextModeOption = {
	name: 'Audio context mode',
	addedIn: '4.0.549',
	cliFlag,
	id: cliFlag,
	ssrName: null,
	docLink: 'https://www.remotion.dev/docs/options/audio-context-mode',
	type: 'suspend-when-idle' as AudioContextMode,
	description: () => (
		<>
			Controls the shared <code>AudioContext</code> during Studio preview. The
			default, <code>suspend-when-idle</code>, suspends the context while
			playback is paused or buffering. <code>keep-alive</code> keeps the context
			running and silences its output so playback can resume without waiting for
			the audio context to restart.
		</>
	),
	getValue: ({commandLine}) => {
		if (commandLine[cliFlag] !== undefined) {
			return {
				value: NoReactInternals.validateAudioContextMode(commandLine[cliFlag]),
				source: 'cli',
			};
		}

		const legacyValue = commandLine[legacyKeepAudioContextAliveFlag];
		if (typeof legacyValue === 'boolean') {
			return {
				value: legacyValue ? 'keep-alive' : 'suspend-when-idle',
				source: 'cli',
			};
		}

		return {value: configured, source: 'config'};
	},
	setConfig(value) {
		configured = NoReactInternals.validateAudioContextMode(value);
	},
} satisfies AnyRemotionOption<AudioContextMode>;
