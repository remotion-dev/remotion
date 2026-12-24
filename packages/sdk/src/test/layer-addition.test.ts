import {expect, test} from 'bun:test';
import {getLayerAddition, type AssetType} from '../index';

type Options = Parameters<typeof getLayerAddition>[0];

const asset = (
	assetType: AssetType,
	known: {
		dimensions?: {width: number; height: number} | null;
		durationInSeconds?: number | null;
	} = {},
): Options['element'] => ({
	type: 'asset',
	assetType,
	src: 'https://example.com/file',
	srcType: 'remote',
	dimensions: known.dimensions ?? null,
	durationInSeconds: known.durationInSeconds ?? null,
});

const svg = (
	dimensions: {width: number; height: number} | null,
): Options['element'] => ({type: 'svg', markup: '<svg />', dimensions});

const component = (
	dimensions: {width: number; height: number} | null,
): Options['element'] => ({
	type: 'component',
	componentName: 'Star',
	importName: 'Star',
	importPath: '@remotion/shapes',
	props: [{name: 'points', value: 5}],
	dimensions,
});

const composition = ({
	width,
	height,
	durationInFrames,
}: {
	width: number;
	height: number;
	durationInFrames: number;
}): Options['element'] => ({
	type: 'composition',
	compositionId: 'Intro',
	compositionFile: 'src/Root.tsx',
	serializedResolvedPropsWithCustomSchema: '{}',
	width,
	height,
	durationInFrames,
});

const add = (element: Options['element'], options: Partial<Options> = {}) =>
	getLayerAddition({
		element,
		compositionDimensions: {width: 1920, height: 1080},
		fps: 30,
		dropPosition: null,
		frame: null,
		preferCompositionStart: false,
		...options,
	});

const dropPosition = {centerX: 400, centerY: 300};

test('returns descriptors that addElement() accepts', () => {
	expect(
		add(
			asset('video', {
				dimensions: {width: 1280, height: 720},
				durationInSeconds: 2,
			}),
			{dropPosition, frame: 45},
		),
	).toEqual({
		element: {
			type: 'asset',
			assetType: 'video',
			src: 'https://example.com/file',
			srcType: 'remote',
			dimensions: {width: 1280, height: 720},
			durationInFrames: 60,
			position: {x: -240, y: -60},
		},
		from: 45,
	});
	expect(add(svg({width: 100, height: 50}), {dropPosition})).toEqual({
		element: {type: 'svg', markup: '<svg />', position: {x: 350, y: 275}},
		from: null,
	});
	expect(add(component({width: 100, height: 50}), {dropPosition})).toEqual({
		element: {
			type: 'component',
			componentName: 'Star',
			importName: 'Star',
			importPath: '@remotion/shapes',
			props: [{name: 'points', value: 5}],
			position: {x: 350, y: 275},
		},
		from: null,
	});
	expect(
		add(composition({width: 1280, height: 720, durationInFrames: 90}), {
			dropPosition,
		}),
	).toEqual({
		element: {
			type: 'composition',
			compositionId: 'Intro',
			compositionFile: 'src/Root.tsx',
			serializedResolvedPropsWithCustomSchema: '{}',
			width: 1280,
			height: 720,
			durationInFrames: 90,
			position: {x: -240, y: -60},
		},
		from: null,
	});
});

test('places Canvas drops at the composition start when they cover the playhead', () => {
	const onCanvas = {fps: 1, frame: 45, preferCompositionStart: true};
	for (const element of [
		asset('video', {durationInSeconds: 46}),
		asset('audio', {durationInSeconds: 45.01}),
		asset('video'),
		asset('image', {durationInSeconds: 10}),
		svg(null),
		component(null),
		composition({width: 10, height: 10, durationInFrames: 46}),
	]) {
		expect(add(element, onCanvas).from).toBe(null);
	}
});

test('places Canvas drops at the playhead when their duration would not cover it', () => {
	const onCanvas = {fps: 1, frame: 45, preferCompositionStart: true};
	for (const element of [
		asset('video', {durationInSeconds: 45}),
		asset('gif', {durationInSeconds: 1}),
		composition({width: 10, height: 10, durationInFrames: 45}),
	]) {
		expect(add(element, onCanvas).from).toBe(45);
		expect(add(element, {...onCanvas, frame: null}).from).toBe(null);
	}
});

test('places timeline drops at the pointer frame', () => {
	for (const element of [
		asset('video', {durationInSeconds: 46}),
		asset('image'),
		svg(null),
		component(null),
		composition({width: 10, height: 10, durationInFrames: 46}),
	]) {
		for (const frame of [45, 0, null]) {
			expect(add(element, {fps: 1, frame}).from).toBe(frame);
		}
	}
});

test('converts media duration to composition frames with two decimals', () => {
	const getDuration = (
		assetType: AssetType,
		durationInSeconds: number | null,
		fps: number,
	) => {
		const {element} = add(asset(assetType, {durationInSeconds}), {fps});
		return element.type === 'asset' ? element.durationInFrames : undefined;
	};

	for (const assetType of [
		'video',
		'audio',
		'gif',
		'animated-image',
	] as const) {
		expect(getDuration(assetType, 1.2345, 30)).toBe(37.03);
		expect(getDuration(assetType, 2, 29.97)).toBe(59.94);
		expect(getDuration(assetType, 0.02, 30)).toBe(0.6);
		for (const unknown of [null, 0, -1, 0.0001, Number.NaN, Infinity]) {
			expect(getDuration(assetType, unknown, 30)).toBe(null);
		}
	}

	expect(getDuration('image', 2, 30)).toBe(null);
});

test('centers a layer on the drop position', () => {
	const fills = {width: 1920, height: 1080};
	const smaller = {width: 1280, height: 720};
	const centered = {x: -240, y: -60};
	const cases: [Options['element'], {x: number; y: number} | null][] = [
		// A composition and a component are centered, also in the size of the
		// destination
		[composition({...fills, durationInFrames: 10}), {x: -560, y: -240}],
		[composition({...smaller, durationInFrames: 10}), centered],
		[component(fills), {x: -560, y: -240}],
		[component(smaller), centered],
		// Media in the size of the destination is aligned with it
		[asset('image', {dimensions: fills}), null],
		[asset('image', {dimensions: smaller}), centered],
		[
			asset('image', {dimensions: {width: 1920, height: 720}}),
			{x: -560, y: -60},
		],
		[
			asset('image', {dimensions: {width: 1280, height: 1080}}),
			{x: -240, y: -240},
		],
		[svg(fills), null],
		[svg(smaller), centered],
		// Sound has no position
		[asset('audio'), null],
	];

	for (const [element, position] of cases) {
		expect(add(element, {dropPosition}).element.position).toEqual(position);
		expect(add(element).element.position).toBe(null);
	}
});

test('centers media if the size of the composition is not known', () => {
	const {element} = add(
		asset('image', {dimensions: {width: 1920, height: 1080}}),
		{compositionDimensions: null, dropPosition},
	);
	expect(element.position).toEqual({x: -560, y: -240});
});
