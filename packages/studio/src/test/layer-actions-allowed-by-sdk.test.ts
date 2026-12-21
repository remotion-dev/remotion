import {expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	deleteNodes,
	duplicateEffects,
	duplicateNodes,
	getNodeProps,
	getNodes,
	reorderNodes,
	type CodemodNode,
	type CodemodProject,
} from '@remotion/codemods';
import {
	getTimelineDeletion,
	getTimelineEffectDuplication,
	getTimelineLayerDuplication,
	getTimelineLayerReorderSources,
	getTimelineLayerReorderTarget,
	getTimelineSeriesReorderSources,
	getTimelineSeriesReorderTarget,
	type EditorLayer,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
} from '@remotion/sdk';
import type {SequenceNodePath, TSequence} from 'remotion';

const fileCount = 700;
const timeLimit = 30_000;
const filePath = '/Layers.tsx';
const SERIES_SEQUENCE = 'dev.remotion.remotion.Series.Sequence';

// Left out of the generated code, because the codemods or the preview break
// on them today:
// - <TransitionSeries.Transition>: duplicating one writes two transitions in
//   a row (L2, issue to be filed).
// - `key` on repeated elements: duplicating a `.map()` element copies the key
//   (L6, issue to be filed).
// - A JSX spread after `effects` (#14355).
// Left out of the generated selections, see `isKnownDuplicationBug()`:
// - duplicating the last <Series.Sequence> with an infinite duration (L3),
// - duplicating a layer together with its nested child (L4).
const effectSources = [
	'brightness({amount: 0.5})',
	'invert()',
	'blur({radius: width / 100})',
	'glow({strength: 2})',
	'...shared',
	'shared[0]',
];

const createRandom = (seed: number) => {
	let state = seed;
	const random = () => {
		state = (state * 1664525 + 1013904223) % 2 ** 32;
		return state / 2 ** 32;
	};

	const pick = <T>(items: readonly T[]) =>
		items[Math.floor(random() * items.length)];
	const int = (min: number, max: number) =>
		min + Math.floor(random() * (max - min + 1));
	const chance = (probability: number) => random() < probability;
	return {pick, int, chance};
};

type Random = ReturnType<typeof createRandom>;

const printFile = (random: Random) => {
	let names = 0;
	let hasSeries = false;
	const effects = () =>
		random.chance(0.5)
			? ` effects={[${Array.from({length: random.int(0, 3)}, () =>
					random.pick(effectSources),
				).join(', ')}]}`
			: '';
	const element = (depth: number): string => {
		const name = `L${names++}`;
		const kind = random.pick([
			'solid',
			'solid',
			'custom',
			'sequence',
			'conditional',
			'repeated',
			'series',
		]);
		if (kind === 'sequence' && depth < 2) {
			return `<Sequence name="${name}" durationInFrames={2 * fps}>${Array.from(
				{length: random.int(0, 3)},
				() => element(depth + 1),
			).join('')}</Sequence>`;
		}

		if (kind === 'conditional') {
			return `{flag && <Solid name="${name}" width={width / 2} />}`;
		}

		if (kind === 'repeated') {
			return `{[0, 1].map((i) => <Solid name="${name}" from={i * 10} />)}`;
		}

		if (kind === 'series' && !hasSeries) {
			hasSeries = true;
			const clips = random.int(1, 4);
			const infinite = random.chance(0.5);
			return `<Series>${Array.from({length: clips}, (_, index) => {
				const clipName = `L${names++}`;
				const duration = infinite && index === clips - 1 ? 'Infinity' : '30';
				return `<Series.Sequence name="${clipName}" durationInFrames={${duration}}><Solid name="${clipName}-content" /></Series.Sequence>`;
			}).join('')}</Series>`;
		}

		return kind === 'custom'
			? `<Custom name="${name}"${effects()} />`
			: `<Solid name="${name}" width={100}${effects()} />`;
	};

	const children = Array.from({length: random.int(1, 6)}, () => element(0));
	return `import {AbsoluteFill, Sequence, Series, Solid, useVideoConfig} from 'remotion';
import {brightness} from '@remotion/effects/brightness';
import {blur} from '@remotion/effects/blur';
import {invert} from '@remotion/effects/invert';
import {Custom, flag, glow, shared} from './Custom';

export const Layers = () => {
	const {fps, width} = useVideoConfig();
	return (
		<AbsoluteFill>
			${children.join('\n\t\t\t')}
		</AbsoluteFill>
	);
};
`;
};

