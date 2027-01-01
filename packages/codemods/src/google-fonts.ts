import type {File} from '@babel/types';
import type {CodemodProject, CodemodResult} from './codemod-project';
import {getCodemodResult} from './codemod-project';
import {findProjectFile} from './internals';
import {getProgramSourceEdits} from './program-source-edits';
import {getJsxSourceLocation} from './recast-loc-to-offset';
import {
	getReadOnlySourceSnapshot,
	takeSourceSnapshotForEdit,
} from './sequence-props-snapshot';
import {
	addGoogleFontLoadsToAst,
	getGoogleFontLoadsFromAst,
	type GoogleFontSelection,
	type GoogleFontLoadInfo,
} from './sequence-props/google-font-loads';
import {removeUnusedGoogleFontLoadsFromAst} from './sequence-props/google-font-usage';
import {applySourceEdits, captureImportSnapshots} from './source-edits';

export type GetGoogleFontLoadsOptions = {
	project: CodemodProject;
	filePath: string;
};

export type CodemodGoogleFontLoad = GoogleFontLoadInfo & {
	filePath: string;
	isStandalone: boolean;
	location: {line: number; column: number} | null;
};

export const getGoogleFontLoads = ({
	project,
	filePath,
}: GetGoogleFontLoadsOptions): CodemodGoogleFontLoad[] => {
	const resolved = findProjectFile({project, filePath});
	const input = project.files[resolved];
	const {ast} = getReadOnlySourceSnapshot(input);
	return getGoogleFontLoadsFromAst(ast).map(
		({importName, localName, style, weights, subsets, statement, call}) => ({
			filePath: resolved,
			importName,
			localName,
			style,
			weights,
			subsets,
			isStandalone: statement !== null,
			location: call.loc ? getJsxSourceLocation(input, call.loc.start) : null,
		}),
	);
};

export type AddGoogleFontLoadOptions = GetGoogleFontLoadsOptions &
	GoogleFontSelection & {
		prettierConfigOverride: Record<string, unknown> | null;
	};

export type RemoveUnusedGoogleFontLoadsOptions = GetGoogleFontLoadsOptions;

const editGoogleFontLoads = ({
	project,
	filePath,
	prettierConfigOverride,
	edit,
}: GetGoogleFontLoadsOptions & {
	prettierConfigOverride: Record<string, unknown> | null;
	edit: (ast: File) => void;
}): CodemodResult => {
	const resolved = findProjectFile({project, filePath});
	const input = project.files[resolved];
	const ast = takeSourceSnapshotForEdit(input);
	const originalBody = [...ast.program.body];
	const importSnapshots = captureImportSnapshots(ast);
	edit(ast);
	const nextContents = applySourceEdits({
		input,
		edits: getProgramSourceEdits({
			ast,
			input,
			originalBody,
			importSnapshots,
			prettierConfigOverride,
		}),
	});
	return getCodemodResult({
		project,
		edits: [{filePath: resolved, nextContents}],
	});
};

export const addGoogleFontLoad = ({
	project,
	filePath,
	prettierConfigOverride,
	...font
}: AddGoogleFontLoadOptions): CodemodResult =>
	editGoogleFontLoads({
		project,
		filePath,
		prettierConfigOverride,
		edit: (ast) => addGoogleFontLoadsToAst(ast, [font]),
	});

export const removeUnusedGoogleFontLoads = ({
	project,
	filePath,
}: RemoveUnusedGoogleFontLoadsOptions): CodemodResult =>
	editGoogleFontLoads({
		project,
		filePath,
		prettierConfigOverride: null,
		edit: removeUnusedGoogleFontLoadsFromAst,
	});
