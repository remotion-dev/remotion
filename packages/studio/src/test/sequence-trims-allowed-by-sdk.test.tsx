import {afterAll, beforeAll, expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	getNodeProps,
	getNodes,
	updateMultipleNodeProps,
	type CodemodNode,
	type CodemodProject,
} from '@remotion/codemods';
import {Audio, Video} from '@remotion/media';
import {Player} from '@remotion/player';
import {
	Canvas,
	createEditorController,
	getTimelineLayerTrim,
	type EditorSelectionItem,
} from '@remotion/sdk';
import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {act, cleanup, render} from '@testing-library/react';
import React from 'react';
import {Interactive, Internals, Sequence, Series, Solid} from 'remotion';

const fps = 30;
const sceneCount = 30;
const compositionDuration = 1000;
const limitDeltas = [-1000, 1000];
const deltas = [-13, 1, 29];

const components = {
	Sequence,
	Solid,
	Custom: Interactive.create({
		Component: ({style}: {readonly style?: React.CSSProperties}) => (
			<div style={style} />
		),
		componentName: 'Custom',
	}),
	Series,
	'Series.Sequence': Series.Sequence,
	TransitionSeries,
	'TransitionSeries.Sequence': TransitionSeries.Sequence,
	'TransitionSeries.Transition': TransitionSeries.Transition,
	Video,
	Audio,
};

type Attribute = {code: string; value: unknown};
type Layer = {
	name: string;
	tagName: keyof typeof components;
	props: Record<string, Attribute>;
	children: Layer[];
};

const generateScenes = (seed: number): Layer[] => {
	let state = seed;
	const random = () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
	};

	const integer = (min: number, max: number) =>
		min + Math.floor(random() * (max - min + 1));
	const pick = <T,>(items: readonly T[]) => items[integer(0, items.length - 1)];

	const makeLayer = (name: string, depth: number): Layer => {
		const hasChildren = depth < 2 && random() < 0.5;
		const tagName = hasChildren
			? 'Sequence'
			: pick(['Sequence', 'Solid', 'Custom'] as const);
		const props: Record<string, Attribute> = {};
		if (tagName === 'Solid') {
			props.width = {code: '10', value: 10};
			props.height = {code: '10', value: 10};
		}

		if (random() < 0.8) {
			const from = integer(-20, 60);
			props.from = {code: String(from), value: from};
		}

		if (random() < 0.9) {
			const seconds = integer(1, 9);
			props.durationInFrames =
				random() < 0.3
					? {code: `${seconds} * fps`, value: seconds * fps}
					: {code: String(seconds * 17), value: seconds * 17};
		}

		if (random() < 0.3) {
			const trimBefore = integer(1, 20);
			props.trimBefore = {code: String(trimBefore), value: trimBefore};
		}

		if (random() < 0.3) {
			const rate = pick([0.5, 2, 4]);
			props.playbackRate = {code: String(rate), value: rate};
		}

		return {
			name,
			tagName,
			props,
			children: hasChildren
				? new Array(integer(1, 2))
						.fill(true)
						.map((_, index) => makeLayer(`${name}.${index}`, depth + 1))
				: [],
		};
	};

	return new Array(sceneCount)
		.fill(true)
		.map((_, index) => makeLayer(`Scene${index}`, 0));
};

const generateClipScenes = (seed: number): Layer[] => {
	let state = seed;
	const random = () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
	};

	const integer = (min: number, max: number) =>
		min + Math.floor(random() * (max - min + 1));
	const pick = <T,>(items: readonly T[]) => items[integer(0, items.length - 1)];
	const timing = (withFrom: boolean) => {
		const props: Record<string, Attribute> = {};
		if (withFrom && random() < 0.8) {
			const from = integer(-20, 60);
			props.from = {code: String(from), value: from};
		}

		const seconds = integer(1, 9);
		props.durationInFrames =
			random() < 0.3
				? {code: `${seconds} * fps`, value: seconds * fps}
				: {code: String(seconds * 17), value: seconds * 17};
		if (random() < 0.5) {
			const trimBefore = integer(1, 20);
			props.trimBefore = {code: String(trimBefore), value: trimBefore};
		}

		if (random() < 0.3) {
			const rate = pick([0.5, 2, 4]);
			props.playbackRate = {code: String(rate), value: rate};
		}

		return props;
	};

	const transitionDuration = 10;
	return new Array(16).fill(true).map((_, index): Layer => {
		const name = `Clip${index}`;
		const type = (['Series', 'TransitionSeries', 'Video', 'Audio'] as const)[
			index % 4
		];
		if (type === 'Video' || type === 'Audio') {
			return {
				name,
				tagName: type,
				props: {
					src: {
						code: `"${type.toLowerCase()}.mp4"`,
						value: `${type.toLowerCase()}.mp4`,
					},
					...timing(true),
				},
				children: [],
			};
		}

		return {
			name,
			tagName: type,
			props: {},
			children: new Array(integer(2, 3))
				.fill(true)
				.flatMap((__, childIndex): Layer[] => {
					const clip: Layer = {
						name: `${name}.${childIndex}`,
						tagName: `${type}.Sequence`,
						props: timing(false),
						children: [],
					};
					return type === 'TransitionSeries' && childIndex > 0
						? [
								{
									name: `${name}.transition${childIndex}`,
									tagName: 'TransitionSeries.Transition',
									props: {
										timing: {
											code: `linearTiming({durationInFrames: ${transitionDuration}})`,
											value: linearTiming({
												durationInFrames: transitionDuration,
											}),
										},
									},
									children: [],
								},
								clip,
							]
						: [clip];
				}),
		};
	});
};

