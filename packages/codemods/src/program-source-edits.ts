import type {File, Statement} from '@babel/types';
import type {namedTypes as AstNamedTypes} from 'ast-types';
import {recastLocToOffset} from './recast-loc-to-offset';
import {
	getInsertImportSourceEdits,
	getLeadingFileHeaderEnd,
	getNodeEndIncludingSameLineComments,
	type ImportSnapshot,
	type SourceEdit,
} from './source-edits';
import {getEndOfLine, printNodeWithSourceStyle} from './source-style';

export const getProgramSourceEdits = ({
	ast,
	input,
	originalBody,
	importSnapshots,
	prettierConfigOverride,
}: {
	ast: File;
	input: string;
	originalBody: Statement[];
	importSnapshots: ImportSnapshot[];
	prettierConfigOverride: Record<string, unknown> | null;
}): SourceEdit[] => {
	const edits: SourceEdit[] = [];
	const endOfLine = getEndOfLine(input);
	const currentStatements = new Set(ast.program.body);
	const hasImports = ast.program.body.some(
		(statement) => statement.type === 'ImportDeclaration',
	);
	for (const statement of originalBody) {
		if (currentStatements.has(statement) || !statement.loc) {
			continue;
		}

		const end = recastLocToOffset(input, statement.loc.end);
		const separator =
			hasImports && statement.type === 'ImportDeclaration'
				? /^[ \t]*(?:\r?\n)?/
				: /^[ \t]*(?:\r?\n){0,2}/;
		edits.push({
			start: recastLocToOffset(input, statement.loc.start),
			end: end + (input.slice(end).match(separator)?.[0].length ?? 0),
			replacement: '',
		});
	}

	const originalStatements = new Set(originalBody);
	for (let index = 0; index < ast.program.body.length; index++) {
		const statement = ast.program.body[index];
		if (
			originalStatements.has(statement) ||
			statement.type === 'ImportDeclaration'
		) {
			continue;
		}

		const inserted: Statement[] = [statement];
		while (
			index + 1 < ast.program.body.length &&
			!originalStatements.has(ast.program.body[index + 1]) &&
			ast.program.body[index + 1].type !== 'ImportDeclaration'
		) {
			inserted.push(ast.program.body[++index]);
		}

		const nextOriginal = ast.program.body
			.slice(index + 1)
			.find((candidate) => originalStatements.has(candidate) && candidate.loc);
		const nextCharacter = nextOriginal?.loc
			? input[recastLocToOffset(input, nextOriginal.loc.start)]
			: null;
		const needsSemicolon =
			nextCharacter !== null &&
			['(', '[', '+', '-', '/', '`', '<'].includes(nextCharacter);
		const printed = inserted
			.map((candidate) =>
				printNodeWithSourceStyle({
					input,
					node: candidate as unknown as AstNamedTypes.Node,
					prettierConfigOverride: needsSemicolon
						? {...prettierConfigOverride, semi: true}
						: originalBody.length === 0 && ast.program.directives.length === 0
							? {semi: true, ...prettierConfigOverride}
							: prettierConfigOverride,
					wrapColumn: null,
				}),
			)
			.join(`${endOfLine}${endOfLine}`);
		if (nextOriginal?.loc) {
			const previousLine =
				originalBody[originalBody.indexOf(nextOriginal) - 1]?.loc?.end.line;
			const headerEnd =
				previousLine === undefined
					? (getLeadingFileHeaderEnd({ast, input, minimumOffset: 0}) ?? 0)
					: 0;
			const leadingComment = nextOriginal.leadingComments?.find(
				(comment) =>
					comment.loc &&
					comment.loc.start.line >
						(previousLine ??
							ast.program.directives.at(-1)?.loc?.end.line ??
							0) &&
					recastLocToOffset(input, comment.loc.start) >= headerEnd,
			);
			const nextOffset = recastLocToOffset(
				input,
				leadingComment?.loc?.start ?? nextOriginal.loc.start,
			);
			edits.push({
				start: nextOffset,
				end: nextOffset,
				replacement: `${printed}${endOfLine}${endOfLine}`,
			});
			continue;
		}

		const previousOriginal = ast.program.body
			.slice(0, index - inserted.length + 1)
			.reverse()
			.find((candidate) => originalStatements.has(candidate) && candidate.loc);
		const offset = previousOriginal
			? (getNodeEndIncludingSameLineComments({input, node: previousOriginal}) ??
				input.length)
			: input.length;
		const gap =
			offset === 0 || (input.endsWith('\n') && !previousOriginal)
				? endOfLine
				: endOfLine + endOfLine;
		edits.push({
			start: offset,
			end: offset,
			replacement: gap + printed + (offset === input.length ? endOfLine : ''),
		});
	}

	const modifiedImportEdits = importSnapshots.flatMap((snapshot) => {
		if (
			!ast.program.body.includes(snapshot.declaration) ||
			!snapshot.declaration.loc ||
			snapshot.specifiers.every((specifier) =>
				snapshot.declaration.specifiers.includes(specifier),
			)
		) {
			return [];
		}

		const start = recastLocToOffset(input, snapshot.declaration.loc.start);
		const end = recastLocToOffset(input, snapshot.declaration.loc.end);
		return [
			{
				start,
				end,
				replacement: printNodeWithSourceStyle({
					input,
					node: {
						...snapshot.declaration,
						comments: [],
					} as unknown as AstNamedTypes.Node,
					prettierConfigOverride: {
						semi: input.slice(start, end).endsWith(';'),
						...prettierConfigOverride,
					},
					wrapColumn: null,
				}),
			},
		];
	});
	const insertedImportEdits = getInsertImportSourceEdits({
		ast,
		input,
		prettierConfigOverride,
		snapshots: importSnapshots,
	});
	const importEdits = [
		...modifiedImportEdits,
		...insertedImportEdits.filter((edit) =>
			modifiedImportEdits.every(
				(modified) => edit.end <= modified.start || edit.start >= modified.end,
			),
		),
	];
	return [...edits, ...importEdits];
};
