import {expect, test} from 'bun:test';
import {addEffect as addProjectEffect} from '../add-effect';
import {applyCodemodChanges} from '../codemod-project';
import {addEffect, pasteEffects} from '../effect-operations';
import {lineColumnToNodePath} from './node-path-test-utils';

const buildInput = (jsx: string) => `import {Solid} from 'remotion';

export const Comp = () => {
\treturn ${jsx};
};
`;

test('addEffect adds an effects prop and import', () => {
	const input = buildInput('<Solid width={100} height={100} />');
	const {output, effectLabel, nodeLabel} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 4),
		effectName: 'brightness',
		effectImportPath: '@remotion/effects/brightness',
		effectConfig: {amount: 1.2},
	});

	expect(effectLabel).toBe('brightness()');
	expect(nodeLabel).toBe('<Solid>');
	expect(output).toContain(
		"import {brightness} from '@remotion/effects/brightness';",
	);
	expect(output).not.toContain(
		"import {Solid} from 'remotion';\n\nimport {brightness} from '@remotion/effects/brightness';",
	);
	expect(output).toContain('effects={[');
	expect(output).toContain('brightness({');
	expect(output).toContain('amount: 1.2');
});

test('addEffect appends to an existing effects array', () => {
	const input = `import {Solid} from 'remotion';
import {tint} from '@remotion/effects/tint';

export const Comp = () => {
\treturn <Solid width={100} height={100} effects={[tint({color: "red"})]} />;
};
`;
	const {output} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 5),
		effectName: 'contrast',
		effectImportPath: '@remotion/effects/contrast',
		effectConfig: {amount: 0.8},
	});

	expect(output).toContain(
		"import {contrast} from '@remotion/effects/contrast';",
	);
	expect(output).toContain('tint({');
	expect(output).toContain('contrast({');
	expect(output).toContain('amount: 0.8');
});

test('addEffect aliases imports when the effect name is already bound', () => {
	const input = `import {Solid} from 'remotion';

const brightness = 1;

export const Comp = () => {
\treturn <Solid width={100} height={100} />;
};
`;
	const {output} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 6),
		effectName: 'brightness',
		effectImportPath: '@remotion/effects/brightness',
		effectConfig: {amount: 0.5},
	});

	expect(output).toContain(
		"import {brightness as brightnessEffect} from '@remotion/effects/brightness';",
	);
	expect(output).toContain('brightnessEffect({');
});

test('addEffect keeps nodePath stable when a new import gets inserted', () => {
	const input = buildInput('<Solid width={100} height={100} />');
	const nodePath = lineColumnToNodePath(input, 4);
	const firstPass = addEffect({
		input,
		sequenceNodePath: nodePath,
		effectName: 'brightness',
		effectImportPath: '@remotion/effects/brightness',
		effectConfig: {amount: 0.5},
	});

	const secondPass = addEffect({
		input: firstPass.output,
		sequenceNodePath: nodePath,
		effectName: 'contrast',
		effectImportPath: '@remotion/effects/contrast',
		effectConfig: {amount: 1.2},
	});

	expect(secondPass.output).toContain('brightness({');
	expect(secondPass.output).toContain('contrast({');
	expect(secondPass.output).toContain(
		"import {brightness} from '@remotion/effects/brightness';",
	);
	expect(secondPass.output).toContain(
		"import {contrast} from '@remotion/effects/contrast';",
	);
});

test('addEffect accepts relative project effect imports', () => {
	const input = buildInput('<Solid width={100} height={100} />');
	const {output, effectLabel} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 4),
		effectName: 'vignette',
		effectImportPath: './effects/vignette',
		effectConfig: {strength: 0.4},
	});

	expect(effectLabel).toBe('vignette()');
	expect(output).toContain("import {vignette} from './effects/vignette';");
	expect(output).toContain('vignette({');
	expect(output).toContain('strength: 0.4');
});

test('addEffect accepts external package effect imports', () => {
	const input = buildInput('<Solid width={100} height={100} />');
	const {output: scopedOutput} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 4),
		effectName: 'glow',
		effectImportPath: '@acme/effects/glow',
		effectConfig: {intensity: 1},
	});

	expect(scopedOutput).toContain("import {glow} from '@acme/effects/glow';");
	expect(scopedOutput).toContain('glow({');

	const {output: bareOutput} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 4),
		effectName: 'grain',
		effectImportPath: 'third-party-effect',
		effectConfig: {},
	});

	expect(bareOutput).toContain("import {grain} from 'third-party-effect';");
	expect(bareOutput).toContain('grain({');
});

test('addEffect reuses an existing relative effect import', () => {
	const input = `import {Solid} from 'remotion';
import {vignette} from './effects/vignette';

export const Comp = () => {
\treturn <Solid width={100} height={100} />;
};
`;
	const {output} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 5),
		effectName: 'vignette',
		effectImportPath: './effects/vignette',
		effectConfig: {strength: 0.5},
	});

	expect(
		output.match(/import \{vignette\} from '\.\/effects\/vignette';/g)?.length,
	).toBe(1);
	expect(output.match(/vignette\(/g)?.length).toBe(1);
});

