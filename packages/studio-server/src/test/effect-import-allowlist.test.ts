import {expect, test} from 'bun:test';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {addEffectHandler} from '../preview-server/routes/add-effect';
import {pasteEffectsHandler} from '../preview-server/routes/paste-effects';
import {lineContainingToNodePath} from './test-utils';

const makeContext = (remotionRoot: string, entryPoint: string) => ({
	entryPoint,
	remotionRoot,
	request: {} as never,
	response: {} as never,
	logLevel: 'error' as const,
	methods: {
		removeJob: () => undefined,
		cancelJob: () => undefined,
		addJob: () => undefined,
	},
	publicDir: remotionRoot,
	binariesDirectory: null,
	configFile: null,
	getDefaultCodingAgent: () => null,
	getDefaultEditor: () => null,
});

const input = `import {Solid} from 'remotion';
export const Comp = () => <Solid />;
`;

test('addEffectHandler rejects non-built-in effect import paths', async () => {
	const remotionRoot = mkdtempSync(join(tmpdir(), 'remotion-add-allowlist-'));
	const filePath = join(remotionRoot, 'Comp.tsx');
	try {
		writeFileSync(filePath, input);
		const sequenceNodePath = {
			absolutePath: filePath,
			nodePath: lineContainingToNodePath(input, '<Solid'),
			sequenceKeys: [],
			effectKeys: [],
			videoConfigValues: null,
		};

		for (const effectImportPath of [
			'data:text/javascript,export const evil = () => {}',
			'./local-effect',
			'third-party-effects',
		]) {
			const result = await addEffectHandler({
				...makeContext(remotionRoot, filePath),
				input: {
					wrapInHtmlInCanvas: null,
					fileName: filePath,
					sequenceNodePath,
					effectName: 'evil',
					effectImportPath,
					effectConfig: {},
					clientId: 'allowlist-test',
				},
			});
			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.reason).toBe(
					`Unsupported effect import "${effectImportPath}"`,
				);
			}

			expect(readFileSync(filePath, 'utf-8')).toBe(input);
		}
	} finally {
		rmSync(remotionRoot, {recursive: true, force: true});
	}
});

test('pasteEffectsHandler rejects non-built-in effect import paths', async () => {
	const remotionRoot = mkdtempSync(join(tmpdir(), 'remotion-paste-allowlist-'));
	const filePath = join(remotionRoot, 'Comp.tsx');
	try {
		writeFileSync(filePath, input);
		const targetSequenceNodePath = {
			absolutePath: filePath,
			nodePath: lineContainingToNodePath(input, '<Solid'),
			sequenceKeys: [],
			effectKeys: [],
			videoConfigValues: null,
		};

		for (const importPath of [
			'data:text/javascript,export const evil = () => {}',
			'./local-effect',
			'third-party-effects',
		]) {
			const result = await pasteEffectsHandler({
				...makeContext(remotionRoot, filePath),
				input: {
					targetFileName: filePath,
					targetSequenceNodePath,
					type: 'effects-additive',
					insertAtIndices: null,
					effects: [
						{
							callee: 'evil',
							importPath,
							params: {},
						},
					],
					clientId: 'allowlist-test',
				},
			});
			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.reason).toBe(`Unsupported effect import "${importPath}"`);
			}

			expect(readFileSync(filePath, 'utf-8')).toBe(input);
		}
	} finally {
		rmSync(remotionRoot, {recursive: true, force: true});
	}
});
