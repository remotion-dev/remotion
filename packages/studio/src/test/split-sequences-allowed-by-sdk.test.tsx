import {afterAll, beforeAll, expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	getNodeProps,
	getNodes,
	splitSequences,
	type NodeReference,
} from '@remotion/codemods';
import {Player} from '@remotion/player';
import {
	Canvas,
	createEditorController,
	getEditorSequenceSplit,
} from '@remotion/sdk';
import {act, cleanup, render} from '@testing-library/react';
import React from 'react';
import {Interactive, Internals, Sequence, Solid} from 'remotion';

const playhead = 100;
const fps = 30;
const layerCount = 60;
const compositionDuration = 1000;
const timingKeys = ['from', 'durationInFrames', 'trimBefore', 'playbackRate'];

type Timing = {
	from: number;
	durationInFrames: number | null;
	trimBefore: number | null;
	playbackRate: number | null;
};

const components: Record<
	string,
	{component: React.ElementType; props: Record<string, number>}
> = {
	Sequence: {component: Sequence, props: {}},
	Solid: {component: Solid, props: {width: 10, height: 10}},
	Custom: {
		component: Interactive.create({
			Component: ({style}: {readonly style?: React.CSSProperties}) => (
				<div style={style} />
			),
			componentName: 'Custom',
		}),
		props: {},
	},
};

const getSetProps = (props: Record<string, number | null>) =>
	Object.entries(props).filter(([, value]) => value !== null);

const printAttributes = (
	props: Record<string, number | null>,
	durationUsesFps: boolean,
) =>
	getSetProps(props)
		.map(([key, value]) =>
			durationUsesFps && key === 'durationInFrames'
				? `${key}={${value! / fps} * fps}`
				: `${key}={${value}}`,
		)
		.join(' ');

const generateLayers = (seed: number) => {
	let state = seed;
	const random = () => {
		state = (state * 1664525 + 1013904223) % 2 ** 32;
		return state / 2 ** 32;
	};

	const integer = (min: number, max: number) =>
		min + Math.floor(random() * (max - min + 1));
	const maybe = (value: number) => (random() < 0.5 ? null : value);
	const rates = [0.5, 0.75, 1.1, 1.5, 2, 1 / 3];
	const pickRate = () => maybe(rates[integer(0, rates.length - 1)]);

	return new Array(layerCount).fill(true).map((_, index) => {
		const durationUsesFps = random() < 0.3;
		const timing: Timing = {
			from: integer(-20, 60),
			durationInFrames: durationUsesFps
				? integer(1, 8) * fps
				: maybe(integer(1, 200)),
			trimBefore: maybe(integer(1, 50)),
			playbackRate: pickRate(),
		};
		const parents = new Array(integer(0, 2)).fill(true).map(
			(): Timing => ({
				from: integer(0, 30),
				durationInFrames: maybe(integer(200, 400)),
				trimBefore: maybe(integer(1, 20)),
				playbackRate: pickRate(),
			}),
		);
		const tagName = Object.keys(components)[integer(0, 2)];
		const splitPosition = random();
		const {props} = components[tagName];
		const source = `import {Sequence, Solid, useVideoConfig} from 'remotion';
import {Custom} from './Custom';
export const Layer = () => {
	const {fps} = useVideoConfig();
	return (
		<div>
			${parents.map((parent) => `<Sequence ${printAttributes(parent, false)}>`).join('')}
			<${tagName} ${printAttributes({...props, ...timing}, durationUsesFps)} />
			${'</Sequence>'.repeat(parents.length)}
		</div>
	);
};
`;
		return {
			name: `Layer ${index}`,
			tagName,
			timing,
			parents,
			splitPosition,
			source,
		};
	});
};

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

