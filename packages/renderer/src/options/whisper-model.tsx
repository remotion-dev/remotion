import {cliStringOption} from './cli-only-option';

export const whisperModelOption = cliStringOption({
	cliFlag: 'model',
	name: 'Whisper model',
	addedIn: '4.0.546',
	description: () => (
		<>
			The{' '}
			<a href="https://www.remotion.dev/docs/cli/whisper/ls">Whisper model</a>{' '}
			to use. Defaults to <code>small.en</code> for English or{' '}
			<code>small</code> when <code>--language</code> is set.
		</>
	),
});
