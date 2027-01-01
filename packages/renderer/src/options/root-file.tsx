import {cliStringOption} from './cli-only-option';

export const rootFileOption = cliStringOption({
	cliFlag: 'root-file',
	name: 'Composition root file',
	addedIn: '4.0.543',
	description: () => (
		<>
			Path to the <a href="/docs/terminology/root-file">root file</a>, relative
			to the project root. The import detects the root file by default.
		</>
	),
});
