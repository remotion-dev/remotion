import {cliStringOption} from './cli-only-option';

export const compositionIdOption = cliStringOption({
	cliFlag: 'composition',
	name: 'Composition ID',
	addedIn: '4.0.542',
	description: () => (
		<>
			Select the composition by ID. Element installation uses an existing
			composition. A Canvas Capture or OpenTimeline import uses the ID for the
			new composition.
		</>
	),
});
