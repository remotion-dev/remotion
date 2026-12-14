import {cliBooleanOption} from './cli-only-option';

export const installedWhisperModelsOption = cliBooleanOption({
	cliFlag: 'installed',
	name: 'Installed Whisper models',
	addedIn: '4.0.546',
	description: () => (
		<>List only Whisper models installed in the local cache.</>
	),
});
