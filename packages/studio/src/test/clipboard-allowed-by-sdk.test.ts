import {expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	deleteEffects,
	getNodeProps,
	getNodes,
	pasteEffects,
	updateEffectProps,
	updateNodeProps,
	type CodemodProject,
} from '@remotion/codemods';
import {
	getTimelineCopy,
	getTimelineCut,
	getTimelineDeletion,
	getTimelineEffectDeletion,
	getTimelinePaste,
	type EditorLayer,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
	type TimelinePaste,
} from '@remotion/sdk';
import {
	Interactive,
	type InteractivitySchema,
	type InteractivitySchemaField,
} from 'remotion';

const fileCount = 900;
const filePath = '/Layers.tsx';

const layerSchema = {
	...Interactive.sequenceSchema,
	...Interactive.textSchema,
	playbackRate: {type: 'number', default: 1, hiddenFromList: false},
	size: {type: 'number', default: undefined, hiddenFromList: false},
} satisfies InteractivitySchema;
const amount = {
	type: 'number',
	default: 1,
	min: 0,
	hiddenFromList: false,
} satisfies InteractivitySchemaField;
const effectSchemas: Record<string, InteractivitySchema> = {
	brightness: {amount},
	blur: {
		radius: {type: 'number', default: undefined, hiddenFromList: false},
		horizontal: {type: 'boolean', default: true},
	},
	contrast: {amount},
	myEffect: {amount},
};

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

const printKeyframes = (values: readonly [string, string]) =>
	`interpolate(frame, [0, 20], [${values.join(', ')}])`;
const numbers = [
	'0.5',
	'1',
	'2',
	'-3',
	'width / 100',
	'random(1)',
	printKeyframes(['1', '4']),
	`interpolate(frame, [0, 12, 30], [0, 2, 1], {easing: [Easing.bezier(0.2, 0, 0.4, 1), Easing.linear], extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})`,
] as const;

const printEffect = (random: Random) => {
	const value = random.pick(numbers);
	return random.pick([
		`brightness({amount: ${value}})`,
		'brightness({})',
		`blur({radius: ${value}})`,
		`blur({radius: ${value}, horizontal: false})`,
		'blur({radius: 2, ...rest})',
		`contrast({amount: ${value}})`,
		'contrast()',
		'myEffect({amount: 2})',
		'flag ? brightness({amount: 2}) : contrast({amount: 2})',
	]);
};

const printLayer = (random: Random) => {
	const style = [
		random.pick(['', `opacity: ${random.pick(numbers)}`]),
		random.pick([
			'',
			"rotate: '20deg'",
			`rotate: ${printKeyframes(["'0deg'", "'90deg'"])}`,
		]),
	].filter(Boolean);
	const attributes = [
		random.pick([
			'',
			`playbackRate={${random.pick(['2', '0.5', 'width / 960'])}}`,
		]),
		random.pick(['', `size={${random.pick(numbers)}}`]),
		style.length === 0 ? '' : `style={{${style.join(', ')}}}`,
		random.pick([true, true, true, false])
			? `effects={[${Array.from({length: random.int(0, 4)}, () =>
					printEffect(random),
				).join(', ')}]}`
			: '',
	]
		.filter(Boolean)
		.join(' ');
	return `<Solid ${attributes} />`;
};

const printFile = (random: Random) =>
	`import {Easing, interpolate, random, Solid, useCurrentFrame, useVideoConfig} from 'remotion';
import {brightness} from '@remotion/effects/brightness';
import {blur} from '@remotion/effects/blur';
import {contrast} from '@remotion/effects/contrast';
import {myEffect} from './my-effect';

export const Layers: React.FC<{flag: boolean}> = ({flag, ...rest}) => {
	const frame = useCurrentFrame();
	const {width} = useVideoConfig();
	return (
		<>
			${Array.from({length: random.int(1, 3)}, () => printLayer(random)).join('\n\t\t\t')}
		</>
	);
};
`;

const layerKeys = ['style.opacity', 'style.rotate', 'playbackRate', 'size'];

