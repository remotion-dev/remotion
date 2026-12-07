import type {AnyRemotionOption} from './option';

const cliFlag = 'out-dir' as const;

let currentOutDir: string | null = null;

export const outDirOption = {
	name: 'Output directory',
	addedIn: '4.0.426',
	cliFlag,
	description: () => {
		return (
			<>
				Define the location of the resulting bundle. In the CLI, the default is
				a folder called <code>build</code>, adjacent to the{' '}
				<a href="/docs/terminology/remotion-root">Remotion Root</a>. In{' '}
				<code>bundle()</code>, the default is a temporary directory.
			</>
		);
	},
	ssrName: 'outDir' as const,
	docLink: 'https://www.remotion.dev/docs/options/out-dir',
	getValue: ({commandLine}) => {
		const value = commandLine[cliFlag];
		if (value !== undefined && value !== null) {
			if (
				(typeof value !== 'string' && typeof value !== 'number') ||
				value === ''
			) {
				throw new Error('--out-dir expects a directory path.');
			}

			return {
				source: 'cli',
				value: String(value),
			};
		}

		if (currentOutDir !== null) {
			return {
				source: 'config',
				value: currentOutDir,
			};
		}

		return {
			source: 'default',
			value: null,
		};
	},
	setConfig: (value: string | null) => {
		currentOutDir = value;
	},
	type: '' as string | null,
	id: cliFlag,
} satisfies AnyRemotionOption<string | null>;
