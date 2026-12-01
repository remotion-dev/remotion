import type {AnyRemotionOption} from './option';

const cliFlag = 'is-production' as const;

let currentIsProductionKey: boolean | null = null;

export const isProductionOption = {
	name: 'Is production',
	addedIn: '4.0.409',
	cliFlag,
	description: (mode) =>
		mode === 'cli' ? (
			<>
				<code>remotion render</code> reports development usage by default. Pass{' '}
				<code>--is-production</code> to report a production render. Lambda and
				Cloud Run report production usage by default. Only has an effect when a
				license key is provided.
			</>
		) : (
			<>
				Pass <code>false</code> for a development render so it is not counted as
				a billable render in your Remotion account. Defaults to{' '}
				<code>true</code>. Only has an effect when a license key is provided.
			</>
		),
	ssrName: 'isProduction' as const,
	docLink: 'https://www.remotion.dev/docs/options/is-production',
	getValue: ({commandLine}) => {
		if (commandLine[cliFlag] !== undefined && commandLine[cliFlag] !== null) {
			return {
				source: 'cli',
				value: commandLine[cliFlag] as boolean | null,
			};
		}

		if (currentIsProductionKey !== null) {
			return {
				source: 'config',
				value: currentIsProductionKey,
			};
		}

		return {
			source: 'default',
			value: null,
		};
	},
	setConfig: (value: boolean | null) => {
		currentIsProductionKey = value;
	},
	type: false as boolean | null,
	id: cliFlag,
} satisfies AnyRemotionOption<boolean | null>;
