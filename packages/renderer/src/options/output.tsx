import type {AnyRemotionOption} from './option';

const cliFlag = 'output' as const;
let currentOutputLocation: string | null = null;

export const outputOption = {
	name: 'Render output path',
	addedIn: '4.0.0',
	cliFlag,
	ssrName: null,
	description: () => (
		<>
			Set the output file path for a video or still. Pass it with{' '}
			<code>--output</code> or as a positional argument. Both forms take
			precedence over <code>Config.setOutputLocation()</code>.
		</>
	),
	docLink: 'https://www.remotion.dev/docs/options/output',
	getValue: ({commandLine}) => {
		if (commandLine[cliFlag] !== undefined) {
			return {source: 'cli', value: commandLine[cliFlag] as string};
		}

		return {
			source: currentOutputLocation === null ? 'default' : 'config',
			value: currentOutputLocation,
		};
	},
	setConfig: (newOutputLocation) => {
		if (typeof newOutputLocation !== 'string') {
			throw new Error(
				`outputLocation must be a string but got ${typeof newOutputLocation} (${JSON.stringify(
					newOutputLocation,
				)})`,
			);
		}

		if (newOutputLocation.trim() === '') {
			throw new Error(`outputLocation must not be an empty string`);
		}

		currentOutputLocation = newOutputLocation;
	},
	getConfigValue: () => currentOutputLocation,
	reset: () => {
		currentOutputLocation = null;
	},
	type: '' as string | null,
	id: cliFlag,
} satisfies AnyRemotionOption<string | null>;
