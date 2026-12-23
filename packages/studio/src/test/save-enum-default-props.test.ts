import {expect, test} from 'bun:test';
import {
	CodemodsInternals,
	setCompositionDefaultProps,
} from '@remotion/codemods';
import {NoReactInternals} from 'remotion/no-react';
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import {z} from 'zod';
import {serializeDefaultProps} from '../components/RenderQueue/actions';

const mode = z.enum(['a', 'b']);
const choice = z.discriminatedUnion('kind', [
	z.object({kind: z.literal('preset'), value: mode}),
	z.object({kind: z.literal('date'), value: z.date()}),
	z.object({kind: z.literal('custom'), value: z.object({label: z.string()})}),
]);

enum Mode {
	A = 'a',
	B = 'b',
}

const save = (input: string, field: z.ZodType, value: unknown) => {
	const schema = z.object({mode: field});
	const props = schema.parse({mode: value});
	const {defaultProps, enumPaths} = serializeDefaultProps({
		defaultProps: props,
		schema,
		zodTypes: null,
	});
	const result = setCompositionDefaultProps({
		project: {rootDir: '/', files: {'Root.tsx': input}},
		compositionId: 'Test',
		compositionFile: 'Root.tsx',
		defaultProps: JSON.parse(defaultProps),
		enumPaths,
	});
	const output = result.changes[0]?.nextContents;
	if (!output) throw new Error('Expected updated composition source');
	const read = CodemodsInternals.computeCanUpdateDefaultPropsFromContent(
		output,
		'Test',
		null,
	);
	if (!read.canUpdate) {
		throw new Error(read.reason);
	}

	expect(
		NoReactInternals.deserializeJSONWithSpecialTypes<typeof props>(
			JSON.stringify(read.currentDefaultProps),
			true,
		),
	).toStrictEqual(props);
	return output;
};

const source = `import {Composition} from 'remotion';
export const Root = () => <Composition id="Test" defaultProps={{mode: 'a' as const}} />;`;

test('saving a nullable enum writes plain null and keeps the field editable', () => {
	const field = mode.nullable();
	const output = save(source, field, null);
	expect(output).toMatch(/mode: null[,}]/);
	expect(save(output, field, 'b')).toContain("mode: 'b' as const");
});

test('unchecking null on a TypeScript string enum preserves the enum type', () => {
	const input = `import {Composition} from 'remotion';
import {z} from 'zod';
enum Mode {A = 'a', B = 'b'}
const schema = z.object({mode: z.enum(Mode).nullable()});
export const Root = () => <Composition id="Test" schema={schema} defaultProps={{mode: null}} />;`;
	const field = z.enum(Mode).nullable();
	const output = save(input, field, Mode.A);
	expect(output).toContain("mode: 'a' as Mode.A");
	expect(save(output, field, Mode.B)).toContain("mode: 'b' as Mode.B");

	const imported = input.replace(
		"enum Mode {A = 'a', B = 'b'}",
		"import {Mode} from './mode';",
	);
	expect(save(imported, field, Mode.A)).toContain(
		"mode: 'a' as Extract<typeof Mode[keyof typeof Mode], 'a'>",
	);
});

test('saving a required union with undefined retains the key', () => {
	const field = z.union([mode, z.undefined()]);
	const output = save(source, field, undefined);
	expect(output).toContain('mode: undefined');
	expect(save(output, field, 'b')).toContain("mode: 'b' as const");
});

test('saving an optional array item retains undefined and its siblings', () => {
	const field = z.array(mode.optional());
	const output = save(source, field, [undefined, 'b']);
	expect(output).toMatch(/mode: \[\s*undefined,\s*'b' as const/);
	expect(save(output, field, ['a', 'b'])).toContain("'a' as const");
});

test('an enum and a date can share a key across variants', () => {
	const date = new Date('2026-01-01');
	const output = save(source, choice, {kind: 'date', value: date});
	expect(output).toMatch(/value: new Date\(\s*'2026-01-01T00:00:00\.000Z'/);
});

test('an enum and an object can share a key in the same array of variants', () => {
	const output = save(source, z.array(choice), [
		{kind: 'preset', value: 'a'},
		{kind: 'custom', value: {label: 'hello'}},
	]);
	expect(output).toContain("value: 'a' as const");
	expect(output).toContain("label: 'hello'");
});

test('saving props of a schema with transform and readonly fields', () => {
	const schema = z.object({
		title: z.string(),
		slug: z.string().transform((s) => s.length),
		kind: mode.transform((m) => m.toUpperCase()),
		tags: z.array(mode).readonly(),
		fallback: mode.prefault('a'),
		required: mode.optional().nonoptional(),
		id: z.templateLiteral(['id-', z.number()]),
	});
	const {defaultProps, enumPaths} = serializeDefaultProps({
		defaultProps: {
			title: 'World',
			slug: 'abc',
			kind: 'b',
			tags: ['b'],
			fallback: 'b',
			required: 'b',
			id: 'id-2',
		},
		schema,
		zodTypes: null,
	});
	const input = `import {Composition} from 'remotion';
export const Root = () => <Composition id="Test" defaultProps={{title: 'Hello', slug: 'abc', kind: 'a' as const, tags: ['a' as const], fallback: 'a' as const, required: 'a' as const, id: 'id-1'}} />;`;
	const output = setCompositionDefaultProps({
		project: {rootDir: '/', files: {'Root.tsx': input}},
		compositionId: 'Test',
		compositionFile: 'Root.tsx',
		defaultProps: JSON.parse(defaultProps),
		enumPaths,
	}).changes[0]?.nextContents;
	expect(output).toContain("title: 'World'");
	expect(output).toContain("slug: 'abc'");
	expect(output).toContain("kind: 'b' as const");
	expect(output).toMatch(/tags: \[\s*'b' as const\s*\]/);
	expect(output).toContain("fallback: 'b' as const");
	expect(output).toContain("required: 'b' as const");
	expect(output).toContain("id: 'id-2'");
});

test('enum record keys leave object values editable', () => {
	const field = z.record(mode, z.object({label: z.string()}));
	const output = save(source, field, {
		a: {label: 'remotion-undefined:'},
		b: {label: 'second'},
	});
	expect(output).toContain("label: 'remotion-undefined:'");
	expect(output).toContain("label: 'second'");
});
