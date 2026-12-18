import {expect, test} from 'bun:test';
import {
	addEffect,
	applyCodemodChanges,
	deleteEffects,
	getNodeProps,
	getNodes,
	reorderEffects,
	type CodemodProject,
} from '@remotion/codemods';
import {
	getEditorSequenceReorderInsertionIndex,
	getEffectAddition,
	getEffectCatalog,
	getTimelineEffectDeletion,
	getTimelineEffectReorderSelection,
	type EditorSelectionItem,
} from '@remotion/sdk';
import type {SequencePropsSubscriptionKey, TSequence} from 'remotion';

const fileCount = 1500;
const filePath = '/Layers.tsx';

// A JSX spread after `effects` is left out: getNodeProps() reports its effects
// as editable, but the codemods refuse to change them.
// https://github.com/remotion-dev/remotion/issues/14355 covers it.
const effectSources = [
	'brightness({amount: 0.5})',
	'invert()',
	'invert({})',
	'blur({radius: width / 100})',
	'glow({strength: 2})',
	'...shared',
	'shared[0]',
	'flag ? invert() : blur({radius: 2})',
	'myEffect',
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
	return {pick, int};
};

type Random = ReturnType<typeof createRandom>;

const printLayer = (random: Random, depth: number): string => {
	const tag = random.pick(['Solid', 'Custom', 'Sequence']);
	const effects = random.pick(['inline', 'inline', 'inline', 'none', 'shared']);
	const attributes = [
		random.pick(['', '{...rest}']),
		effects === 'none'
			? ''
			: effects === 'shared'
				? 'effects={shared}'
				: `effects={[${Array.from({length: random.int(0, 4)}, () =>
						random.pick(effectSources),
					).join(', ')}]}`,
	]
		.filter(Boolean)
		.join(' ');
	const child =
		depth === 0 && random.pick([true, false]) ? printLayer(random, 1) : '';
	return `<${tag} ${attributes}>${child}</${tag}>`;
};

const printFile = (random: Random) =>
	`import {Sequence, Solid, useVideoConfig} from 'remotion';
import {brightness} from '@remotion/effects/brightness';
import {blur} from '@remotion/effects/blur';
import {invert} from '@remotion/effects/invert';
import {Custom, glow, myEffect} from './Custom';

const shared = [brightness({amount: 0.5})];

export const Layers: React.FC<{flag: boolean}> = ({flag, ...rest}) => {
	const {width} = useVideoConfig();
	return (
		<>
			${Array.from({length: random.int(1, 3)}, () => printLayer(random, 0)).join('\n\t\t\t')}
		</>
	);
};
`;

const toKey = (
	nodePath: (string | number)[],
): SequencePropsSubscriptionKey => ({
	absolutePath: filePath,
	nodePath,
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
});

const getStatuses = (
	project: CodemodProject,
	key: SequencePropsSubscriptionKey,
) =>
	getNodeProps({
		project,
		node: {filePath, nodePath: key.nodePath},
		keys: [],
	}).effects;

const describeEffects = (
	project: CodemodProject,
	key: SequencePropsSubscriptionKey,
) =>
	getStatuses(project, key).map((effect) =>
		effect.canUpdate
			? `${effect.callee}(${Object.keys(effect.props).join()})`
			: effect.reason,
	);

const makeEffectItem = (
	key: SequencePropsSubscriptionKey,
	i: number,
): Extract<EditorSelectionItem, {type: 'sequence-effect'}> => ({
	type: 'sequence-effect',
	nodePathInfo: {
		sequenceSubscriptionKey: key,
		auxiliaryKeys: ['effects', String(i)],
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: true,
	},
	i,
});

