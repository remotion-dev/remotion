import {cliStringOption} from './cli-only-option';

export const elementLibraryDisplayNameOption = cliStringOption({
	cliFlag: 'display-name',
	name: 'Element Library display name',
	addedIn: '4.0.547',
	description: () => (
		<>
			The name of the Element Library in Studio. Overrides the name from the
			library page.
		</>
	),
});