const readNode = (
	project: CodemodProject,
	nodePathInfo: SequenceNodePathInfo,
) =>
	getNodeProps({
		project,
		node: {filePath, nodePath: nodePathInfo.sequenceSubscriptionKey.nodePath},
		keys: layerKeys,
	});

const getEffectsOf = (
	project: CodemodProject,
	nodePathInfo: SequenceNodePathInfo,
) =>
	readNode(project, nodePathInfo).effects.map((effect) =>
		effect.canUpdate
			? {callee: effect.callee, props: effect.props}
			: {reason: effect.reason},
	);

const getSource = (project: CodemodProject) => {
	const layers = getNodes({project, filePath})
		.filter((node) => node.tagName === 'Solid')
		.map((node): EditorLayer => {
			const nodePathInfo: SequenceNodePathInfo = {
				sequenceSubscriptionKey: {
					absolutePath: filePath,
					nodePath: node.nodePath,
					sequenceKeys: [],
					effectKeys: [],
					videoConfigValues: {
						fps: 30,
						width: 1920,
						height: 1080,
						durationInFrames: 300,
					},
				},
				auxiliaryKeys: [],
				index: 0,
				numberOfSequencesWithThisNodePath: 1,
				supportsEffects: true,
			};
			return {
				sequence: {
					controls: {schema: layerSchema},
					effects: readNode(project, nodePathInfo).effects.map((effect) => ({
						schema: effect.canUpdate ? effectSchemas[effect.callee] : {},
					})),
					loopDisplay: undefined,
					sequencePlaybackRate: 1,
					playbackRateCurve: null,
					trimBefore: null,
				} as unknown as EditorLayer['sequence'],
				depth: 0,
				nodePathInfo,
				keyframeDisplayOffset: 0,
				keyframePlaybackRate: 1,
				sequenceFrameOffset: 0,
				cascadedStart: 0,
				localStart: 0,
				parentVisibleStart: 0,
				parentVisibleEnd: null,
			};
		});
	return {
		layers,
		getSourceStatus: ({
			nodePathInfo,
		}: {
			nodePathInfo: SequenceNodePathInfo;
		}) => ({
			...readNode(project, nodePathInfo),
			effectSchemas: null,
		}),
	};
};

const kinds = ['layer', 'prop', 'effect', 'effect-prop', 'all'] as const;

const targetKinds = {
	effects: ['layer', 'effect', 'all'],
	'layer-prop': ['layer', 'prop'],
	'effect-prop': ['effect', 'effect-prop'],
} as const;

const pickSelection = (
	random: Random,
	{layers}: {layers: readonly EditorLayer[]},
	kind: (typeof kinds)[number],
) => {
	return Array.from(
		{length: random.pick([1, 1, 1, 2, 3])},
		(): EditorSelectionItem => {
			const {nodePathInfo, sequence} = random.pick(layers);
			const i = random.int(0, Math.max(0, sequence.effects.length - 1));
			if (kind === 'layer')
				return {type: 'sequence', nodePathInfo: nodePathInfo!};
			if (kind === 'all')
				return {type: 'sequence-all-effects', nodePathInfo: nodePathInfo!};
			if (kind === 'effect')
				return {type: 'sequence-effect', nodePathInfo: nodePathInfo!, i};
			return kind === 'prop'
				? {
						type: 'sequence-prop',
						nodePathInfo: nodePathInfo!,
						key: random.pick(layerKeys),
					}
				: {
						type: 'sequence-effect-prop',
						nodePathInfo: nodePathInfo!,
						i,
						key: random.pick([
							...Object.keys(sequence.effects[i]?.schema ?? {}),
							'amount',
						]),
					};
		},
	);
};

