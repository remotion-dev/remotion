import type {AnyRemotionOption} from './option';

const cliFlag = 'version' as const;

export const versionFlagOption = {
	name: 'Version',
	addedIn: '4.0.15',
	cliFlag,
	description: () => (
		<>
			Install a specific version. Also enables downgrading to an older version.
		</>
	),
	ssrName: null,
	docLink: 'https://www.remotion.dev/docs/options/version',
	getValue: ({commandLine}) => {
		const value = commandLine[cliFlag];
		if (value !== undefined) {
			if (
				(typeof value !== 'string' && typeof value !== 'number') ||
				String(value).trim() === ''
			) {
				throw new Error('Pass a single value to --version.');
			}

			return {
				source: 'cli',
				value: String(value),
			};
		}

		return {
			source: 'default',
			value: null,
		};
	},
	setConfig: () => {
		throw new Error('Cannot set version via config file');
	},
	type: '' as string | null,
	id: cliFlag,
} satisfies AnyRemotionOption<string | null>;
