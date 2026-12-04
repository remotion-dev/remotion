import {cliBooleanOption} from './cli-only-option';

export const whisperRawOption = cliBooleanOption({
	cliFlag: 'raw',
	name: 'Raw Whisper transcript',
	addedIn: '4.0.546',
	description: () => (
		<>
			Write the{' '}
			<a href="https://www.remotion.dev/docs/whisper-webgpu/transcribe#return-value">
				Whisper transcription result
			</a>{' '}
			with text, word timestamps, and model. By default, the command writes a{' '}
			<a href="https://www.remotion.dev/docs/captions/caption">
				<code>Caption[]</code>
			</a>{' '}
			array.
		</>
	),
});
