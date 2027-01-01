import {cliStringOption} from './cli-only-option';

export const whisperOutputOption = cliStringOption(
	{
		cliFlag: 'output',
		name: 'Whisper output path',
		addedIn: '4.0.546',
		description: () => (
			<>
				Path to the JSON output file. By default, Whisper writes{' '}
				<code>{'<media-name>-captions.json'}</code> next to the input file, or{' '}
				<code>{'<media-name>-transcript.json'}</code> with <code>--raw</code>.
				Pass <code>-</code> to write JSON to stdout and send progress and
				diagnostics to stderr.
			</>
		),
	},
	'whisper-output',
);
