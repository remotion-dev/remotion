import {expect, test} from 'bun:test';
import {
	BrowserBundlerError,
	getCompilerDiagnostic,
	serializeCompilerError,
} from '../errors';

test('a syntax error takes its position from the code frame', () => {
	const message =
		'  × Module build failed (from builtin:swc-loader):\n  ╰─▶   × Syntax Error: Unterminated regexp literal\n         ╭─[2:39]\n       1 │ export const A = () => {\n       2 │   return <div style={{fontSize: 84}>hi</div>;\n         ·                                        ──────\n       3 │ };\n         ╰────\n      \n';
	expect(
		getCompilerDiagnostic({
			message,
			code: 'ModuleBuildError',
			moduleIdentifier:
				'builtin:swc-loader??ruleSet[1].rules[0].use[0]!/src/Launch.tsx',
			moduleName: './src/Launch.tsx',
		}),
	).toEqual({message, file: '/src/Launch.tsx', line: 2, column: 40});
});

test('a code frame that names the file still yields the position', () => {
	expect(
		getCompilerDiagnostic({
			message: '  × Expected a semicolon\n   ╭─[/src/Root.tsx:12:3]\n',
			moduleIdentifier: '/src/Root.tsx',
		}),
	).toMatchObject({file: '/src/Root.tsx', line: 12, column: 4});
});

test('a resolve error takes its position from loc', () => {
	const message =
		"  × Module not found: Can't resolve './missing' in '/src'\n   ╭─[2:0]\n 1 │ import { A } from './Launch';\n 2 │ import { b } from './missing';\n   · ──────────────────────────────\n   ╰────\n";
	expect(
		getCompilerDiagnostic({
			message,
			moduleIdentifier:
				'builtin:swc-loader??ruleSet[1].rules[0].use[0]!/src/index.ts',
			moduleName: './src/index.ts',
			loc: '2:1-31',
		}),
	).toEqual({message, file: '/src/index.ts', line: 2, column: 1});
});

test('problems without a module or position keep null fields', () => {
	expect(getCompilerDiagnostic({message: 'Entry not found'})).toEqual({
		message: 'Entry not found',
		file: null,
		line: null,
		column: null,
	});
	expect(getCompilerDiagnostic('plain')).toEqual({
		message: 'plain',
		file: null,
		line: null,
		column: null,
	});
});

test('structured diagnostics survive serialization and default to the strings', () => {
	const structured = [{message: 'a', file: '/src/a.ts', line: 1, column: 2}];
	expect(
		serializeCompilerError(new BrowserBundlerError('failed', ['a'], structured))
			.structuredDiagnostics,
	).toEqual(structured);
	expect(
		new BrowserBundlerError('failed', ['a', 'b']).structuredDiagnostics,
	).toEqual([
		{message: 'a', file: null, line: null, column: null},
		{message: 'b', file: null, line: null, column: null},
	]);
	expect(serializeCompilerError(new Error('x')).structuredDiagnostics).toEqual(
		[],
	);
});
