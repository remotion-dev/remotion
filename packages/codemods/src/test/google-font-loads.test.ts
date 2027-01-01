import {expect, test} from 'bun:test';
import {
	addGoogleFontLoad,
	applyCodemodChanges,
	getGoogleFontLoads,
	getNodes,
	removeUnusedGoogleFontLoads,
	updateNodeProps,
} from '../index';

const filePath = 'src/Video.tsx';
const font = {
	importName: 'OpenSans',
	style: 'normal',
	weights: ['400', '700'],
	subsets: ['latin'],
};

test('adds a load independently, reuses it during a prop edit, then removes only unused loads', () => {
	const source = `'use client';
import {loadFont as title} from '@remotion/google-fonts/OpenSans';
import {loadFont as body, getInfo} from '@remotion/google-fonts/Roboto';

body();

for (const title of localFonts) title();

// Keep this comment and formatting.
export const Video  = () => <div style={{fontFamily: 'Roboto'}} />;`;
	const project = {rootDir: '/demo', files: {[filePath]: source}};
	const [node] = getNodes({project, filePath});
	const added = addGoogleFontLoad({
		project,
		filePath: '/demo/src/Video.tsx',
		...font,
		prettierConfigOverride: null,
	});
	const loaded = applyCodemodChanges(project, added.changes);
	expect(project.files[filePath]).toBe(source);
	expect(loaded.files[filePath]).toContain("title('normal'");
	expect(loaded.files[filePath]).toContain('body();');
	expect(loaded.files[filePath]).toContain("fontFamily: 'Roboto'");
	expect(getGoogleFontLoads({project: loaded, filePath})).toEqual([
		{
			...font,
			filePath,
			localName: 'title',
			location: {line: 5, column: 0},
			isStandalone: true,
		},
		{
			filePath,
			importName: 'Roboto',
			localName: 'body',
			style: null,
			weights: null,
			subsets: null,
			location: expect.any(Object),
			isStandalone: true,
		},
	]);
	expect(
		addGoogleFontLoad({
			project: loaded,
			filePath,
			...font,
			prettierConfigOverride: null,
		}).changes,
	).toEqual([]);

	const cleaned = applyCodemodChanges(
		loaded,
		removeUnusedGoogleFontLoads({project: loaded, filePath}).changes,
	);
	expect(cleaned.files[filePath]).toContain('body();');
	expect(cleaned.files[filePath]).not.toContain('OpenSans');
	expect(
		removeUnusedGoogleFontLoads({project: cleaned, filePath}).changes,
	).toEqual([]);

	const edited = updateNodeProps({
		project: loaded,
		node,
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Open Sans',
				defaultValue: null,
				googleFont: {...font, fontFamily: 'Open Sans'},
			},
		],
	});
	const updated = applyCodemodChanges(loaded, edited.changes);
	expect(updated.files[filePath]).toContain(
		"import {getInfo} from '@remotion/google-fonts/Roboto'",
	);
	expect(updated.files[filePath]).toContain(
		'// Keep this comment and formatting.\nexport const Video  = () => <div',
	);
	expect(updated.files[filePath]).toContain("fontFamily: 'Open Sans'");
	expect(
		getGoogleFontLoads({project: updated, filePath}).map(
			(load) => load.localName,
		),
	).toEqual(['title']);
});

test('reads real calls including consumed results and nested calls, and leaves their bindings intact', () => {
	const source = `import {loadFont as face} from '@remotion/google-fonts/OpenSans';
import {loadFont as other} from 'other-library';
import {loadFont as unused} from '@remotion/google-fonts/Roboto';

const {fontFamily} = face('normal' as const, {'weights': ['400', '700'], subsets: ['latin']} as const);
const later = () => face(style, {weights: ['400'], ...options});
const shadow = (face) => face();
if (useLocalFont) {
	const face = getLocalLoader();
	face();
}
other();
`;
	const project = {rootDir: '/', files: {[filePath]: source}};
	expect(getGoogleFontLoads({project, filePath})).toMatchObject([
		{...font, isStandalone: false},
		{
			importName: 'OpenSans',
			style: null,
			weights: null,
			subsets: null,
			isStandalone: false,
		},
	]);
	expect(
		addGoogleFontLoad({
			project,
			filePath,
			...font,
			prettierConfigOverride: null,
		}).changes,
	).toEqual([]);
	expect(removeUnusedGoogleFontLoads({project, filePath}).changes).toEqual([]);
});

