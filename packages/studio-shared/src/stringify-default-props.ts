import {NoReactInternals} from 'remotion/no-react';

export type EnumPath = (string | number)[];

export const stringifyDefaultProps = (
	{
		props,
		enumPaths,
	}: {
		props: unknown;
		enumPaths: EnumPath[];
	},
	getEnumType: ((path: EnumPath, value: string) => string | null) | null = null,
) => {
	const exactPaths = new Set<string>();
	const wildcardPaths: EnumPath[] = [];
	for (const path of enumPaths) {
		if (path.includes('[]') || path.includes('{}')) {
			wildcardPaths.push(path);
		} else {
			exactPaths.add(JSON.stringify(path));
		}
	}

	const serialize = (value: unknown, path: EnumPath): string => {
		if (value === undefined || value === NoReactInternals.UNDEFINED_TOKEN) {
			return 'undefined';
		}

		if (
			value === null ||
			(typeof value === 'number' && !Number.isFinite(value))
		) {
			return 'null';
		}

		if (typeof value === 'string') {
			const {FILE_TOKEN, DATE_TOKEN, UNDEFINED_TOKEN} = NoReactInternals;
			if (value.startsWith(FILE_TOKEN)) {
				return `staticFile(${JSON.stringify(decodeURIComponent(value.slice(FILE_TOKEN.length)))})`;
			}

			if (value.startsWith(DATE_TOKEN)) {
				return `new Date(${JSON.stringify(decodeURIComponent(value.slice(DATE_TOKEN.length)))})`;
			}

			if (value.startsWith(UNDEFINED_TOKEN + UNDEFINED_TOKEN)) {
				value = value.slice(UNDEFINED_TOKEN.length);
			}
		}

		const asConst =
			(exactPaths.size > 0 && exactPaths.has(JSON.stringify(path))) ||
			wildcardPaths.some(
				(pattern) =>
					pattern.length === path.length &&
					path.every(
						(item, i) =>
							item === pattern[i] ||
							(pattern[i] === '[]' && typeof item === 'number') ||
							(pattern[i] === '{}' && typeof item === 'string'),
					),
			);

		if (Array.isArray(value)) {
			const items = value.map((item, i) => serialize(item, [...path, i]));
			return `[${items.join(',')}]${asConst ? ' as const' : ''}`;
		}

		if (typeof value === 'object' && value !== null) {
			const entries = Object.entries(value).map(
				([key, child]) =>
					`${JSON.stringify(key)}:${serialize(child, [...path, key])}`,
			);
			return `{${entries.join(',')}}`;
		}

		if (!asConst) return JSON.stringify(value);
		const enumType =
			typeof value === 'string' ? getEnumType?.(path, value) : null;
		return `${JSON.stringify(value)} as ${enumType ?? 'const'}`;
	};

	return serialize(props, []);
};
