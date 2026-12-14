import {cliStringOption} from './cli-only-option';

export const elementSlugOption = cliStringOption({
	cliFlag: 'element',
	name: 'Element slug',
	addedIn: '4.0.542',
	description: () => (
		<>
			The slug of the Element to install when the library page contains several
			Elements.
		</>
	),
});
