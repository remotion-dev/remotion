import type {BrowserBundlerDiagnostic, SerializedCompilerError} from './types';

export class BrowserBundlerError extends Error {
	readonly diagnostics: string[];
	readonly structuredDiagnostics: BrowserBundlerDiagnostic[];

	constructor(
		message: string,
		diagnostics: string[],
		structuredDiagnostics: BrowserBundlerDiagnostic[] = diagnostics.map(
			(diagnostic) => ({
				message: diagnostic,
				file: null,
				line: null,
				column: null,
			}),
		),
	) {
		super(message);
		this.name = 'BrowserBundlerError';
		this.diagnostics = diagnostics;
		this.structuredDiagnostics = structuredDiagnostics;
	}
}

export const getCompilerDiagnostic = (
	problem: unknown,
): BrowserBundlerDiagnostic => {
	if (typeof problem !== 'object' || problem === null) {
		return {message: String(problem), file: null, line: null, column: null};
	}

	const {message, moduleIdentifier, file, loc} = problem as Record<
		string,
		unknown
	>;
	if (typeof message !== 'string') {
		return {message: String(problem), file: null, line: null, column: null};
	}

	const range = typeof loc === 'string' ? /^(\d+):(\d+)/.exec(loc) : null;
	const frame = /╭─\[(?:[^\]\n]*:)?(\d+):(\d+)\]/.exec(message);
	return {
		message,
		file:
			typeof moduleIdentifier === 'string'
				? moduleIdentifier.slice(moduleIdentifier.lastIndexOf('!') + 1)
				: typeof file === 'string'
					? file
					: null,
		line: range ? Number(range[1]) : frame ? Number(frame[1]) : null,
		column: range ? Number(range[2]) : frame ? Number(frame[2]) + 1 : null,
	};
};

export const serializeCompilerError = (
	error: unknown,
): SerializedCompilerError => ({
	message: error instanceof Error ? error.message : String(error),
	stack: error instanceof Error ? (error.stack ?? null) : null,
	diagnostics: error instanceof BrowserBundlerError ? error.diagnostics : [],
	structuredDiagnostics:
		error instanceof BrowserBundlerError ? error.structuredDiagnostics : [],
});