test('deleteEffects() and reorderEffects() accept every deletion and reorder that the SDK allows', () => {
	const random = createRandom(7);
	const occurrences = new Map<string, number>();
	const count = (name: string) =>
		occurrences.set(name, (occurrences.get(name) ?? 0) + 1);

	for (let index = 0; index < fileCount; index++) {
		const project = {rootDir: '/', files: {[filePath]: printFile(random)}};
		const context = project.files[filePath];
		const keys = getNodes({project, filePath})
			.filter((node) => node.tagName !== 'React.Fragment')
			.map((node) => toKey(node.nodePath));
		const unknownKey = toKey(['program', 'body', 99]);
		const getEffects = (key: SequencePropsSubscriptionKey) =>
			keys.some(
				(candidate) =>
					JSON.stringify(candidate.nodePath) === JSON.stringify(key.nodePath),
			)
				? getStatuses(project, key).map((effect) => ({
						canDelete: effect.canUpdate,
					}))
				: null;

		const selectedItems = Array.from(
			{length: random.int(0, 4)},
			(): EditorSelectionItem => {
				const key = random.pick([...keys, ...keys, unknownKey]);
				const kind = random.pick(['effect', 'effect', 'all', 'layer']);
				if (kind === 'layer') {
					return {
						type: 'sequence',
						nodePathInfo: makeEffectItem(key, 0).nodePathInfo,
					};
				}

				return kind === 'all'
					? {
							type: 'sequence-all-effects',
							nodePathInfo: {
								...makeEffectItem(key, 0).nodePathInfo,
								auxiliaryKeys: ['effects'],
							},
						}
					: makeEffectItem(key, random.int(-1, 4));
			},
		);

		const deletion = getTimelineEffectDeletion({selectedItems, getEffects});
		if (!deletion.canDelete) {
			count(`nothing deleted: ${deletion.reason}`);
		} else {
			const before = new Map(
				deletion.effects.map(({sequenceSubscriptionKey: key}) => [
					JSON.stringify(key.nodePath),
					describeEffects(project, key),
				]),
			);
			const result = deleteEffects({
				project,
				effects: deletion.effects.map(
					({sequenceSubscriptionKey, effectIndex}) => ({
						filePath,
						nodePath: sequenceSubscriptionKey.nodePath,
						effectIndex,
					}),
				),
			});
			const after = applyCodemodChanges(project, result.changes);
			for (const [nodePath, effects] of before) {
				const deleted = deletion.effects
					.filter(
						({sequenceSubscriptionKey}) =>
							JSON.stringify(sequenceSubscriptionKey.nodePath) === nodePath,
					)
					.map(({effectIndex}) => effectIndex);
				expect(
					describeEffects(after, toKey(JSON.parse(nodePath))),
					context,
				).toEqual(effects.filter((_, i) => !deleted.includes(i)));
				count(`deleted ${deleted.length} of ${effects.length}`);
			}

			count(`deleted on ${before.size} layers`);
			if (
				selectedItems.some(
					(item) =>
						item.type === 'sequence-effect' &&
						getEffects(item.nodePathInfo.sequenceSubscriptionKey)?.[item.i]
							?.canDelete !== true,
				)
			) {
				count('deleted next to a selected effect that cannot be deleted');
			}
		}

		for (const item of selectedItems) {
			if (item.type === 'guide') continue;
			const effects = getEffects(item.nodePathInfo.sequenceSubscriptionKey);
			if (item.type === 'sequence') count('selected: a layer');
			else if (effects === null) count('selected: a layer that is not found');
			else if (item.type === 'sequence-all-effects')
				count(`selected: all ${effects.length === 0 ? 'of none' : 'effects'}`);
			else if (item.type === 'sequence-effect')
				count(
					effects[item.i] === undefined
						? 'selected: a position that does not exist'
						: effects[item.i].canDelete
							? 'selected: an editable effect'
							: 'selected: an effect that cannot be deleted',
				);
		}

		const reorderKey = random.pick(keys);
		const reorderedEffects = getEffects(reorderKey) ?? [];
		if (reorderedEffects.length < 2) {
			count('reorder: fewer than two effects');
			continue;
		}

		const dragged = makeEffectItem(
			reorderKey,
			random.int(0, reorderedEffects.length - 1),
		);
		const sourceIndexes = getTimelineEffectReorderSelection({
			draggedItem: dragged,
			selectedItems: [
				dragged,
				...selectedItems.filter((item) => item.type === 'sequence-effect'),
			],
		});
		const toIndex = getEditorSequenceReorderInsertionIndex({
			sourceIndexes,
			targetIndex: random.int(0, reorderedEffects.length - 1),
			position: random.pick(['before', 'after'] as const),
		});
		if (toIndex === null) {
			count('reorder: no move');
			continue;
		}

		if (sourceIndexes.some((i) => reorderedEffects[i]?.canDelete !== true)) {
			count('reorder: an effect that cannot be moved');
			continue;
		}

		const order = describeEffects(project, reorderKey);
		const moved = sourceIndexes.map((i) => order[i]);
		const rest = order.filter((_, i) => !sourceIndexes.includes(i));
		const reorder = reorderEffects({
			project,
			effects: sourceIndexes.map((effectIndex) => ({
				filePath,
				nodePath: reorderKey.nodePath,
				effectIndex,
			})),
			toIndex,
		});
		expect(
			describeEffects(
				applyCodemodChanges(project, reorder.changes),
				reorderKey,
			),
			context,
		).toEqual([...rest.slice(0, toIndex), ...moved, ...rest.slice(toIndex)]);
		count(`reorder: ${sourceIndexes.length} effects moved`);
	}

	const expected = [
		'nothing deleted: nothing-selected',
		'nothing deleted: not-editable',
		'deleted on 1 layers',
		'deleted on 2 layers',
		'deleted next to a selected effect that cannot be deleted',
		'selected: a layer',
		'selected: a layer that is not found',
		'selected: all of none',
		'selected: all effects',
		'selected: a position that does not exist',
		'selected: an editable effect',
		'selected: an effect that cannot be deleted',
		'reorder: no move',
		'reorder: an effect that cannot be moved',
		'reorder: 1 effects moved',
		'reorder: 2 effects moved',
	];
	for (const name of expected) {
		expect(occurrences.get(name) ?? 0, name).toBeGreaterThan(0);
	}
}, 30_000);