type Layer = EditorLayer & {
	readonly name: string;
	readonly node: CodemodNode;
	readonly nodePathInfo: SequenceNodePathInfo;
};

const getName = (source: string, node: CodemodNode) => {
	const {location} = node;
	if (location === null) {
		throw new Error('Expected a location');
	}

	const line = source.split('\n')[location.line - 1];
	const match = /name="([^"]+)"/.exec(line.slice(location.column));
	if (!match) {
		throw new Error('Expected a name');
	}

	return match[1];
};

/** The layers that Studio would show, built from the source instead of rendering it. */
const getLayers = (project: CodemodProject): Layer[] => {
	const source = project.files[filePath];
	const nodes = getNodes({project, filePath});
	const byPath = new Map(
		nodes.map((node) => [JSON.stringify(node.nodePath), node]),
	);
	const isLayer = (node: CodemodNode) =>
		node.tagName !== 'AbsoluteFill' && node.tagName !== 'Series';
	const getParent = (node: CodemodNode): CodemodNode | null => {
		let parentPath = node.parentNodePath;
		while (parentPath !== null) {
			const parent = byPath.get(JSON.stringify(parentPath));
			if (!parent) return null;
			if (isLayer(parent)) return parent;
			parentPath = parent.parentNodePath;
		}

		return null;
	};

	return nodes.filter(isLayer).flatMap((node): Layer[] => {
		const name = getName(source, node);
		const count = node.nodePath.includes('arguments') ? 2 : 1;
		const durationInFrames = new RegExp(
			`name="${name}" durationInFrames=\\{Infinity\\}`,
		).test(source)
			? Infinity
			: 30;
		const parent = getParent(node);
		const nodePathInfo: SequenceNodePathInfo = {
			sequenceSubscriptionKey: {
				absolutePath: filePath,
				nodePath: node.nodePath,
				sequenceKeys: [],
				effectKeys: [],
				videoConfigValues: null,
			},
			auxiliaryKeys: [],
			index: 0,
			numberOfSequencesWithThisNodePath: count,
			supportsEffects: true,
		};
		return Array.from({length: count}, (_, instance) => ({
			name,
			node,
			nodePathInfo,
			sequence: {
				...({
					controls: {
						schema: {},
						runtimeValues: {
							getSnapshot: () => ({durationInFrames}),
							subscribe: () => () => undefined,
						},
						videoConfigValues: null,
						overrideId: `${name}-${instance}`,
						supportsEffects: true,
						componentIdentity: node.componentIdentity,
						componentName: node.tagName,
					},
					displayName: name,
					documentationLink: null,
					duration: 30,
					effects: [],
					effectRuntimeValues: null,
					from: 0,
					sequencePlaybackRate: 1,
					playbackRateCurve: null,
					frozenFrame: null,
					getStack: () => null,
					id: `${name}-${instance}`,
					isInsideSeries: false,
					loopDisplay: undefined,
					parent: parent === null ? null : `${getName(source, parent)}-0`,
					postmountDisplay: null,
					premountDisplay: null,
					marker: null,
					refForOutline: null,
					showInTimeline: true,
					timelineOrder: null,
					trimBefore: null,
					type: 'sequence',
				} as TSequence),
				loopDisplay: undefined,
				timelineClock: null,
			},
			depth: 0,
			keyframeDisplayOffset: 0,
			keyframePlaybackRate: 1,
			sequenceFrameOffset: 0,
			cascadedStart: 0,
			localStart: 0,
			parentVisibleStart: 0,
			parentVisibleEnd: null,
		}));
	});
};

