import type {AnyRemotionOption} from './option';

const cliFlag = 'browser-args' as const;

export const browserArgsOption = {
	name: 'Studio browser arguments',
	addedIn: '3.3.79',
	cliFlag,
	description: () => (
		<>
			Pass arguments to the browser that opens Remotion Studio. Requires an
			explicit <code>--browser</code> flag. Defaults to the{' '}
			<code>BROWSER_ARGS</code> environment variable when set.
		</>
	),
	ssrName: null,
	docLink: 'https://www.remotion.dev/docs/options/browser-args',
	getValue: ({commandLine}) => {
		if (commandLine[cliFlag] !== undefined) {
			return {
				source: 'cli',
				value: commandLine[cliFlag] as string,
			};
		}

		return {
			source: 'default',
			value: null,
		};
	},
	setConfig: () => {
		throw new Error(
			'setBrowserArgs is not supported. Pass --browser-args via the CLI instead.',
		);
	},
	type: '' as string | null,
	id: cliFlag,
} satisfies AnyRemotionOption<string | null>;
