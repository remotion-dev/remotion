import {afterAll, beforeAll, expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	getNodeProps,
	getNodes,
	updateEffectKeyframes,
	updateNodeKeyframes,
	updateNodeProps,
	type CodemodProject,
	type CodemodNode,
} from '@remotion/codemods';
import {brightness} from '@remotion/effects/brightness';
import {Player} from '@remotion/player';
import {
	Canvas,
	createEditorController,
	getTimelineLayerMove,
} from '@remotion/sdk';
import {act, cleanup, render} from '@testing-library/react';
import React from 'react';
import {
	Interactive,
	Internals,
	Sequence,
	Solid,
	type SequencePropsSubscriptionKey,
} from 'remotion';

const fps = 30;
const sceneCount = 30;
const compositionDuration = 1000;
// Each layer is moved once to a limit of the timeline and once within it.
const limitDeltas = [-400, 400];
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
};

type Attribute = {code: string; value: unknown};
type Layer = {
	name: string;
	tagName: keyof typeof components;
	props: Record<string, Attribute>;
	children: Layer[];
};

const number = (value: number): Attribute => ({code: String(value), value});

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

	// Leaves out `String(interpolate(...))`: its status is `keyframed`, but the
	// codemods do not move its keyframes.
	const makeKeyframes = (): Attribute => {
		const frames = [integer(0, 40), integer(50, 90), integer(100, 140)].slice(
			0,
			integer(2, 3),
		);
		const printed = frames.map((frame) =>
			random() < 0.2 && frame % fps === 0 ? `${frame / fps} * fps` : `${frame}`,
		);
		if (random() < 0.3) printed[0] = '0';
		const output = printed.map((_, index) => index / 4).join(', ');
		const options = pick([
			'',
			`, {extrapolateLeft: 'clamp'}`,
			`, {easing: Easing.bezier(0.1, 0.2, 0.3, 1)}`,
		]);
		return {
			code: `interpolate(frame, [${printed.join(', ')}], [${output}]${options})`,
			value: 0.5,
		};
	};

	const makeLayer = (name: string, depth: number): Layer => {
		const hasChildren = depth < 2 && random() < 0.5;
		const tagName = hasChildren
			? 'Sequence'
			: pick(['Sequence', 'Solid', 'Custom'] as const);
		const props: Record<string, Attribute> = {};
		if (tagName === 'Solid') {
			props.width = number(10);
			props.height = number(10);
			if (random() < 0.6) {
				props.effects = {
					code: `[brightness({amount: ${makeKeyframes().code}})]`,
					// Drawing needs WebGL, which happy-dom does not have.
					value: [brightness({amount: 0.5, disabled: true})],
				};
			}
		}

		if (random() < 0.8) props.from = number(integer(-20, 60));
		if (random() < 0.8) props.durationInFrames = number(integer(50, 300));
		if (random() < 0.3) props.trimBefore = number(integer(1, 20));
		if (random() < 0.3) props.playbackRate = number(pick([0.5, 0.75, 1.5, 2]));
		if (random() < 0.6) {
			const {code, value} = makeKeyframes();
			props.style = {code: `{opacity: ${code}}`, value: {opacity: value}};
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
	] as const
).map(([target, key]) => ({
	target,
	key,
	descriptor: Object.getOwnPropertyDescriptor(target, key),
}));

