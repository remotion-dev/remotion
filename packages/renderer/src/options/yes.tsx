import {cliBooleanOption} from './cli-only-option';

export const yesOption = cliBooleanOption({
	cliFlag: 'yes',
	name: 'Skip confirmation',
	addedIn: '4.0.542',
	description: () => (
		<>
			Skip the confirmation prompt. You can also pass <code>-y</code>.
		</>
	),
});