const makeSequence = (random: Random): TSequence => {
	const base = {
		sequencePlaybackRate: 1,
		playbackRateCurve: null,
		from: 0,
		trimBefore: null,
		duration: 30,
		id: 'layer',
		displayName: 'Layer',
		documentationLink: null,
		parent: null,
		showInTimeline: true,
		timelineOrder: 0,
		loopDisplay: undefined,
		getStack: () => null,
		marker: random.pick([
			null,
			null,
			null,
			{color: 'red', durationInFrames: 1, children: 'Intro'},
		]),
		timelineTrack: random.pick([
			undefined,
			undefined,
			{id: 'track', name: 'Track', role: 'clip' as const, seriesOffset: null},
			{
				id: 'track',
				name: 'Track',
				role: 'transition' as const,
				seriesOffset: null,
			},
		]),
		refForOutline: null,
		isInsideSeries: false,
		premountDisplay: null,
		postmountDisplay: null,
		controls: null,
		effects: [],
		effectRuntimeValues: null,
		frozenFrame: null,
	};
	const media = {
		src: 'media.mp4',
		muted: false,
		startMediaFrom: 0,
		mediaFrameAtSequenceZero: null,
		playbackRate: 1,
		frozenMediaFrame: null,
		loopVolumeCurveBehavior: 'repeat' as const,
	};
	return random.pick<TSequence>([
		{...base, type: 'sequence'},
		{...base, type: 'sequence'},
		{...base, type: 'video', ...media},
		{...base, type: 'image', src: 'image.png', animated: null},
		{...base, type: 'audio', ...media},
	]);
};

// Left out, because addEffect() refuses them although getEffectAddition()
// allows them: a JSX spread after `effects`
// (https://github.com/remotion-dev/remotion/issues/14355 covers it) and
// `effects` that are not an inline array, such as `effects={shared}`
// (https://github.com/remotion-dev/remotion/issues/14356 covers it).
const printAdditionFile = (random: Random) => {
	const layers = Array.from({length: random.int(1, 3)}, () => {
		const tag = random.pick(['Solid', 'Custom', 'Sequence']);
		const effectsAttribute = random.pick([true, true, false])
			? `effects={[${Array.from({length: random.int(0, 3)}, () =>
					random.pick(effectSources),
				).join(', ')}]}`
			: '';
		const spread = random.pick(['', 'before']);
		return `<${tag} ${[
			spread === 'before' ? '{...rest}' : '',
			effectsAttribute,
			spread === 'after' ? '{...rest}' : '',
		]
			.filter(Boolean)
			.join(' ')} />`;
	});
	return `import {Sequence, Solid, useVideoConfig} from 'remotion';
import {brightness} from '@remotion/effects/brightness';
import {blur} from '@remotion/effects/blur';
import {invert} from '@remotion/effects/invert';
import {Custom, glow, myEffect} from './Custom';

const shared = [brightness({amount: 0.5})];

export const Layers: React.FC<{flag: boolean}> = ({flag, ...rest}) => {
	const {width} = useVideoConfig();
	return (
		<Sequence>
			${layers.join('\n\t\t\t')}
		</Sequence>
	);
};
`;
};

