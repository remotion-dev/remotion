import {expect, test} from 'bun:test';
import {
	StudioProtocolInternals,
	type MakeDragDataInput,
} from '@remotion/studio-protocol';
import {makeCompositionDragData} from '../components/composition-drag-data';
import {
	getEffectDragData,
	hasEffectDragType,
} from '../components/effect-drag-and-drop';

const makeDataTransfer = (constructed: {
	readonly mimeType: string;
	readonly payload: string;
}): DataTransfer => {
	return {
		types: [constructed.mimeType],
		getData: (type: string) =>
			type === constructed.mimeType ? constructed.payload : '',
	} as unknown as DataTransfer;
};

test('detects and parses effect drags', () => {
	const effect = StudioProtocolInternals.makeDragData({
		type: 'effect',
		name: 'Opacity',
		importPath: '@remotion/effects',
		config: {},
	});
	const dataTransfer = makeDataTransfer(effect);

	expect(hasEffectDragType(dataTransfer)).toBe(true);
	expect(getEffectDragData(dataTransfer)).toEqual(effect.data);
});

const nonEffectInputs: MakeDragDataInput[] = [
	{
		type: 'asset',
		assetPath: 'image.png',
		width: null,
		height: null,
		durationInSeconds: null,
	},
	{
		type: 'component',
		supportsTiming: true,
		componentName: 'Circle',
		importName: 'Circle',
		importPath: '@remotion/shapes',
		props: [],
	},
	{
		type: 'element',
		dependencies: [],
		dimensions: null,
		displayName: 'Element',
		durationInFrames: 30,
		slug: 'element',
		sourceCode: 'export const Element = () => null;',
	},
	{type: 'sfx', name: 'SFX', url: 'https://remotion.media/sfx.wav'},
];

for (const input of nonEffectInputs) {
	test(`does not treat ${input.type} drags as effect drags`, () => {
		expect(
			hasEffectDragType(
				makeDataTransfer(StudioProtocolInternals.makeDragData(input)),
			),
		).toBe(false);
	});
}

test('does not treat composition drags as effect drags', () => {
	const composition = makeCompositionDragData({
		compositionFile: null,
		supportsTiming: false,
		supportsLayout: false,
		compositionId: 'Comp',
		width: null,
		height: null,
		durationInFrames: null,
	});

	expect(hasEffectDragType(makeDataTransfer(composition))).toBe(false);
});

test('does not treat remote asset imports as effect drags', () => {
	expect(
		hasEffectDragType({
			types: ['text/uri-list', 'text/plain'],
		} as unknown as DataTransfer),
	).toBe(false);
});