const applyPaste = (
	project: CodemodProject,
	paste: Extract<TimelinePaste, {canPaste: true}>,
): CodemodProject => {
	const toNode = ({sequenceSubscriptionKey}: SequenceNodePathInfo) => ({
		filePath: sequenceSubscriptionKey.absolutePath,
		nodePath: sequenceSubscriptionKey.nodePath,
	});
	if (paste.type === 'effects') {
		return applyCodemodChanges(
			project,
			pasteEffects({
				project,
				node: toNode(paste.nodePathInfo),
				effects: paste.effects,
				mode: paste.mode,
				insertAtIndices: paste.insertAtIndices,
			}).changes,
		);
	}

	let current = project;
	if (paste.type === 'layer-prop') {
		for (const {nodePathInfo, schema, update} of paste.changes) {
			current = applyCodemodChanges(
				current,
				updateNodeProps({
					project: current,
					node: toNode(nodePathInfo),
					updates: [update],
					schema,
				}).changes,
			);
		}

		return current;
	}

	for (const {nodePathInfo, effectIndex, schema, update} of paste.changes) {
		current = applyCodemodChanges(
			current,
			updateEffectProps({
				project: current,
				effect: {...toNode(nodePathInfo), effectIndex},
				updates: [update],
				schema,
			}).changes,
		);
	}

	return current;
};