/** Studio's rows: one per repeated element, no <Series.Sequence> clips. */
const getRows = (layers: readonly Layer[]) => {
	const counts = new Map<string | null, number>();
	return layers
		.filter(
			(layer, index) =>
				layer.sequence.controls?.componentIdentity !== SERIES_SEQUENCE &&
				layers.findIndex((other) => other.node === layer.node) === index,
		)
		.map((layer) => {
			const siblingIndex = counts.get(layer.sequence.parent) ?? 0;
			counts.set(layer.sequence.parent, siblingIndex + 1);
			return {track: layer, siblingIndex};
		});
};

const nodeOf = (nodePathInfo: SequenceNodePathInfo) => ({
	filePath,
	nodePath: nodePathInfo.sequenceSubscriptionKey.nodePath,
});

// Node paths end with 'openingElement', the path of the element is one shorter.
const isAncestor = (ancestor: SequenceNodePath, path: SequenceNodePath) =>
	ancestor.length < path.length &&
	ancestor.slice(0, -1).every((segment, index) => segment === path[index]);

const namesInOrder = (source: string, names: readonly string[]) =>
	[...source.matchAll(/name="([^"]+)"/g)]
		.map((match) => match[1])
		.filter((name) => names.includes(name));

const getEffectsOf = (project: CodemodProject, nodePath: SequenceNodePath) =>
	getNodeProps({project, node: {filePath, nodePath}, keys: []}).effects;

const randomSelection = (random: Random, layers: readonly Layer[]) => {
	const items: EditorSelectionItem[] = [];
	for (const nodePathInfo of new Set(layers.map((l) => l.nodePathInfo))) {
		if (random.chance(0.25)) {
			items.push({type: 'sequence', nodePathInfo});
		}
	}

	if (random.chance(0.15) && layers.length > 0) {
		const layer = random.pick(layers);
		items.push(
			random.pick<EditorSelectionItem>([
				{
					type: 'sequence-effect',
					nodePathInfo: layer.nodePathInfo,
					i: random.int(0, 3),
				},
				{
					type: 'keyframe',
					nodePathInfo: {
						...layer.nodePathInfo,
						auxiliaryKeys: ['controls', 'opacity'],
					},
					frame: 10,
				},
				{type: 'marker', nodePathInfo: layer.nodePathInfo},
			]),
		);
	}

	return items;
};

// A selection holds each item once, and a repeated element has one row.
const randomEffectSelection = (random: Random, layers: readonly Layer[]) =>
	layers.flatMap((layer, layerIndex): EditorSelectionItem[] =>
		layers.findIndex((other) => other.node === layer.node) === layerIndex &&
		random.chance(0.3)
			? [-1, 0, 1, 2, 3].flatMap((i) =>
					random.chance(0.3)
						? [
								{
									type: 'sequence-effect' as const,
									nodePathInfo: {
										...layer.nodePathInfo,
										auxiliaryKeys: ['effects', String(i)],
									},
									i,
								},
							]
						: [],
				)
			: [],
	);