test.each([
	['const {fontFamily} = face();', true],
	["face('normal');", true],
	["face('normal', {weights: ['400', '700']});", true],
	[
		"face('normal', {weights: ['700', '500', '400'], subsets: ['latin', 'greek']});",
		true,
	],
	["face('italic');", false],
	["face('normal', {weights: ['400']});", false],
	["face('normal', {subsets: ['greek']});", false],
	['face(style);', false],
	["face('normal', {weights: selected});", false],
	["face('normal', {...options});", false],
	["face('normal', {document: other});", false],
	['const later = () => face();', false],
] as const)(
	'reuses %s only when it covers the requested font',
	(call, reuse) => {
		const source = `import {loadFont as face} from '@remotion/google-fonts/OpenSans';
${call}`;
		const project = {rootDir: '/', files: {[filePath]: source}};
		const {changes} = addGoogleFontLoad({
			project,
			filePath,
			...font,
			prettierConfigOverride: null,
		});
		expect(changes).toHaveLength(reuse ? 0 : 1);
	},
);

test('adds a new import without colliding with a binding and preserves a dynamic family on cleanup', () => {
	const source = `'use client';

// @ts-ignore
const loadOpenSans = 42;
export const Video = ({family}) => <p style={{fontFamily: family}} />;`;
	const project = {rootDir: '/', files: {[filePath]: source}};
	const added = addGoogleFontLoad({
		project,
		filePath,
		...font,
		prettierConfigOverride: null,
	});
	const next = applyCodemodChanges(project, added.changes);
	expect(next.files[filePath]).toStartWith(
		"'use client';\nimport { loadFont as loadOpenSans2 } from '@remotion/google-fonts/OpenSans';",
	);
	expect(next.files[filePath]).toContain("loadOpenSans2('normal'");
	expect(next.files[filePath]).toContain(
		'// @ts-ignore\nconst loadOpenSans = 42;',
	);
	expect(
		removeUnusedGoogleFontLoads({project: next, filePath}).changes,
	).toEqual([]);
});

test.each([
	{importName: '../OtherModule'},
	{style: ''},
	{weights: []},
	{subsets: ['']},
])('rejects invalid font selections %j without editing source', (invalid) => {
	const project = {
		rootDir: '/',
		files: {[filePath]: 'export const title = "Example";'},
	};
	expect(() =>
		addGoogleFontLoad({
			project,
			filePath,
			...font,
			...invalid,
			prettierConfigOverride: null,
		}),
	).toThrow(/Google Font/);
	expect(project.files[filePath]).toBe('export const title = "Example";');
});

test.each(['', '(() => start())()', '[1, 2].forEach(log)', '/ok/.test("ok")'])(
	'adding and removing a standalone load preserves the module %j',
	(source) => {
		const project = {rootDir: '/', files: {[filePath]: source}};
		const added = addGoogleFontLoad({
			project,
			filePath,
			...font,
			prettierConfigOverride: null,
		});
		const loaded = applyCodemodChanges(project, added.changes);
		expect(getGoogleFontLoads({project: loaded, filePath})).toMatchObject([
			{...font, isStandalone: true},
		]);
		const cleaned = applyCodemodChanges(
			loaded,
			removeUnusedGoogleFontLoads({project: loaded, filePath}).changes,
		);
		expect(cleaned.files[filePath]).toBe(source);
	},
);

test.each([
	["const title = 'Hello'", ';'],
	['function title() {}', ''],
])(
	'cleanup preserves comments and the statement boundary after %s',
	(previous, separator) => {
		const source = `import {loadFont} from '@remotion/google-fonts/Roboto' /* Title */;
${previous}
loadFont()

// Print each title
;[title].forEach(log)`;
		const project = {rootDir: '/', files: {[filePath]: source}};
		const {changes} = removeUnusedGoogleFontLoads({project, filePath});
		expect(applyCodemodChanges(project, changes).files[filePath]).toBe(
			`/* Title */\n${previous}\n// Print each title\n${separator}[title].forEach(log)`,
		);
	},
);

test.each([
	'loadFont()',
	'type Title = string\nloadFont();',
	'const title = 1\nexport {title}\nloadFont();',
])('switching fonts keeps the same layer editable after %s', (load) => {
	const source = `'use client'
import {loadFont} from '@remotion/google-fonts/Roboto';
${load}
// Set up the layers
;[1, 2].forEach(log)
export const Video = () => <div style={{fontFamily: 'Roboto'}} />`;
	const project = {rootDir: '/', files: {[filePath]: source}};
	const [node] = getNodes({project, filePath});
	const {changes} = updateNodeProps({
		project,
		node,
		updates: [
			{
				key: 'style.fontFamily',
				value: 'Open Sans',
				defaultValue: null,
				googleFont: {...font, fontFamily: 'Open Sans'},
			},
		],
	});
	const updated = applyCodemodChanges(project, changes);
	expect(updated.files[filePath]).toContain("fontFamily: 'Open Sans'");
	expect(updated.files[filePath]).not.toContain('Roboto');
	expect(updated.files[filePath]).toContain('// Set up the layers');
	expect(getNodes({project: updated, filePath})[0].nodePath).toEqual(
		node.nodePath,
	);
});
