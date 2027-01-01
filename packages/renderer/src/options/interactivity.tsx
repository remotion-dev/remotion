import type {AnyRemotionOption} from './option';

let interactivityEnabled = true;
let configuredInteractivityEnabled: boolean | null = null;

const cliFlag = 'disable-interactivity' as const;

export const interactivityOption = {
	name: 'Disable or enable Studio interactivity',
	addedIn: '4.0.487',
	cliFlag,
	description: () => (
		<>
			Enable or disable interactive editing in Remotion Studio. When disabled,
			previewing and source navigation remain available. Studio disables preview
			outlines, the sequence inspector, timeline selection and editing, and
			dropping or pasting assets onto the canvas.
		</>
	),
	ssrName: null,
	docLink: 'https://www.remotion.dev/docs/options/disable-interactivity',
	type: false as boolean,
	getValue: ({commandLine}) => {
		if (commandLine[cliFlag] !== undefined && commandLine[cliFlag] !== null) {
			interactivityEnabled = commandLine[cliFlag] === false;
			return {
				value: interactivityEnabled,
				source: 'cli',
			};
		}

		return {
			value: interactivityEnabled,
			source: 'config',
		};
	},
	setConfig(value) {
		interactivityEnabled = value;
		configuredInteractivityEnabled = value;
	},
	getConfigValue: () => configuredInteractivityEnabled,
	reset: () => {
		interactivityEnabled = true;
		configuredInteractivityEnabled = null;
	},
	id: cliFlag,
} satisfies AnyRemotionOption<boolean>;