test('addEffect aliases an external effect import when shadowed locally', () => {
	const input = `import {Solid} from 'remotion';

export const Comp = () => {
\tconst vignette = 0.5;
\treturn <Solid width={100} height={100} style={{opacity: vignette}} />;
};
`;
	const {output} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 5),
		effectName: 'vignette',
		effectImportPath: '../shared/vignette',
		effectConfig: {strength: 0.5},
	});

	expect(output).toContain(
		"import {vignette as vignetteEffect} from '../shared/vignette';",
	);
	expect(output).toContain('effects={[vignetteEffect({');
});

test('addEffect rejects empty or whitespace-only effect import paths', () => {
	const input = buildInput('<Solid width={100} height={100} />');

	for (const effectImportPath of ['', '   ']) {
		expect(() =>
			addEffect({
				input,
				sequenceNodePath: lineColumnToNodePath(input, 4),
				effectName: 'vignette',
				effectImportPath,
				effectConfig: {},
			}),
		).toThrow(/Invalid effect import/);
	}
});

test('public addEffect accepts external and relative effect imports', () => {
	const filePath = '/project/src/Comp.tsx';
	const input = buildInput('<Solid width={100} height={100} />');
	const project = {rootDir: '/project', files: {[filePath]: input}};
	const result = addProjectEffect({
		project,
		node: {filePath, nodePath: lineColumnToNodePath(input, 4)},
		importName: 'vignette',
		importPath: './effects/vignette',
		props: {strength: 0.4},
		wrapInHtmlInCanvas: null,
	});
	const next = applyCodemodChanges(project, result.changes);

	expect(next.files[filePath]).toContain(
		"import {vignette} from './effects/vignette';",
	);
	expect(next.files[filePath]).toContain('vignette({');
	expect(result.insertedEffect.effectIndex).toBe(0);
});

test('pasteEffects accepts external and relative effect imports', () => {
	const input = buildInput('<Solid width={100} height={100} />');
	const {output} = pasteEffects({
		input,
		targetSequenceNodePath: lineColumnToNodePath(input, 4),
		type: 'effects-additive',
		effects: [
			{
				callee: 'vignette',
				importPath: './effects/vignette',
				params: {strength: {type: 'static', value: 0.4}},
			},
		],
		insertAtIndices: null,
	});

	expect(output).toContain("import {vignette} from './effects/vignette';");
	expect(output).toContain('vignette({');
});

test('addEffect does not duplicate an existing effect import', () => {
	const input = `import {Solid} from 'remotion';
import {brightness} from '@remotion/effects/brightness';

export const Comp = () => {
\treturn <Solid width={100} height={100} />;
};
`;
	const {output} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 5),
		effectName: 'brightness',
		effectImportPath: '@remotion/effects/brightness',
		effectConfig: {amount: 1.2},
	});

	expect(
		output.match(
			/import \{brightness\} from '@remotion\/effects\/brightness';/g,
		)?.length,
	).toBe(1);
	expect(output.match(/brightness\(/g)?.length).toBe(1);
});

test('addEffect aliases the import when a local variable shadows the effect name', () => {
	const input = `import {Solid} from 'remotion';

export const Layers = () => {
\tconst blur = 100;
\treturn <Solid width={blur} height={blur} />;
};
`;
	const {output} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 5),
		effectName: 'blur',
		effectImportPath: '@remotion/effects/blur',
		effectConfig: {radius: 40},
	});

	expect(output).toContain(
		"import {blur as blurEffect} from '@remotion/effects/blur';",
	);
	expect(output).toContain('effects={[blurEffect({');
	expect(output).toContain('width={blur}');
});

test('addEffect does not reuse an effect import that a local variable shadows', () => {
	const input = `import {Solid} from 'remotion';
import {blur} from '@remotion/effects/blur';

export const Layers = () => {
\tconst blur = 100;
\treturn <Solid width={blur} height={blur} />;
};
`;
	const {output} = addEffect({
		input,
		sequenceNodePath: lineColumnToNodePath(input, 6),
		effectName: 'blur',
		effectImportPath: '@remotion/effects/blur',
		effectConfig: {radius: 40},
	});

	expect(output).toContain(
		"import {blur, blur as blurEffect} from '@remotion/effects/blur';",
	);
	expect(output).toContain('effects={[blurEffect({');
});

test('pasteEffects aliases the import when a local variable shadows the effect name', () => {
	const input = `import {Solid} from 'remotion';

export const Layers = () => {
\tconst blur = 100;
\treturn <Solid width={blur} height={blur} />;
};
`;
	const {output} = pasteEffects({
		input,
		targetSequenceNodePath: lineColumnToNodePath(input, 5),
		type: 'effects-additive',
		effects: [
			{
				callee: 'blur',
				importPath: '@remotion/effects/blur',
				params: {radius: {type: 'static', value: 12}},
			},
			{
				callee: 'blur',
				importPath: '@remotion/effects/blur',
				params: {radius: {type: 'static', value: 24}},
			},
		],
		insertAtIndices: null,
	});

	expect(
		output.match(
			/import \{blur as blurEffect\} from '@remotion\/effects\/blur';/g,
		)?.length,
	).toBe(1);
	expect(output.match(/blurEffect\(\{/g)?.length).toBe(2);
});