test('addEffect() accepts every addition that getEffectAddition() allows', () => {
	const random = createRandom(11);
	const catalog = getEffectCatalog();
	const occurrences = new Map<string, number>();
	const count = (name: string) =>
		occurrences.set(name, (occurrences.get(name) ?? 0) + 1);

	for (let index = 0; index < 1000; index++) {
		const project = {
			rootDir: '/',
			files: {[filePath]: printAdditionFile(random)},
		};
		const context = project.files[filePath];
		// The first node is the <Sequence> around the layers.
		const node = random.pick(getNodes({project, filePath}).slice(1));
		const supportsEffects = random.pick([true, true, false]);
		const nodePathInfo = random.pick([
			null,
			{
				...makeEffectItem(toKey(node.nodePath), 0).nodePathInfo,
				auxiliaryKeys: [],
				supportsEffects,
			},
			{
				...makeEffectItem(toKey(node.nodePath), 0).nodePathInfo,
				auxiliaryKeys: [],
				supportsEffects,
			},
		]);
		const addition = getEffectAddition({
			sequence: makeSequence(random),
			nodePathInfo,
		});
		if (!addition.canAdd || nodePathInfo === null) {
			count(`not added: ${addition.canAdd ? 'no node' : addition.reason}`);
			continue;
		}

		const item = random.pick(catalog);
		const before = describeEffects(project, toKey(node.nodePath));
		const result = addEffect({
			project,
			node,
			importName: item.effect.name,
			importPath: item.effect.importPath,
			props: item.effect.config,
			// Studio measures the element before it wraps it.
			wrapInHtmlInCanvas: supportsEffects
				? null
				: {
						measuredSize: {
							width: 100,
							height: 100,
							display: 'block',
							verticalAlign: null,
						},
						from: 0,
						durationInFrames: 30,
						trimBefore: 0,
					},
		});
		const added = `${item.effect.name}(${Object.keys(item.effect.config).join()})`;
		expect(
			describeEffects(
				applyCodemodChanges(project, result.changes),
				toKey(result.insertedEffect.nodePath),
			),
			context,
		).toEqual(supportsEffects ? [...before, added] : [added]);
		count(
			`added ${supportsEffects ? 'to the layer' : 'with a wrapper'}${
				before.length > 0 ? ' next to effects' : ''
			}`,
		);
		if (/\{\.\.\.rest\}/.test(context)) count('added next to a JSX spread');
	}

	const expected = [
		'not added: not-linked-to-source',
		'not added: audio',
		'not added: marker',
		'not added: transition',
		'added to the layer',
		'added to the layer next to effects',
		'added with a wrapper',
		'added next to a JSX spread',
	];
	for (const name of expected) {
		expect(occurrences.get(name) ?? 0, name).toBeGreaterThan(0);
	}
}, 30_000);

test('addEffect() accepts every effect of getEffectCatalog() with its props', () => {
	for (const tag of ['Solid', 'Custom']) {
		const project = {
			rootDir: '/',
			files: {
				[filePath]: `import {Solid} from 'remotion';
import {invert} from '@remotion/effects/invert';
import {Custom} from './Custom';

export const Layers = () => <${tag} effects={[invert()]} />;
`,
			},
		};
		const [node] = getNodes({project, filePath});
		for (const item of getEffectCatalog()) {
			const result = addEffect({
				project,
				node,
				importName: item.effect.name,
				importPath: item.effect.importPath,
				props: item.effect.config,
				wrapInHtmlInCanvas: null,
			});
			const {effects} = getNodeProps({
				project: applyCodemodChanges(project, result.changes),
				node,
				keys: [],
			});
			expect(effects.map((effect) => effect.canUpdate)).toEqual([true, true]);
			expect(
				effects[1].canUpdate ? Object.keys(effects[1].props) : null,
				item.id,
			).toEqual(Object.keys(item.effect.config));
		}
	}
});
