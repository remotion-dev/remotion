import type {AnyRemotionOption} from './option';

let mediaCacheSizeInBytes: number | null = null;

export const getMediaCacheSizeInBytes = () => {
	return mediaCacheSizeInBytes;
};

const cliFlag = 'media-cache-size-in-bytes' as const;

export const mediaCacheSizeInBytesOption = {
	name: '@remotion/media cache size',
	addedIn: '4.0.352',
	cliFlag,
	description: () => (
		<>
			Specify the memory budget for decoded media cached by{' '}
			<a href="/docs/media/video">
				<code>&lt;Video&gt;</code>
			</a>{' '}
			and{' '}
			<a href="/docs/media/audio">
				<code>&lt;Audio&gt;</code>
			</a>{' '}
			from <code>@remotion/media</code>, in bytes. This value also determines a
			separate target for the combined source read caches. Active reads and
			other render resources can use additional memory. <br />
			The default is half of the available system memory when the render starts.
		</>
	),
	ssrName: 'mediaCacheSizeInBytes' as const,
	docLink: 'https://www.remotion.dev/docs/options/media-cache-size-in-bytes',
	type: 0 as number | null,
	getValue: ({commandLine}) => {
		if (commandLine[cliFlag] !== undefined) {
			return {
				source: 'cli',
				value: commandLine[cliFlag] as number,
			};
		}

		if (mediaCacheSizeInBytes !== null) {
			return {
				source: 'config',
				value: mediaCacheSizeInBytes,
			};
		}

		return {
			source: 'default',
			value: null,
		};
	},
	setConfig: (size: number | null) => {
		mediaCacheSizeInBytes = size ?? null;
	},
	id: cliFlag,
} satisfies AnyRemotionOption<number | null>;
