import type {AnyRemotionOption} from './option';

let configuredAskAIEnabled: boolean | null = null;

const cliFlag = 'disable-ask-ai' as const;

export const askAIOption = {
	name: 'Disable or enable the Ask AI option',
	addedIn: '4.0.407',
	cliFlag,
	description: () => (
		<>
			The Ask AI feature, opened with the Cmd + I shortcut, is enabled by
			default in the Studio. This option disables it, for example if the
			shortcut conflicts with your setup.
		</>
	),
	ssrName: null,
	docLink: 'https://www.remotion.dev/docs/options/disable-ask-ai',
	type: false as boolean,
	getValue: ({commandLine}) => {
		const disableAskAI = commandLine[cliFlag];
		if (typeof disableAskAI === 'boolean') {
			return {
				value: !disableAskAI,
				source: 'cli',
			};
		}

		return {
			value: configuredAskAIEnabled ?? true,
			source: 'config',
		};
	},
	setConfig(value) {
		configuredAskAIEnabled = value;
	},
	getConfigValue: () => configuredAskAIEnabled,
	reset: () => {
		configuredAskAIEnabled = null;
	},
	id: cliFlag,
} satisfies AnyRemotionOption<boolean>;