test('splitSequences() accepts every split that getEditorSequenceSplit() allows', () => {
	const layers = generateLayers(1);
	const controller = createEditorController();
	const Composition = () =>
		layers.map(({name, tagName, timing, parents}) => {
			const {component, props} = components[tagName];
			return (
				<React.Fragment key={name}>
					{parents.reduceRight<React.ReactNode>(
						(children, parent) => (
							<Sequence {...Object.fromEntries(getSetProps(parent))}>
								{children}
							</Sequence>
						),
						React.createElement(component, {
							...Object.fromEntries(getSetProps({...props, ...timing})),
							name,
						}),
					)}
				</React.Fragment>
			);
		});
	render(
		<Canvas controller={controller}>
			<Player
				component={Composition}
				durationInFrames={compositionDuration}
				compositionWidth={100}
				compositionHeight={100}
				fps={fps}
				initialFrame={playhead}
				numberOfSharedAudioTags={0}
				initiallyMuted
				acknowledgeRemotionLicense
			/>
		</Canvas>,
	);

	const project = {
		rootDir: '/',
		files: Object.fromEntries(
			layers.map(({name, source}) => [`/${name}.tsx`, source]),
		),
	};
	const nodes = new Map<string, NodeReference>(
		layers.map(({name, tagName}) => [
			name,
			getNodes({project, filePath: `/${name}.tsx`}).findLast(
				(node) => node.tagName === tagName,
			)!,
		]),
	);
	act(() => {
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
		);
	});

	const allowedSplits: Record<string, number> = {
		Sequence: 0,
		Solid: 0,
		Custom: 0,
	};
	const failures: unknown[] = [];
	for (const {name, tagName, splitPosition, source} of layers) {
		const track = controller.layers
			.getSnapshot()
			.find(({sequence}) => sequence.displayName === name);
		if (!track?.nodePathInfo) {
			continue;
		}

		const {sequenceKeys, videoConfigValues} =
			track.nodePathInfo.sequenceSubscriptionKey;
		const node = nodes.get(name)!;
		const start = track.sequence.from;
		const end = start + Math.min(track.sequence.duration, compositionDuration);
		const frames = new Set([
			Math.floor(start),
			Math.floor(start) + 1,
			Math.floor(start + splitPosition * (end - start)),
			Math.ceil(end) - 1,
			Math.ceil(end),
		]);
		for (const frame of frames) {
			const split = getEditorSequenceSplit({
				track,
				propStatuses: getNodeProps({project, node, keys: timingKeys}).props,
				frame,
			});
			if (!split.canSplit) {
				continue;
			}

			allowedSplits[tagName]++;
			try {
				const {changes, insertedNodes, nodePathRemappings} = splitSequences({
					project,
					splits: [
						{
							node,
							frame: split.sourceFrame,
							sequenceKeys,
							videoConfig: videoConfigValues ?? undefined,
						},
					],
				});
				const nextProject = applyCodemodChanges(project, changes);
				const leftNodePath = nodePathRemappings.find(
					({oldNodePath}) =>
						JSON.stringify(oldNodePath) === JSON.stringify(node.nodePath),
				)!.newNodePath!;
				const durations = [
					{filePath: node.filePath, nodePath: leftNodePath},
					insertedNodes[0],
				].map((half) => {
					const {durationInFrames} = Internals.evaluateSourcePropStatuses(
						getNodeProps({project: nextProject, node: half, keys: timingKeys})
							.props,
						videoConfigValues,
					);
					return durationInFrames.status === 'static'
						? (durationInFrames.codeValue ?? Infinity)
						: durationInFrames.status;
				});
				if (!durations.every((duration) => Number(duration) > 0)) {
					failures.push({source, frame, durations});
				}
			} catch (error) {
				failures.push({source, frame, error: String(error)});
			}
		}
	}

	expect(failures).toEqual([]);
	expect(Math.min(...Object.values(allowedSplits))).toBeGreaterThan(20);
});

test('getEditorSequenceSplit() refuses exact nested playbackRate edges that would fail or zero out durationInFrames', () => {
	cleanup();
	const cases = [
		{
			name: 'dur5-at-12',
			playhead: 12,
			outer: {from: 2, playbackRate: 1.5},
			inner: {from: 10, durationInFrames: 5},
			reason: 'at-or-after-end' as const,
		},
		{
			name: 'dur2-at-10',
			playhead: 10,
			outer: {from: 2, playbackRate: 1.5},
			inner: {from: 10, durationInFrames: 2},
			reason: 'at-or-after-end' as const,
		},
		{
			name: 'slow-parent-fast-child-dur5-at-10',
			playhead: 10,
			outer: {from: 0, playbackRate: 1 / 3},
			inner: {from: 0, durationInFrames: 5, playbackRate: 1.5},
			reason: 'at-or-after-end' as const,
		},
		{
			name: 'slow-parent-fast-child-dur7-at-14',
			playhead: 14,
			outer: {from: 0, playbackRate: 1 / 3},
			inner: {from: 0, durationInFrames: 7, playbackRate: 1.5},
			reason: 'at-or-after-end' as const,
		},
		{
			name: 'trimmed-parent-start-at-8',
			playhead: 8,
			outer: {from: 0, trimBefore: 1, playbackRate: 1.5},
			inner: {from: 13, durationInFrames: 5},
			reason: 'at-or-before-start' as const,
		},
	];

	const controller = createEditorController();
	const Composition = () =>
		cases.map(({name, outer, inner}) => (
			<Sequence key={name} name={`outer-${name}`} {...outer}>
				<Sequence name={name} {...inner}>
					<div />
				</Sequence>
			</Sequence>
		));
	render(
		<Canvas controller={controller}>
			<Player
				component={Composition}
				durationInFrames={100}
				compositionWidth={100}
				compositionHeight={100}
				fps={fps}
				initialFrame={10}
				numberOfSharedAudioTags={0}
				initiallyMuted
				acknowledgeRemotionLicense
			/>
		</Canvas>,
	);

	const project = {
		rootDir: '/',
		files: Object.fromEntries(
			cases.map(({name, outer, inner}) => [
				`/${name}.tsx`,
				`import {Sequence} from 'remotion';
export const Comp = () => (
	<Sequence name="outer-${name}" ${printAttributes({...outer, durationInFrames: null, trimBefore: outer.trimBefore ?? null}, false)}>
		<Sequence name="${name}" ${printAttributes({trimBefore: null, playbackRate: null, ...inner}, false)}>
			<div />
		</Sequence>
	</Sequence>
);
`,
			]),
		),
	};
	const nodes = new Map<string, NodeReference>(
		cases.map(({name}) => [
			name,
			getNodes({project, filePath: `/${name}.tsx`}).findLast(
				(node) => node.tagName === 'Sequence',
			)!,
		]),
	);
	act(() => {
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
		);
	});

	for (const {name, playhead: edgeFrame, reason} of cases) {
		const track = controller.layers
			.getSnapshot()
			.find(({sequence}) => sequence.displayName === name)!;
		const node = nodes.get(name)!;
		const propStatuses = getNodeProps({project, node, keys: timingKeys}).props;
		expect(
			getEditorSequenceSplit({
				track,
				propStatuses,
				frame: edgeFrame,
			}),
		).toEqual({canSplit: false, reason});
	}
});