test('the codemods accept every copy, cut and paste that the SDK allows', () => {
	const random = createRandom(7);
	const occurrences = new Map<string, number>();
	const count = (name: string) =>
		occurrences.set(name, (occurrences.get(name) ?? 0) + 1);

	for (let index = 0; index < fileCount; index++) {
		const project = {rootDir: '/', files: {[filePath]: printFile(random)}};
		const context = project.files[filePath];
		const source = getSource(project);
		const selectedItems = pickSelection(
			random,
			source,
			random.pick([...kinds, 'prop', 'effect-prop', 'effect-prop']),
		);
		const cut = getTimelineCut({...source, selectedItems});
		count(cut.canCut ? 'cut' : `cut: ${cut.reason}`);
		if (cut.canCut) {
			const deletion = getTimelineDeletion({selectedItems: cut.selectedItems});
			expect(deletion, context).toMatchObject({type: 'effects'});
			const effects = getTimelineEffectDeletion({
				selectedItems: cut.selectedItems,
				getEffects: ({nodePath}) =>
					getNodeProps({
						project,
						node: {filePath, nodePath},
						keys: [],
					}).effects.map((effect) => ({canDelete: effect.canUpdate})),
			});
			if (!effects.canDelete) {
				// Everything is selected, and there is no effect.
				expect(effects.reason, context).toBe('nothing-selected');
				count('cut: a layer without effects');
			} else {
				const afterCut = applyCodemodChanges(
					project,
					deleteEffects({
						project,
						effects: effects.effects.map(
							({sequenceSubscriptionKey, effectIndex}) => ({
								filePath,
								nodePath: sequenceSubscriptionKey.nodePath,
								effectIndex,
							}),
						),
					}).changes,
				);
				const [cutItem] = cut.selectedItems;
				if (cutItem.type === 'guide') continue;
				const {nodePathInfo} = cutItem;
				const onto = {type: 'sequence' as const, nodePathInfo};
				const back = getTimelinePaste({
					...getSource(afterCut),
					text: cut.text,
					html: cut.html,
					selectedItems: [onto],
				});
				if (!back.canPaste || back.type !== 'effects') {
					throw new Error(`Cannot paste the cut effects: ${context}`);
				}

				const layerCount = new Set(
					cut.selectedItems.map(
						(item) =>
							item.type !== 'guide' &&
							JSON.stringify(
								item.nodePathInfo.sequenceSubscriptionKey.nodePath,
							),
					),
				).size;
				if (layerCount === 1) {
					expect(
						getEffectsOf(applyPaste(afterCut, back), nodePathInfo),
						context,
					).toEqual(getEffectsOf(project, nodePathInfo));
					count(`cut and pasted back: ${back.mode}`);
				} else {
					count('cut: several layers');
				}
			}
		}

		const copy = getTimelineCopy({...source, selectedItems});
		if (!copy.canCopy) {
			count(`copy ${copy.type}: ${copy.reason}`);
			continue;
		}

		count(`copy ${copy.type}`);
		for (let attempt = 0; attempt < 4; attempt++) {
			const paste = getTimelinePaste({
				...source,
				text: copy.text,
				html: '',
				selectedItems: pickSelection(
					random,
					source,
					random.pick([
						...kinds,
						...targetKinds[copy.type],
						...targetKinds[copy.type],
						...targetKinds[copy.type],
					]),
				),
			});
			if (!paste.canPaste) {
				count(`paste ${paste.type}: ${paste.reason}`);
				continue;
			}

			const pasted = applyPaste(project, paste);
			const afterSource = getSource(pasted);
			if (paste.type === 'effects') {
				const before =
					paste.mode === 'replace'
						? []
						: getEffectsOf(project, paste.nodePathInfo);
				expect(
					getEffectsOf(pasted, paste.nodePathInfo).map((effect) =>
						'callee' in effect ? effect.callee : effect.reason,
					),
					context,
				).toEqual([
					...before.map((effect) =>
						'callee' in effect ? effect.callee : effect.reason,
					),
					...paste.effects.map(({callee}) => callee),
				]);
				const again = getTimelineCopy({
					...afterSource,
					selectedItems: paste.effects.map((_, i) => ({
						type: 'sequence-effect',
						nodePathInfo: paste.nodePathInfo,
						i: before.length + i,
					})),
				});
				if (paste.effects.length > 0) {
					expect(
						again.canCopy && JSON.parse(again.text).effects,
						context,
					).toEqual(paste.effects);
				}

				count(`paste effects: ${paste.mode}`);
				continue;
			}

			// Copying each target again gives the same value.
			for (const change of paste.changes) {
				const again = getTimelineCopy({
					...afterSource,
					selectedItems: [
						'effectIndex' in change
							? {
									type: 'sequence-effect-prop',
									nodePathInfo: change.nodePathInfo,
									i: change.effectIndex,
									key: change.update.key,
								}
							: {
									type: 'sequence-prop',
									nodePathInfo: change.nodePathInfo,
									key: change.update.key,
								},
					],
				});
				const {param} = JSON.parse(copy.text);
				if (
					param.type === 'static' &&
					param.value === change.update.defaultValue
				) {
					// A default value is not written.
					expect(again, context).toMatchObject({reason: 'not-copyable'});
					count(`paste ${paste.type}: the default`);
				} else {
					expect(
						again.canCopy && JSON.parse(again.text).param,
						context,
					).toEqual(param);
					count(`paste ${paste.type}: ${param.type}`);
				}
			}

			count(
				`paste ${paste.type}: ${paste.changes.length > 1 ? 'several targets' : 'one target'}`,
			);
		}
	}

	const expected = [
		'cut',
		'cut: a layer without effects',
		'cut: several layers',
		'cut: not-copyable',
		'cut: unsupported-import',
		'cut and pasted back: append',
		'cut and pasted back: replace',
		'copy null: nothing-selected',
		'copy effects',
		'copy effects: not-copyable',
		'copy effects: unsupported-import',
		'copy layer-prop',
		'copy layer-prop: not-copyable',
		'copy layer-prop: multiple-selected',
		'copy effect-prop',
		'copy effect-prop: not-copyable',
		'copy effect-prop: multiple-selected',
		'paste effects: append',
		'paste effects: replace',
		'paste effects: nothing-selected',
		'paste effects: multiple-layers',
		'paste layer-prop: static',
		'paste layer-prop: keyframed',
		'paste layer-prop: the default',
		'paste layer-prop: several targets',
		'paste layer-prop: nothing-selected',
		'paste layer-prop: different-prop',
		'paste layer-prop: not-editable',
		'paste effect-prop: static',
		'paste effect-prop: keyframed',
		'paste effect-prop: the default',
		'paste effect-prop: several targets',
		'paste effect-prop: nothing-selected',
		'paste effect-prop: different-prop',
		'paste effect-prop: different-effect',
		'paste effect-prop: not-editable',
	];
	for (const name of expected) {
		expect(occurrences.get(name) ?? 0, name).toBeGreaterThan(0);
	}
}, 60_000);
