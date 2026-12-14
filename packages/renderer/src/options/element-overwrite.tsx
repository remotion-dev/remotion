import {cliBooleanOption} from './cli-only-option';

export const elementOverwriteOption = cliBooleanOption(
	{
		cliFlag: 'overwrite',
		name: 'Overwrite Element source',
		addedIn: '4.0.542',
		description: () => (
			<>
				Replace the existing <code>.element.tsx</code> file when its contents
				differ from the Element being installed. The default is{' '}
				<code>false</code>.
			</>
		),
	},
	'element-overwrite',
);
