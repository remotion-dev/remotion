import {cliStringOption} from './cli-only-option';

export const whisperLanguageOption = cliStringOption({
	cliFlag: 'language',
	name: 'Whisper language',
	addedIn: '4.0.546',
	description: () => (
		<>
			The spoken language name or code, such as <code>german</code> or{' '}
			<code>de</code>. Required for multilingual models.
		</>
	),
});
