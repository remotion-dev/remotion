import {expect, test} from 'bun:test';
import * as z from 'zod/mini';
import {
	StudioProtocolInternals,
	type MakeComponentDragDataInput,
} from '../index';

const makeComponentDragData = (
	input: Omit<MakeComponentDragDataInput, 'type'>,
) => StudioProtocolInternals.makeDragData({type: 'component', ...input}).data;

const dimensionsSchema = z.object({
	width: z.number().check(z.positive()),
	height: z.number().check(z.positive()),
});

const parseComponentDragData = (payload: string) => {
	let dimensions: MakeComponentDragDataInput['dimensions'];

	try {
		const parsedDimensions = z.safeParse(
			dimensionsSchema,
			JSON.parse(payload)?.component?.dimensions,
		);

		if (parsedDimensions.success) {
			dimensions = parsedDimensions.data;
		}
	} catch {
		// The unified parser handles the malformed payload below.
	}

	const {mimeType} = StudioProtocolInternals.makeDragData({
		type: 'component',
		componentName: 'Test',
		dimensions,
		importName: 'Test',
		importPath: 'test',
		supportsTiming: false,
		props: [],
	});

	const parsed = StudioProtocolInternals.parseDragData({mimeType, payload});

	return parsed?.type === 'component' ? parsed.data : null;
};

test('parses component drag data', () => {
	expect(
		parseComponentDragData(
			JSON.stringify(
				makeComponentDragData({
					componentName: 'Circle',
					dimensions: {width: 200, height: 200},
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [
						{name: 'radius', value: 100},
						{name: 'fill', value: '#0b84ff'},
					],
				}),
			),
		),
	).toEqual({
		type: 'remotion-component',
		version: 1,
		component: {
			componentName: 'Circle',
			dimensions: {width: 200, height: 200},
			importName: 'Circle',
			importPath: '@remotion/shapes',
			supportsTiming: true,
			props: [
				{name: 'radius', value: 100},
				{name: 'fill', value: '#0b84ff'},
			],
		},
	});
});

test('parses component drag data without dimensions', () => {
	expect(
		parseComponentDragData(
			JSON.stringify(
				makeComponentDragData({
					componentName: 'Circle',
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [{name: 'radius', value: 100}],
				}),
			),
		),
	).toEqual({
		type: 'remotion-component',
		version: 1,
		component: {
			componentName: 'Circle',
			importName: 'Circle',
			importPath: '@remotion/shapes',
			supportsTiming: true,
			props: [{name: 'radius', value: 100}],
		},
	});
});

test('rejects invalid component drag data', () => {
	expect(parseComponentDragData('')).toBe(null);
	expect(parseComponentDragData('{')).toBe(null);
	expect(
		parseComponentDragData(
			JSON.stringify({
				type: 'remotion-component',
				version: 2,
				component: {
					componentName: 'Circle',
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [],
				},
			}),
		),
	).toBe(null);
	expect(
		parseComponentDragData(
			JSON.stringify({
				type: 'remotion-shape',
				version: 1,
				component: {
					componentName: 'Circle',
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [],
				},
			}),
		),
	).toBe(null);
	expect(
		parseComponentDragData(
			JSON.stringify({
				type: 'remotion-component',
				version: 1,
				component: {
					componentName: 'circle',
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [],
				},
			}),
		),
	).toBe(null);
	expect(
		parseComponentDragData(
			JSON.stringify({
				type: 'remotion-component',
				version: 1,
				component: {
					componentName: 'Circle',
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [{name: 'style', value: 'position: absolute'}],
				},
			}),
		),
	).toBe(null);
	expect(
		parseComponentDragData(
			JSON.stringify({
				type: 'remotion-component',
				version: 1,
				component: {
					componentName: 'Circle',
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [
						{name: 'radius', value: 100},
						{name: 'radius', value: 200},
					],
				},
			}),
		),
	).toBe(null);
	expect(
		parseComponentDragData(
			JSON.stringify({
				type: 'remotion-component',
				version: 1,
				component: {
					componentName: 'Circle',
					dimensions: {width: -100, height: 200},
					importName: 'Circle',
					importPath: '@remotion/shapes',
					supportsTiming: true,
					props: [],
				},
			}),
		),
	).toBe(null);
});
