import {cliBooleanOption} from './cli-only-option';

export const dryRunOption = cliBooleanOption({
	cliFlag: 'dry-run',
	name: 'Dry run',
	addedIn: '4.0.543',
	description: () => (
		<>
			Preview the files, assets, and dependencies that the command would change.
			The command exits before writing files or installing packages.
		</>
	),
});