test(
	'the codemods write every duplication, deletion and reorder that the SDK allows',
	() => {
		const random = createRandom(7);
		const counts = new Map<string, number>();
		const count = (name: string) =>
			counts.set(name, (counts.get(name) ?? 0) + 1);
		const start = Date.now();

		for (let file = 0; file < fileCount; file++) {
			if (Date.now() - start > timeLimit) {
				throw new Error(`Only ${file} files within ${timeLimit} ms`);
			}

			const source = printFile(random);
			const project = {rootDir: '/', files: {[filePath]: source}};
			const layers = getLayers(project);
			const context = `${source}\n`;

			// Duplicating layers
			const duplication = getTimelineLayerDuplication({
				selectedItems: randomSelection(random, layers),
			});
			if (!duplication.canDuplicate) {
				count(`duplicate: ${duplication.reason}`);
			} else {
				const confirmed = random.chance(0.5);
				const infos = [
					...duplication.duplicate,
					...(confirmed ? duplication.needsConfirmation : []),
				];
				count(
					`duplicate: ${duplication.duplicate.length > 0 ? 'regular' : 'no regular'}, ${
						duplication.needsConfirmation.length > 0
							? confirmed
								? 'repeated confirmed'
								: 'repeated declined'
							: 'no repeated'
					}`,
				);
				const paths = infos.map(
					(info) => info.sequenceSubscriptionKey.nodePath,
				);
				const unique = [...new Set(paths.map((path) => JSON.stringify(path)))];
				const infinite = infos.some((info) =>
					layers.some(
						(layer) =>
							layer.nodePathInfo === info &&
							layer.sequence.controls?.runtimeValues.getSnapshot()
								.durationInFrames === Infinity,
					),
				);
				if (
					paths.some((path) => paths.some((other) => isAncestor(other, path)))
				) {
					count('duplicate: left out, parent and child (L4)');
				} else if (infinite) {
					count('duplicate: left out, infinite Series clip (L3)');
				} else if (unique.length > 0) {
					const result = duplicateNodes({
						project,
						nodes: infos.map(nodeOf),
					});
					const after = applyCodemodChanges(project, result.changes);
					const afterNodes = getNodes({project: after, filePath});
					expect({context, copies: result.duplicatedNodes.length}).toEqual({
						context,
						copies: unique.length,
					});
					for (const copy of result.duplicatedNodes) {
						expect(
							afterNodes.some(
								(node) =>
									JSON.stringify(node.nodePath) ===
									JSON.stringify(copy.nodePath),
							),
						).toBe(true);
					}

					count(
						`duplicate: written, ${Math.min(unique.length, 3)}${unique.length >= 3 ? '+' : ''} nodes`,
					);
				}
			}

			// Duplicating effects
			const effectSelection = randomEffectSelection(random, layers);
			const effectDuplication = getTimelineEffectDuplication({
				selectedItems: effectSelection,
				canDuplicateEffect: ({sequenceSubscriptionKey, effectIndex}) =>
					getEffectsOf(project, sequenceSubscriptionKey.nodePath)[effectIndex]
						?.canUpdate === true,
			});
			if (!effectDuplication.canDuplicate) {
				count(`duplicate effects: ${effectDuplication.reason}`);
			} else {
				const before = new Map(
					effectDuplication.effects.map(({nodePathInfo}) => [
						JSON.stringify(nodePathInfo.sequenceSubscriptionKey.nodePath),
						getEffectsOf(project, nodePathInfo.sequenceSubscriptionKey.nodePath)
							.length,
					]),
				);
				const result = duplicateEffects({
					project,
					effects: effectDuplication.effects.map(
						({nodePathInfo, effectIndex}) => ({
							...nodeOf(nodePathInfo),
							effectIndex,
						}),
					),
				});
				const after = applyCodemodChanges(project, result.changes);
				for (const [path, length] of before) {
					const added = effectDuplication.effects.filter(
						({nodePathInfo}) =>
							JSON.stringify(nodePathInfo.sequenceSubscriptionKey.nodePath) ===
							path,
					).length;
					expect({
						context,
						length: getEffectsOf(after, JSON.parse(path)).length,
					}).toEqual({context, length: length + added});
				}

				count(
					`duplicate effects: written, ${
						effectDuplication.effects.length <
						effectSelection.filter((item) => item.type === 'sequence-effect')
							.length
							? 'some left out'
							: 'all'
					}`,
				);
			}

			// Deleting
			const deletion = getTimelineDeletion({
				selectedItems: randomSelection(random, layers),
			});
			if (!deletion.canDelete) {
				count(`delete: ${deletion.reason}`);
			} else if (deletion.type !== 'layers') {
				count(`delete: ${deletion.type}`);
			} else {
				const result = deleteNodes({
					project,
					nodes: deletion.layers.map(nodeOf),
				});
				const after = applyCodemodChanges(project, result.changes).files[
					filePath
				];
				const deletedPaths = deletion.layers.map(
					(info) => info.sequenceSubscriptionKey.nodePath,
				);
				for (const layer of layers) {
					const path = layer.node.nodePath;
					const deleted = deletedPaths.some(
						(deletedPath) =>
							JSON.stringify(deletedPath) === JSON.stringify(path) ||
							isAncestor(deletedPath, path),
					);
					expect({
						context,
						name: layer.name,
						present: after.includes(`name="${layer.name}"`),
					}).toEqual({context, name: layer.name, present: !deleted});
				}

				count(
					`delete: layers${deletion.needsConfirmation.length > 0 ? ' with a repeated one' : ''}${
						deletedPaths.some((path) =>
							deletedPaths.some((other) => isAncestor(other, path)),
						)
							? ', parent and child'
							: ''
					}`,
				);
			}

			// Reordering rows
			const rows = getRows(layers);
			if (rows.length > 0) {
				const dragged = random.pick(rows);
				const selectedItems = randomSelection(random, layers);
				if (
					random.chance(0.5) &&
					!selectedItems.some(
						(item) =>
							item.type === 'sequence' &&
							item.nodePathInfo === dragged.track.nodePathInfo,
					)
				) {
					selectedItems.push({
						type: 'sequence',
						nodePathInfo: dragged.track.nodePathInfo,
					});
				}

				const reorder = getTimelineLayerReorderSources({
					nodePathInfo: dragged.track.nodePathInfo,
					parentId: dragged.track.sequence.parent,
					fileName: filePath,
					selectedItems,
					rows,
				});
				if (!reorder.canReorder) {
					count(`row drag: ${reorder.reason}`);
				} else {
					const target = random.pick(rows);
					const position = random.pick(['before', 'after'] as const);
					const drop = getTimelineLayerReorderTarget({
						sources: reorder.sources,
						nodePathInfo: target.track.nodePathInfo,
						parentId: target.track.sequence.parent,
						fileName: filePath,
						siblingIndex: target.siblingIndex,
						position,
					});
					if (!drop.canDrop) {
						count(`row drop: ${drop.reason}`);
					} else {
						const movedNames = reorder.rows.map((row) => row.track.name);
						const siblingNames = rows
							.filter(
								(row) =>
									row.track.sequence.parent === target.track.sequence.parent,
							)
							.map((row) => row.track.name);
						const result = reorderNodes({
							project,
							nodes: reorder.sources.sourceNodePaths.map((key) => ({
								filePath,
								nodePath: key.nodePath,
							})),
							target: nodeOf(target.track.nodePathInfo),
							position,
						});
						const after = applyCodemodChanges(project, result.changes).files[
							filePath
						];
						const expected = namesInOrder(source, siblingNames).filter(
							(name) => !movedNames.includes(name),
						);
						const sourceOrder = namesInOrder(source, movedNames);
						expected.splice(
							expected.indexOf(target.track.name) +
								(position === 'after' ? 1 : 0),
							0,
							...sourceOrder,
						);
						expect({context, order: namesInOrder(after, siblingNames)}).toEqual(
							{
								context,
								order: expected,
							},
						);
						count(
							`row drop: written, ${movedNames.length > 1 ? 'several' : 'one'} ${position}`,
						);
					}
				}
			}

			// Reordering <Series> clips
			const clips = layers.filter(
				(layer) =>
					layer.sequence.controls?.componentIdentity === SERIES_SEQUENCE,
			);
			if (clips.length > 0) {
				const dragged = random.pick(clips);
				const selectedItems: EditorSelectionItem[] = clips.flatMap((clip) =>
					random.chance(0.4)
						? [{type: 'sequence' as const, nodePathInfo: clip.nodePathInfo}]
						: [],
				);
				const extra = random.pick(layers).nodePathInfo;
				if (
					random.chance(0.2) &&
					!selectedItems.some(
						(item) => item.type === 'sequence' && item.nodePathInfo === extra,
					)
				) {
					selectedItems.push({type: 'sequence', nodePathInfo: extra});
				}

				const series = getTimelineSeriesReorderSources({
					items: layers,
					draggedItemId: dragged.sequence.id,
					selectedItems,
				});
				if (!series.canReorder) {
					count(`series drag: ${series.reason}`);
				} else {
					const {siblings, sourceInfos, sourceIndexes} = series.sources;
					const seamIndex = random.int(0, siblings.length);
					const drop = getTimelineSeriesReorderTarget({
						sources: series.sources,
						seamIndex,
					});
					if (!drop.canDrop) {
						count(`series drop: ${drop.reason}`);
					} else if (!drop.changesOrder || drop.item === null) {
						count('series drop: no change');
					} else {
						const result = reorderNodes({
							project,
							nodes: sourceInfos.map(nodeOf),
							target: nodeOf(drop.item.nodePathInfo),
							position: drop.position,
						});
						const after = applyCodemodChanges(project, result.changes).files[
							filePath
						];
						const names = siblings.map((sibling) => sibling.name);
						const moved = sourceIndexes.map((index) => names[index]);
						const expected = names.filter((name) => !moved.includes(name));
						expected.splice(
							Math.min(
								seamIndex -
									sourceIndexes.filter((index) => index < seamIndex).length,
								expected.length,
							),
							0,
							...names.filter((name) => moved.includes(name)),
						);
						const order = namesInOrder(after, names);
						expect({context, order}).toEqual({context, order: expected});
						const last = siblings.find(
							(sibling) => sibling.name === order.at(-1),
						);
						expect(
							siblings.every(
								(sibling) =>
									sibling === last ||
									sibling.sequence.controls?.runtimeValues.getSnapshot()
										.durationInFrames !== Infinity,
							),
						).toBe(true);
						count(
							`series drop: written, ${moved.length > 1 ? 'several' : 'one'} ${drop.position}`,
						);
					}
				}
			}
		}

		const occurrences = Object.fromEntries([...counts].sort());
		for (const name of [
			'duplicate: nothing-selected',
			'duplicate: written, 1 nodes',
			'duplicate: written, 2 nodes',
			'duplicate: left out, parent and child (L4)',
			'duplicate: left out, infinite Series clip (L3)',
			'duplicate effects: nothing-selected',
			'duplicate effects: not-editable',
			'duplicate effects: written, all',
			'duplicate effects: written, some left out',
			'delete: nothing-selected',
			'delete: mixed-selection',
			'delete: layers',
			'delete: layers with a repeated one',
			'delete: layers, parent and child',
			'delete: effects',
			'delete: keyframes',
			'row drag: not-sibling',
			'row drag: repeated',
			'row drop: is-source',
			'row drop: repeated',
			'row drop: not-sibling',
			'row drop: no-change',
			'row drop: written, one before',
			'row drop: written, one after',
			'row drop: written, several before',
			'row drop: written, several after',
			'series drag: not-sibling',
			'series drop: infinite-duration',
			'series drop: no change',
			'series drop: written, one before',
			'series drop: written, one after',
			'series drop: written, several before',
		]) {
			expect({name, occurs: (occurrences[name] ?? 0) > 0}).toEqual({
				name,
				occurs: true,
			});
		}
	},
	{timeout: timeLimit + 10_000},
);