const printLayer = ({name, tagName, props, children}: Layer): string =>
	`<${tagName} name="${name}" ${Object.entries(props)
		.map(([key, {code}]) => `${key}={${code}}`)
		.join(' ')}>${children.map(printLayer).join('')}</${tagName}>`;

const renderLayer = ({
	name,
	tagName,
	props,
	children,
}: Layer): React.ReactNode =>
	React.createElement(
		components[tagName] as React.ElementType,
		{
			...Object.fromEntries(
				Object.entries(props).map(([key, {value}]) => [key, value]),
			),
			key: name,
			name,
		},
		...children.map(renderLayer),
	);

const getAllLayers = (layer: Layer): Layer[] => [
	layer,
	...layer.children.flatMap(getAllLayers),
];

const originalProperties = (
	[
		[HTMLCanvasElement.prototype, 'getContext'],
		[window, 'remotion_isPlayer'],
		[globalThis, 'fetch'],
	] as const
).map(([target, key]) => ({
	target,
	key,
	descriptor: Object.getOwnPropertyDescriptor(target, key),
}));

// happy-dom has no canvas, but <Solid> draws to one.
beforeAll(() => {
	// A <Video> loads its file. There is none, and its length is not needed here.
	Object.defineProperty(globalThis, 'fetch', {
		configurable: true,
		writable: true,
		value: () => Promise.resolve(new Response(null, {status: 404})),
	});
	Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
		configurable: true,
		value: () => ({
			clearRect: () => undefined,
			drawImage: () => undefined,
			fillRect: () => undefined,
			reset: () => undefined,
		}),
	});
});

afterAll(() => {
	cleanup();
	for (const {target, key, descriptor} of originalProperties) {
		if (descriptor) {
			Object.defineProperty(target, key, descriptor);
		} else {
			Reflect.deleteProperty(target, key);
		}
	}
});