// happy-dom has no canvas, but <Solid> draws to one.
beforeAll(() => {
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

test('the codemods accept every move that getTimelineLayerMove() allows', () => {
	const scenes = generateScenes(1);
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
				`import {brightness} from '@remotion/effects/brightness';
import {Easing, interpolate, Sequence, Solid, useCurrentFrame, useVideoConfig} from 'remotion';
import {Custom} from './Custom';
export const Scene = () => {
	const frame = useCurrentFrame();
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
			return getAllLayers(scene).map((layer, index): [string, CodemodNode] => {
				expect(sceneNodes[index].tagName).toBe(layer.tagName);
				return [layer.name, sceneNodes[index]];
			});
		}),
	);
	const sequenceNodePaths = Object.fromEntries(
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
									Internals.getFlatSchemaWithAllKeys(sequence.controls.schema),
								),
								effectKeys: [],
								videoConfigValues: sequence.controls.videoConfigValues,
							},
						],
					]
				: [];
		}),
	);
	act(() => controller.setSequenceNodePaths(sequenceNodePaths));

	const layers = controller.layers.getSnapshot();
	const readProps = (
		source: CodemodProject,
		{
			absolutePath: filePath,
			nodePath,
			sequenceKeys,
			videoConfigValues,
		}: SequencePropsSubscriptionKey,
	) => {
		const {props, effects} = getNodeProps({
			project: source,
			node: {filePath, nodePath},
			keys: sequenceKeys,
		});
		return {
			props: Internals.evaluateSourcePropStatuses(props, videoConfigValues),
			effects: effects.map((effect) =>
				effect.canUpdate
					? Internals.evaluateSourcePropStatuses(
							effect.props,
							videoConfigValues,
						)
					: {},
			),
		};
	};

	const counts: Record<string, number> = {
		Sequence: 0,
		Solid: 0,
		Custom: 0,
		keyframes: 0,
		effectKeyframes: 0,
		nestedKeyframes: 0,
	};
	const failures: unknown[] = [];
	for (const [index, layer] of layers.entries()) {
		const node = nodes.get(layer.sequence.displayName);
		if (!node || !layer.nodePathInfo) continue;
		const move = getTimelineLayerMove({
			layers,
			sequences: layers.map(({sequence}) => sequence),
			sequenceNodePaths,
			draggedNodePathInfo: layer.nodePathInfo,
			selectedItems: [],
			compositionDurationInFrames: compositionDuration,
			getSourceStatus: ({nodePathInfo: {sequenceSubscriptionKey}, keys}) => ({
				...getNodeProps({
					project,
					node: {
						filePath: sequenceSubscriptionKey.absolutePath,
						nodePath: sequenceSubscriptionKey.nodePath,
					},
					keys,
				}),
				effectSchemas: null,
			}),
			getMediaDurationInSeconds: () => null,
		});
		if (!move.canMove) {
			failures.push({layer: layer.sequence.displayName, reason: move.reason});
			continue;
		}

		for (const delta of [
			limitDeltas[index % limitDeltas.length],
			deltas[index % deltas.length],
		]) {
			const result = move.getResult({delta, snapping: null});
			const keyframeChanges = [
				...result.keyframeChanges.map((change) => ({
					...change,
					effectIndex: null,
				})),
				...result.effectKeyframeChanges,
			];
			let current = project;
			try {
				for (const {
					nodePathInfo,
					key,
					value,
					defaultValue,
					schema,
				} of result.propChanges) {
					const {absolutePath, nodePath, videoConfigValues} =
						nodePathInfo.sequenceSubscriptionKey;
					current = applyCodemodChanges(
						current,
						updateNodeProps({
							project: current,
							node: {filePath: absolutePath, nodePath},
							updates: [{key, value, defaultValue}],
							schema,
							videoConfig: videoConfigValues ?? undefined,
						}).changes,
					);
					counts[node.tagName]++;
				}

				for (const change of keyframeChanges) {
					const {absolutePath, nodePath, videoConfigValues} =
						change.nodePathInfo.sequenceSubscriptionKey;
					const options = {
						project: current,
						updates: [{key: change.key, operation: change.operation}],
						schema: change.schema,
						videoConfig: videoConfigValues ?? undefined,
					};
					current = applyCodemodChanges(
						current,
						(change.effectIndex === null
							? updateNodeKeyframes({
									...options,
									node: {filePath: absolutePath, nodePath},
								})
							: updateEffectKeyframes({
									...options,
									effect: {
										filePath: absolutePath,
										nodePath,
										effectIndex: change.effectIndex,
									},
								})
						).changes,
					);
				}

				for (const {nodePathInfo, value} of result.propChanges) {
					const {from} = readProps(
						current,
						nodePathInfo.sequenceSubscriptionKey,
					).props;
					expect(from).toMatchObject({
						status: 'static',
						codeValue: value === 0 ? undefined : value,
					});
				}

				for (const change of keyframeChanges) {
					const [before, after] = [project, current].map((source) => {
						const {props, effects} = readProps(
							source,
							change.nodePathInfo.sequenceSubscriptionKey,
						);
						const status = (
							change.effectIndex === null ? props : effects[change.effectIndex]
						)[change.key];
						if (status.status !== 'keyframed') {
							throw new Error(`Expected keyframes, got ${status.status}`);
						}

						return status;
					});
					const {moves} = change.operation;
					expect(before.keyframes.map(({frame}) => frame)).toEqual(
						moves.map(({fromFrame}) => fromFrame),
					);
					expect(after.keyframes.map(({frame}) => frame)).toEqual(
						moves.map(({toFrame}) => toFrame),
					);
					if (change.keyframeDisplayOffsetAdjustmentDelta !== null) {
						counts.nestedKeyframes++;
					}

					counts[
						change.effectIndex === null ? 'keyframes' : 'effectKeyframes'
					]++;
				}
			} catch (error) {
				failures.push({
					source: project.files[node.filePath],
					layer: layer.sequence.displayName,
					delta: result.delta,
					error: String(error),
				});
			}
		}
	}

	expect(failures).toEqual([]);
	expect(Math.min(...Object.values(counts))).toBeGreaterThan(5);
});
