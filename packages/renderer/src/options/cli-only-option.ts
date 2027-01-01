import type {AnyRemotionOption} from './option';

type CliOption<Flag extends string> = Pick<
	AnyRemotionOption<unknown>,
	'name' | 'addedIn' | 'description'
> & {cliFlag: Flag};

const cliOnlyOption = <Flag extends string>(
	option: CliOption<Flag>,
	id: string,
) => ({
	...option,
	id,
	ssrName: null,
	docLink: `https://www.remotion.dev/docs/options/${id}`,
	setConfig: () => {
		throw new Error(`Pass --${option.cliFlag} on the command line.`);
	},
});

export const cliBooleanOption = <Flag extends string>(
	option: CliOption<Flag>,
	id: string = option.cliFlag,
) =>
	({
		...cliOnlyOption(option, id),
		type: false as boolean,
		getValue: ({commandLine}) => {
			const value = commandLine[option.cliFlag];
			if (value === undefined || value === null) {
				return {source: 'default', value: false};
			}

			if (value === true || value === 'true') {
				return {source: 'cli', value: true};
			}

			if (value === false || value === 'false') {
				return {source: 'cli', value: false};
			}

			throw new Error(`--${option.cliFlag} expects a boolean.`);
		},
	}) satisfies AnyRemotionOption<boolean>;

export const cliStringOption = <Flag extends string>(
	option: CliOption<Flag>,
	id: string = option.cliFlag,
) =>
	({
		...cliOnlyOption(option, id),
		type: '' as string | null,
		getValue: ({commandLine}) => {
			const value = commandLine[option.cliFlag];
			if (value === undefined || value === null) {
				return {source: 'default', value: null};
			}

			if (typeof value !== 'string' || value.trim() === '') {
				throw new Error(
					`--${option.cliFlag} must be passed once and must not be empty.`,
				);
			}

			return {source: 'cli', value};
		},
	}) satisfies AnyRemotionOption<string | null>;

export const cliNumberOption = <Flag extends string>(
	option: CliOption<Flag>,
	id: string = option.cliFlag,
) =>
	({
		...cliOnlyOption(option, id),
		type: 0 as number | null,
		getValue: ({commandLine}) => {
			const value = commandLine[option.cliFlag];
			if (value === undefined || value === null) {
				return {source: 'default', value: null};
			}

			const number =
				typeof value === 'string' && value.trim() !== ''
					? Number(value)
					: value;
			if (typeof number !== 'number' || !Number.isFinite(number)) {
				throw new Error(
					`--${option.cliFlag} must be passed once with a finite number.`,
				);
			}

			return {source: 'cli', value: number};
		},
	}) satisfies AnyRemotionOption<number | null>;