test.each(['end', 'start'] as const)(
	'the codemods accept every trim of the %s that getTimelineLayerTrim() allows',
	(edge) => {
		cleanup();
		const scenes = [...generateScenes(1), ...generateClipScenes(2)];
		const controller = createEditorController();
		const Composition = () => scenes.map(renderLayer);
		render(
			<Canvas controller={controller}>
				<Player
					component={Composition}
					durationInFrames={compositionDuration}
					compositionWidth={100}
					compositionHeight={100}
					fps={fps}
					numberOfSharedAudioTags={0}
					initiallyMuted
					acknowledgeRemotionLicense
				/>
			</Canvas>,
		);

		const project: CodemodProject = {
			rootDir: '/',
			files: Object.fromEntries(
				scenes.map((scene) => [
					`/${scene.name}.tsx`,
					`import {Audio, Video} from '@remotion/media';
import {linearTiming, TransitionSeries} from '@remotion/transitions';
import {Sequence, Series, Solid, useVideoConfig} from 'remotion';
import {Custom} from './Custom';
export const Scene = () => {
	const {fps} = useVideoConfig();
	return (
		<div>
			${printLayer(scene)}
		</div>
	);
};
`,
				]),
			),
		};
		const nodes = new Map<string, CodemodNode>(
			scenes.flatMap((scene) => {
				const sceneNodes = getNodes({
					project,
					filePath: `/${scene.name}.tsx`,
				}).slice(1);
				return getAllLayers(scene).map(
					(layer, index): [string, CodemodNode] => {
						expect(sceneNodes[index].tagName).toBe(layer.tagName);
						return [layer.name, sceneNodes[index]];
					},
				);
			}),
		);
		act(() =>
			controller.setSequenceNodePaths(
				Object.fromEntries(
					controller.layers.getSnapshot().flatMap(({sequence}) => {
						const node = nodes.get(sequence.displayName);
						return node && sequence.controls
							? [
									[
										sequence.controls.overrideId,
										{
											absolutePath: node.filePath,
											nodePath: node.nodePath,
											sequenceKeys: Object.keys(
												Internals.getFlatSchemaWithAllKeys(
													sequence.controls.schema,
												),
											),
											effectKeys: [],
											videoConfigValues: sequence.controls.videoConfigValues,
										},
									],
								]
							: [];
					}),
				),
			),
		);

		const layers = controller.layers.getSnapshot();
		const counts: Record<string, number> = {
			Sequence: 0,
			Solid: 0,
			Custom: 0,
			expression: 0,
			playbackRate: 0,
			severalLayers: 0,
			atLimit: 0,
			'Series.Sequence': 0,
			'TransitionSeries.Sequence': 0,
			Video: 0,
			Audio: 0,
		};
		const failures: unknown[] = [];
		// Containers and transitions have no edges to trim.
		const trimmableLayers = layers.filter(
			({sequence}) =>
				![
					'dev.remotion.remotion.Series',
					'dev.remotion.transitions.TransitionSeries',
					'dev.remotion.transitions.TransitionSeries.Transition',
				].includes(sequence.controls?.componentIdentity ?? ''),
		);
		for (const [index, layer] of trimmableLayers.entries()) {
			const node = nodes.get(layer.sequence.displayName);
			if (!node || !layer.nodePathInfo) continue;
			const selectedItems: EditorSelectionItem[] =
				index % 5 === 0
					? trimmableLayers
							.slice(index, index + 3)
							.flatMap(({nodePathInfo}) =>
								nodePathInfo ? [{type: 'sequence' as const, nodePathInfo}] : [],
							)
					: [];
			const trim = getTimelineLayerTrim({
				edge,
				layers,
				sequences: layers.map(({sequence}) => sequence),
				draggedNodePathInfo: layer.nodePathInfo,
				selectedItems,
				compositionDurationInFrames: compositionDuration,
				getSourceStatus: ({nodePathInfo: {sequenceSubscriptionKey}, keys}) =>
					getNodeProps({
						project,
						node: {
							filePath: sequenceSubscriptionKey.absolutePath,
							nodePath: sequenceSubscriptionKey.nodePath,
						},
						keys,
					}),
				getMediaDurationInSeconds: () => null,
				getMediaDurationDragLimits: null,
			});
			if (!trim.canTrim) {
				failures.push({
					layer: layer.sequence.displayName,
					reason: trim.reason,
				});
				continue;
			}

			for (const delta of [
				limitDeltas[index % limitDeltas.length],
				deltas[index % deltas.length],
			]) {
				const result = trim.getResult({delta});
				if (result.propChanges.length === 0) {
					continue;
				}

				try {
					const current = applyCodemodChanges(
						project,
						updateMultipleNodeProps({
							project,
							changes: result.propChanges.map(
								({nodePathInfo, key, value, defaultValue, schema}) => ({
									node: {
										filePath: nodePathInfo.sequenceSubscriptionKey.absolutePath,
										nodePath: nodePathInfo.sequenceSubscriptionKey.nodePath,
									},
									updates: [{key, value, defaultValue}],
									schema,
									videoConfig:
										nodePathInfo.sequenceSubscriptionKey.videoConfigValues ??
										undefined,
								}),
							),
						}).changes,
					);
					for (const {
						nodePathInfo,
						key,
						value,
						defaultValue,
					} of result.propChanges) {
						const {absolutePath, nodePath, sequenceKeys, videoConfigValues} =
							nodePathInfo.sequenceSubscriptionKey;
						const readNode = (source: CodemodProject) =>
							Internals.evaluateSourcePropStatuses(
								getNodeProps({
									project: source,
									node: {filePath: absolutePath, nodePath},
									keys: sequenceKeys,
								}).props,
								videoConfigValues,
							);
						const before = readNode(project);
						// The codemod removes a prop that is set to its default.
						expect(readNode(current)[key]).toMatchObject({
							status: 'static',
							codeValue: value === defaultValue ? undefined : value,
						});
						const changedNode = [...nodes.values()].find(
							(candidate) =>
								candidate.filePath === absolutePath &&
								candidate.nodePath.join('.') === nodePath.join('.'),
						);
						if (changedNode) counts[changedNode.tagName]++;
						const beforeValue = before[key];
						if (
							beforeValue?.status === 'static' &&
							beforeValue.numericExpression
						) {
							counts.expression++;
						}

						if (
							before.playbackRate?.status === 'static' &&
							before.playbackRate.codeValue !== undefined
						) {
							counts.playbackRate++;
						}
					}

					if (result.propChanges.length > 1) counts.severalLayers++;
					if (result.limitReasons.length > 0) counts.atLimit++;
				} catch (error) {
					failures.push({
						source: project.files[node.filePath],
						layer: layer.sequence.displayName,
						delta,
						error: String(error),
					});
				}
			}
		}

		expect(failures).toEqual([]);
		expect(Math.min(...Object.values(counts))).toBeGreaterThan(5);
	},
	{timeout: 60_000},
);
