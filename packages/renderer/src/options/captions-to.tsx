import {cliStringOption} from './cli-only-option';

export const captionsToOption = cliStringOption({
	cliFlag: 'captions-to',
	name: 'Caption output path',
	addedIn: '4.0.553',
	description: () => (
		<>
			Save the rendered captions to a <code>.json</code> file as{' '}
			<a href="/docs/captions/caption">
				<code>Caption[]</code>
			</a>
			.
		</>
	),
});
