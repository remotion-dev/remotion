import {
	audioContextModeOption,
	legacyKeepAudioContextAliveFlag,
} from './audio-context-mode';
import type {AnyRemotionOption} from './option';

/** @deprecated Use audioContextModeOption. */
export const experimentalKeepAudioContextAliveOption = {
	name: 'Keep AudioContext alive (deprecated)',
	addedIn: '4.0.508',
	cliFlag: legacyKeepAudioContextAliveFlag,
	description: () => (
		<>
			Deprecated. Use{' '}
			<a href="https://www.remotion.dev/docs/options/audio-context-mode">
				<code>--audio-context-mode=keep-alive</code>
			</a>{' '}
			to keep the shared <code>AudioContext</code> running during pauses.
		</>
	),
	ssrName: null,
	docLink:
		'https://www.remotion.dev/docs/options/experimental-keep-audio-context-alive',
	type: false as boolean,
	getValue: (args) => {
		const {value, source} = audioContextModeOption.getValue(args);
		return {value: value === 'keep-alive', source};
	},
	setConfig(value) {
		audioContextModeOption.setConfig(
			value ? 'keep-alive' : 'suspend-when-idle',
		);
	},
	id: legacyKeepAudioContextAliveFlag,
} satisfies AnyRemotionOption<boolean>;
