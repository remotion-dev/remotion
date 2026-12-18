import {expect, test} from 'bun:test';
import type {SequenceNodePath} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	type SequencePropUpdate,
	updateMultipleSequenceProps,
	updateSequenceProps,
} from '../codemods/update-sequence-props/update-sequence-props';
import {lineColumnToNodePath, lineContainingToNodePath} from './test-utils';

const nestedInput = `import React from 'react';
import {AbsoluteFill} from 'remotion';

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div style={{opacity: 0.5, scale: 2}} />
			<div />
		</AbsoluteFill>
	);
};
`;

test('updateSequenceProps should update a nested style property', async () => {
	const {output, oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input: nestedInput,
		nodePath: lineColumnToNodePath(nestedInput, 7),
		updates: [{key: 'style.opacity', value: 0.8, defaultValue: null}],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});
	const oldValueString = oldValueStrings[0];

	expect(oldValueString).toBe('0.5');
	expect(output).toContain('opacity: 0.8');
	expect(output).toContain('scale: 2');
});

test('updateSequenceProps should add a nested property to existing object', async () => {
	const {output, oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input: nestedInput,
		nodePath: lineColumnToNodePath(nestedInput, 7),
		updates: [{key: 'style.rotate', value: 45, defaultValue: null}],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});
	const oldValueString = oldValueStrings[0];

	expect(oldValueString).toBe('');
	expect(output).toContain('rotate: 45');
	// Existing properties should be preserved
	expect(output).toContain('opacity: 0.5');
	expect(output).toContain('scale: 2');
});

test('updateSequenceProps should create style attribute when it does not exist', async () => {
	const {output, oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input: nestedInput,
		nodePath: lineColumnToNodePath(nestedInput, 8),
		updates: [{key: 'style.opacity', value: 0.3, defaultValue: null}],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});
	const oldValueString = oldValueStrings[0];

	expect(oldValueString).toBe('');
	expect(output).toContain('style={{');
	expect(output).toContain('opacity: 0.3');
});

test('updateSequenceProps should remove nested property when value equals default', async () => {
	const {output, oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input: nestedInput,
		nodePath: lineColumnToNodePath(nestedInput, 7),
		updates: [{key: 'style.opacity', value: 1, defaultValue: 1}],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});
	const oldValueString = oldValueStrings[0];

	expect(oldValueString).toBe('0.5');
	expect(output).not.toContain('opacity');
	// Other properties should remain
	expect(output).toContain('scale: 2');
});

test('updateSequenceProps should remove entire style attribute when object becomes empty', async () => {
	// First remove scale, leaving only opacity
	const singlePropInput = `import React from 'react';

export const Example: React.FC = () => {
	return <div style={{opacity: 0.5}} />;
};
`;

	const {output, oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input: singlePropInput,
		nodePath: lineColumnToNodePath(singlePropInput, 4),
		updates: [{key: 'style.opacity', value: 1, defaultValue: 1}],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});
	const oldValueString = oldValueStrings[0];

	expect(oldValueString).toBe('0.5');
	expect(output).not.toContain('style');
});

test('updateSequenceProps should report default as oldValueString for missing nested property', async () => {
	const {oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input: nestedInput,
		nodePath: lineColumnToNodePath(nestedInput, 8),
		updates: [{key: 'style.opacity', value: 0.5, defaultValue: 1}],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});
	const oldValueString = oldValueStrings[0];

	expect(oldValueString).toBe('1');
});

const googleFontUpdate = (
	fontFamily: string,
	weight: string,
): SequencePropUpdate => ({
	key: 'style.fontFamily',
	value: fontFamily,
	defaultValue: null,
	googleFont: {
		fontFamily,
		importName: fontFamily,
		style: 'normal',
		weights: [weight],
		subsets: ['latin'],
	},
});

