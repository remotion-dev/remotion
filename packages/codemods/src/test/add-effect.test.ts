import {expect, test} from 'bun:test';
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

test('addEffect rejects non-Remotion effect imports', () => {
	const input = buildInput('<Solid width={100} height={100} />');

	expect(() =>
		addEffect({
			input,
			sequenceNodePath: lineColumnToNodePath(input, 4),
			effectName: 'brightness',
			effectImportPath: 'third-party-effect',
			effectConfig: {},
		}),
	).toThrow(/Unsupported effect import/);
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