const selectGoogleFont = async (
	input: string,
	nodePath: SequenceNodePath,
	fontFamily: string,
) => {
	const {output} = await updateSequenceProps({
		input,
		nodePath,
		videoConfigValues: null,
		prettierConfigOverride: null,
		schema: NoReactInternals.sequenceSchema,
		updates: [googleFontUpdate(fontFamily, '400')],
	});
	return output;
};

test('switching two layers between Google Fonts leaves one call per used font and no comments', async () => {
	const input = `import {Interactive} from 'remotion';

export const Example = () => <>
	<Interactive.Div name="Text1" style={{fontSize: 40}}>Hello</Interactive.Div>
	<Interactive.Div name="Text2" style={{fontSize: 40}}>World</Interactive.Div>
</>;`;
	const first = lineContainingToNodePath(
		input,
		'<Interactive.Div name="Text1"',
	);
	const second = lineContainingToNodePath(
		input,
		'<Interactive.Div name="Text2"',
	);
	const roboto = await selectGoogleFont(input, first, 'Roboto');
	const both = await selectGoogleFont(roboto, second, 'Lobster');
	expect(both).toContain("loadRoboto('normal', {");
	expect(both).toContain("loadLobster('normal', {");
	expect(both).not.toContain('//');

	const shared = await selectGoogleFont(both, first, 'Lobster');
	expect(shared).not.toContain('Roboto');
	expect(shared.match(/loadLobster\(/g)).toHaveLength(1);
	expect(shared.match(/fontFamily: 'Lobster'/g)).toHaveLength(2);
});

test('batched font changes keep both requested weights and remove a superseded selection', async () => {
	const {output} = await updateMultipleSequenceProps({
		input: nestedInput,
		prettierConfigOverride: null,
		changes: [
			{
				nodePath: lineContainingToNodePath(nestedInput, '<div style'),
				updates: [
					googleFontUpdate('Lobster', '400'),
					googleFontUpdate('Roboto', '400'),
				],
				schema: NoReactInternals.sequenceSchema,
				videoConfigValues: null,
			},
			{
				nodePath: lineContainingToNodePath(nestedInput, '<div />'),
				updates: [googleFontUpdate('Roboto', '700')],
				schema: NoReactInternals.sequenceSchema,
				videoConfigValues: null,
			},
		],
	});
	expect(output.match(/fontFamily: 'Roboto'/g)).toHaveLength(2);
	expect(output.match(/loadFont as loadRoboto/g)).toHaveLength(1);
	expect(output.match(/loadRoboto\(/g)).toHaveLength(2);
	expect(output).toContain("weights: ['400']");
	expect(output).toContain("weights: ['700']");
	expect(output).not.toContain('Lobster');
});

test('a font change removes unused standalone loaders regardless of alias and preserves other imports', async () => {
	const input = `import './site.css';
import {loadFont} from '@remotion/google-fonts/Roboto';
// Keep the metadata import.
import {loadFont as custom, getInfo} from '@remotion/google-fonts/Lobster';

loadFont();
custom('italic', {weights: ['400'], subsets: ['latin']});
export const info = getInfo();
export const Example = () => <div style={{fontFamily: 'Roboto'}} />;`;
	const output = await selectGoogleFont(
		input,
		lineContainingToNodePath(input, '<div'),
		'Ubuntu',
	);
	expect(output).toContain("fontFamily: 'Ubuntu'");
	expect(output).not.toContain('Roboto');
	expect(output).not.toContain('loadFont();');
	expect(output).not.toContain('custom');
	expect(output.match(/Keep the metadata import/g)).toHaveLength(1);
	expect(output).toContain("import './site.css';");
	expect(output).toContain(
		"import {getInfo} from '@remotion/google-fonts/Lobster';",
	);
});

test('constant fallbacks and JSX font families keep all variants while unused fonts are removed', async () => {
	const input = `import {loadFont as open} from '@remotion/google-fonts/OpenSans';
import {loadFont as tiny} from '@remotion/google-fonts/Tiny5';
import {loadFont as unused} from '@remotion/google-fonts/Lobster';
open('normal');
open('italic');
tiny();
unused();
const fallback = 'Open Sans' as const;
const stack = \`Arial, "\${fallback}", sans-serif\`;
const face = 'TinyFive';
export const Example = () => <>
	<div style={{'fontFamily': stack}} />
	<svg><text fontFamily={face} /></svg>
	<span style={{fontFamily: 'Lobster Two'}} />
	<div style={{fontFamily: 'Lobster'}} />
</>;`;
	const output = await selectGoogleFont(
		input,
		lineContainingToNodePath(input, "<div style={{fontFamily: 'Lobster'"),
		'Ubuntu',
	);
	expect(output).toContain("open('normal');");
	expect(output).toContain("open('italic');");
	expect(output).toContain('tiny();');
	expect(output).toContain("fontFamily: 'Lobster Two'");
	expect(output).not.toContain('@remotion/google-fonts/Lobster');
	expect(output).not.toContain('unused');
});

test.each([
	['const {fontFamily} = loadRoboto();', 'fontFamily'],
	['const {fontFamily: face} = loadRoboto();', 'fontFamily: face'],
	['const font = loadRoboto();', 'fontFamily: font.fontFamily'],
	['const face = loadRoboto().fontFamily;', 'fontFamily: face'],
])(
	'a family from %s keeps its variants and allows cleanup of other fonts',
	async (declaration, style) => {
		const input = `import {loadFont as loadRoboto} from '@remotion/google-fonts/Roboto';
import {loadFont as loadLobster} from '@remotion/google-fonts/Lobster';
${declaration}
loadRoboto('italic');
loadLobster();
export const Example = () => <>
	<h1 style={{${style}}} />
	<div style={{fontFamily: 'Lobster'}} />
</>;`;
		const output = await selectGoogleFont(
			input,
			lineContainingToNodePath(input, '<div'),
			'Ubuntu',
		);
		expect(output).toContain("fontFamily: 'Ubuntu'");
		expect(output).toContain(declaration);
		expect(output).toContain("loadRoboto('italic');");
		expect(output).not.toContain('Lobster');
	},
);

test('switching fonts keeps the component comment and drops an import shadowed by a parameter', async () => {
	const input = `import {loadFont} from '@remotion/google-fonts/Roboto';
loadFont();

// The heading goes here.
export const Example = () => <div style={{fontFamily: 'Roboto'}} />;
export const run = (loadFont) => loadFont();
export const call = ({loadFont}) => loadFont();
export const later = (loader) => loader.loadFont();`;
	const output = await selectGoogleFont(
		input,
		lineContainingToNodePath(input, '<div'),
		'Ubuntu',
	);
	expect(output).toContain("loadUbuntu('normal'");
	expect(output).toContain('// The heading goes here.\nexport const Example');
	expect(output).toContain('export const run = (loadFont) => loadFont();');
	expect(output).toContain(
		'export const later = (loader) => loader.loadFont();',
	);
	expect(output).not.toContain('Roboto');
});

test.each([
	`const family = 'Arial';
export const Title = ({family}) => <span style={{fontFamily: family}} />;`,
	`export function Title({loadFont}) {
	const {fontFamily} = loadFont();
	return <span style={{fontFamily}} />;
}`,
	`import {family} from './theme';
export function Title({small}) {
	if (small) {
		const family = 'Arial';
		return <span style={{fontFamily: family}} />;
	}
	return <span style={{fontFamily: family}} />;
}`,
])('a shadowed family name cannot hide a font used in %s', async (usage) => {
	const input = `import {loadFont} from '@remotion/google-fonts/Roboto';
loadFont();
${usage}
export const Example = () => <div style={{fontFamily: 'Roboto'}} />;`;
	const output = await selectGoogleFont(
		input,
		lineContainingToNodePath(input, '<div'),
		'Ubuntu',
	);
	expect(output).toContain("fontFamily: 'Ubuntu'");
	expect(output).toContain('@remotion/google-fonts/Roboto');
	expect(output).toContain('loadFont();');
});

test.each([
	'const Heading = styled.h1`font-family: Roboto;`;',
	"const css = '.title { font-family: Roboto; }';",
	"element.style.setProperty('font-family', 'Roboto');",
	"document.fonts.load('16px Roboto');",
	`const Label = () => <h1 className="font-['Roboto']" />;`,
	'const Label = () => <Title family="Roboto" />;',
	`import {fontFamily as face} from '@remotion/google-fonts/Roboto';
const Label = () => <Title face={face} />;`,
	`import {getInfo} from '@remotion/google-fonts/Roboto';
const Label = () => <Title face={getInfo().fontFamily} />;`,
	'const Label = () => <Title>Roboto</Title>;',
	'const family = `Roboto`;',
])(
	'preserves a Google Font referenced outside fontFamily in %s',
	async (usage) => {
		const input = `import {loadFont} from '@remotion/google-fonts/Roboto';
loadFont();
${usage}
export const Example = () => <div style={{fontFamily: 'Roboto'}} />;`;
		const output = await selectGoogleFont(
			input,
			lineContainingToNodePath(input, '<div'),
			'Ubuntu',
		);
		expect(output).toContain("fontFamily: 'Ubuntu'");
		expect(output).toContain('loadFont();');
	},
);

test('removing adjacent font calls preserves notes and spacing around the next component', async () => {
	const input = `import {loadFont as a} from '@remotion/google-fonts/Roboto';
import {loadFont as b} from '@remotion/google-fonts/Lobster';

a();
// Load the title font
b(); // trailing note

// Main component
export const Example = () => <div style={{fontFamily: 'Roboto'}} />;`;
	const output = await selectGoogleFont(
		input,
		lineContainingToNodePath(input, '<div'),
		'Ubuntu',
	);
	expect(output).toContain(
		"from '@remotion/google-fonts/Ubuntu';\n\n// Load the title font\n// trailing note\n\nloadUbuntu(",
	);
	expect(output).toContain('// Main component\nexport const Example');
	expect(output).not.toContain('Roboto');
	expect(output).not.toContain('Lobster');
});

test('font cleanup keeps used results, nested calls, and potentially effectful arguments', async () => {
	const input = `import {loadFont as load} from '@remotion/google-fonts/Roboto';
load('normal');
export const result = load();
export const later = () => load('italic');
load(getStyle());
load('normal', {weights: [getWeight()]});
load('normal', {[getKey()]: true});
export const Example = () => <div style={{fontFamily: 'Roboto'}} />;`;
	const output = await selectGoogleFont(
		input,
		lineContainingToNodePath(input, '<div'),
		'Ubuntu',
	);
	expect(output).not.toContain("load('normal');");
	expect(output).toContain('loadFont as load');
	expect(output).toContain('export const result = load();');
	expect(output).toContain("export const later = () => load('italic');");
	expect(output).toContain('load(getStyle());');
	expect(output).toContain("load('normal', {weights: [getWeight()]});");
	expect(output).toContain("load('normal', {[getKey()]: true});");
});

test('updateSequenceProps should insert Google Font source loading code', async () => {
	const {output, oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input: nestedInput,
		nodePath: lineColumnToNodePath(nestedInput, 7),
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Roboto',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Roboto',
					importName: 'Roboto',
					style: 'normal',
					weights: ['400', '700', '800'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(oldValueStrings[0]).toBe('');
	expect(output).toContain(
		"import {loadFont as loadRoboto} from '@remotion/google-fonts/Roboto';",
	);
	expect(output).toContain("loadRoboto('normal', {");
	expect(output).toContain("weights: ['400', '700', '800']");
	expect(output).toContain("subsets: ['latin']");
	expect(output).toContain("fontFamily: 'Roboto'");
});

test('updateSequenceProps should add a separate import if Google Font namespace import exists', async () => {
	const input = `import React from 'react';
import {AbsoluteFill} from 'remotion';
import * as Roboto from '@remotion/google-fonts/Roboto';

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div />
		</AbsoluteFill>
	);
};
`;
	const {output} = await updateSequenceProps({
		videoConfigValues: null,
		input,
		nodePath: lineColumnToNodePath(input, 8),
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Roboto',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Roboto',
					importName: 'Roboto',
					style: 'normal',
					weights: ['400', '700', '800'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(output).toContain(
		"import * as Roboto from '@remotion/google-fonts/Roboto';",
	);
	expect(output).toContain(
		"import {loadFont as loadRoboto} from '@remotion/google-fonts/Roboto';",
	);
	expect(output).toContain("loadRoboto('normal', {");
});

test('updateSequenceProps should reuse existing Google Font import and call', async () => {
	const input = `import React from 'react';
import {AbsoluteFill} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Roboto';

loadFont('normal', {
	weights: ['400', '700', '800'],
	subsets: ['latin'],
});

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div />
		</AbsoluteFill>
	);
};
`;
	const {output} = await updateSequenceProps({
		videoConfigValues: null,
		input,
		nodePath: lineColumnToNodePath(input, 12),
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Roboto',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Roboto',
					importName: 'Roboto',
					style: 'normal',
					weights: ['400', '700', '800'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(output.match(/from '@remotion\/google-fonts\/Roboto'/g)?.length).toBe(
		1,
	);
	expect(output.match(/loadFont\('normal'/g)?.length).toBe(1);
	expect(output).toContain("fontFamily: 'Roboto'");
});

test('updateSequenceProps should insert matching load call if existing call has different arguments', async () => {
	const input = `import React from 'react';
import {AbsoluteFill} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Roboto';

loadFont('italic', {
	weights: ['400'],
	subsets: ['latin'],
});

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div />
		</AbsoluteFill>
	);
};
`;
	const {output} = await updateSequenceProps({
		videoConfigValues: null,
		input,
		nodePath: lineColumnToNodePath(input, 13),
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Roboto',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Roboto',
					importName: 'Roboto',
					style: 'normal',
					weights: ['400', '700', '800'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(output.match(/loadFont\('/g)?.length).toBe(2);
	expect(output).toContain("loadFont('italic', {");
	expect(output).toContain("loadFont('normal', {");
	expect(output).toContain("weights: ['400', '700', '800']");
});

test('updateSequenceProps should keep node paths stable after inserting Google Font loading code', async () => {
	const nodePath = lineColumnToNodePath(nestedInput, 7);
	const first = await updateSequenceProps({
		videoConfigValues: null,
		input: nestedInput,
		nodePath,
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Roboto',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Roboto',
					importName: 'Roboto',
					style: 'normal',
					weights: ['400', '700', '800'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	const second = await updateSequenceProps({
		videoConfigValues: null,
		input: first.output,
		nodePath,
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Ubuntu',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Ubuntu',
					importName: 'Ubuntu',
					style: 'normal',
					weights: ['400', '700'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(second.oldValueStrings[0]).toBe("'Roboto'");
	expect(second.output).toContain("fontFamily: 'Ubuntu'");
	expect(second.output).toContain(
		"import {loadFont as loadUbuntu} from '@remotion/google-fonts/Ubuntu';",
	);
	expect(second.output).not.toContain('@remotion/google-fonts/Roboto');
	expect(second.output).not.toContain('loadRoboto(');
});

test('updateSequenceProps should clear a nested prop with an undefined default', async () => {
	const input = `import React from 'react';
import {AbsoluteFill} from 'remotion';
import {loadFont} from '@remotion/google-fonts/Roboto';

loadFont();

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div style={{fontFamily: 'Roboto', color: 'red'}} />
		</AbsoluteFill>
	);
};
`;

	const {output, oldValueStrings} = await updateSequenceProps({
		videoConfigValues: null,
		input,
		nodePath: lineContainingToNodePath(input, '<div'),
		updates: [
			{
				key: 'style.fontFamily',
				value: undefined,
				defaultValue: null,
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(oldValueStrings[0]).toBe("'Roboto'");
	expect(output).not.toContain('fontFamily');
	expect(output).not.toContain('loadFont');
	expect(output).not.toContain('@remotion/google-fonts/Roboto');
	expect(output).toContain("color: 'red'");
});

test('updateSequenceProps should keep a font used through a local constant', async () => {
	const input = `import React from 'react';
import {AbsoluteFill} from 'remotion';
import {loadFont as loadRoboto} from '@remotion/google-fonts/Roboto';

loadRoboto('normal', {
	weights: ['400', '700', '800'],
	subsets: ['latin'],
});

const titleFont = 'Roboto';
const titleStyle: React.CSSProperties = {
	fontFamily: titleFont,
};

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div style={titleStyle} />
			<div style={{fontFamily: 'Roboto'}} />
		</AbsoluteFill>
	);
};
`;

	const {output} = await updateSequenceProps({
		videoConfigValues: null,
		input,
		nodePath: lineContainingToNodePath(
			input,
			"<div style={{fontFamily: 'Roboto'}}",
		),
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Ubuntu',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Ubuntu',
					importName: 'Ubuntu',
					style: 'normal',
					weights: ['400', '700'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(output).toContain('@remotion/google-fonts/Roboto');
	expect(output).toContain('loadRoboto(');
	expect(output).toContain('style={titleStyle}');
	expect(output).toContain("fontFamily: 'Ubuntu'");
	expect(output).toContain('@remotion/google-fonts/Ubuntu');
	expect(output).toContain('loadUbuntu(');
});

test('updateSequenceProps should keep Google Font loading code if the font is still used', async () => {
	const input = `import React from 'react';
import {AbsoluteFill} from 'remotion';
import {loadFont as loadRoboto} from '@remotion/google-fonts/Roboto';

loadRoboto('normal', {
	weights: ['400', '700', '800'],
	subsets: ['latin'],
});

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div style={{fontFamily: 'Roboto'}} />
			<div style={{fontFamily: 'Roboto'}} />
		</AbsoluteFill>
	);
};
`;

	const {output} = await updateSequenceProps({
		videoConfigValues: null,
		input,
		nodePath: lineColumnToNodePath(input, 14),
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Ubuntu',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Ubuntu',
					importName: 'Ubuntu',
					style: 'normal',
					weights: ['400', '700'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(output).toContain('@remotion/google-fonts/Roboto');
	expect(output).toContain('loadRoboto(');
	expect(output).toContain('@remotion/google-fonts/Ubuntu');
	expect(output).toContain('loadUbuntu(');
});

test('updateSequenceProps should avoid Google Font import alias collisions', async () => {
	const input = `import React from 'react';
import {AbsoluteFill} from 'remotion';

const loadRoboto = () => null;

export const Example: React.FC = () => {
	return (
		<AbsoluteFill>
			<div />
		</AbsoluteFill>
	);
};
`;
	const {output} = await updateSequenceProps({
		videoConfigValues: null,
		input,
		nodePath: lineColumnToNodePath(input, 9),
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Roboto',
				defaultValue: null,
				googleFont: {
					fontFamily: 'Roboto',
					importName: 'Roboto',
					style: 'normal',
					weights: ['400', '700', '800'],
					subsets: ['latin'],
				},
			},
		],
		schema: NoReactInternals.sequenceSchema,
		prettierConfigOverride: null,
	});

	expect(output).toContain(
		"import {loadFont as loadRoboto2} from '@remotion/google-fonts/Roboto';",
	);
	expect(output).toContain("loadRoboto2('normal', {");
	expect(output).toContain('const loadRoboto = () => null;');
});
