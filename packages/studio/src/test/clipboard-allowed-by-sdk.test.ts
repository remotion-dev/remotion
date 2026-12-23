import {expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	deleteEffects,
	getNodeProps,
	getNodes,
	pasteEffects,
	updateEffectKeyframes,
	updateEffectProps,
	updateNodeKeyframes,
	updateNodeProps,
	type CodemodProject,
} from '@remotion/codemods';
import {
	getEditorKeyframes,
	getEditorPropStatuses,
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
	effectKeys?: string[][],
) =>
	getNodeProps({
		project,
		node: {filePath, nodePath: nodePathInfo.sequenceSubscriptionKey.nodePath},
		keys: layerKeys,
		effectKeys,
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

const getSource = (
	project: CodemodProject,
	keyframeDisplayOffset = 0,
	keyframePlaybackRate = 1,
) => {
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
				keyframeDisplayOffset,
				keyframePlaybackRate,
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
			effectKeys,
		}: {
			nodePathInfo: SequenceNodePathInfo;
			effectKeys: string[][] | undefined;
		}) => ({
			...readNode(project, nodePathInfo, effectKeys),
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
	if (paste.type === 'keyframes' || paste.type === 'easing') {
		for (const change of paste.changes) {
			const {nodePathInfo, effectIndex, schema} = change;
			const node = toNode(nodePathInfo);
			const options = {
				project: current,
				updates: [change],
				schema,
				videoConfig:
					nodePathInfo.sequenceSubscriptionKey.videoConfigValues ?? undefined,
			};
			current = applyCodemodChanges(
				current,
				effectIndex === null
					? updateNodeKeyframes({...options, node}).changes
					: updateEffectKeyframes({...options, effect: {...node, effectIndex}})
							.changes,
			);
		}

		return current;
	}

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
					playheadFrame: 0,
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

		if (copy.type === 'keyframes' || copy.type === 'easing') {
			throw new Error('No keyframes or easings are selected');
		}

		count(`copy ${copy.type}`);
		for (let attempt = 0; attempt < 4; attempt++) {
			const paste = getTimelinePaste({
				...source,
				playheadFrame: 0,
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
			if (paste.type === 'keyframes' || paste.type === 'easing') {
				throw new Error('No keyframes or easings were copied');
			}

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

/** The rows of the timeline that a layer has, with the keyframes on them. */
const getRows = (project: CodemodProject, {layers}: {layers: EditorLayer[]}) =>
	layers.flatMap((layer) => {
		const nodePathInfo = layer.nodePathInfo!;
		const {props, effects} = readNode(project, nodePathInfo);
		const videoConfig = nodePathInfo.sequenceSubscriptionKey.videoConfigValues;
		const fields = [
			{effectIndex: null, props},
			...effects.map((effect) => ({
				effectIndex: effect.effectIndex,
				props: effect.canUpdate ? effect.props : {},
			})),
		];
		return fields.flatMap(({effectIndex, props: written}) =>
			Object.entries(
				getEditorPropStatuses({
					props: written,
					videoConfig,
					includeCallbackKeyframes: false,
				}),
			).map(([key, propStatus]) => {
				const rowInfo: SequenceNodePathInfo = {
					...nodePathInfo,
					auxiliaryKeys:
						effectIndex === null
							? ['controls', key]
							: ['effects', String(effectIndex), key],
				};
				const keyframes = getEditorKeyframes({track: layer, propStatus});
				return {
					name: JSON.stringify([
						nodePathInfo.sequenceSubscriptionKey.nodePath,
						effectIndex,
						key,
					]),
					frames: keyframes.map(({frame}) => frame),
					prop: (effectIndex === null
						? {type: 'sequence-prop', nodePathInfo, key}
						: {
								type: 'sequence-effect-prop',
								nodePathInfo,
								i: effectIndex,
								key,
							}) as EditorSelectionItem,
					keyframes: keyframes.map(
						({frame}): EditorSelectionItem => ({
							type: 'keyframe',
							nodePathInfo: rowInfo,
							frame,
						}),
					),
					easings: keyframes.slice(1).map(
						({frame}, segmentIndex): EditorSelectionItem => ({
							type: 'easing',
							nodePathInfo: rowInfo,
							fromFrame: keyframes[segmentIndex].frame,
							toFrame: frame,
							segmentIndex,
						}),
					),
				};
			}),
		);
	});

test('the codemods accept every copy and paste of keyframes and easings that the SDK allows', () => {
	const random = createRandom(11);
	const occurrences = new Map<string, number>();
	const count = (name: string) =>
		occurrences.set(name, (occurrences.get(name) ?? 0) + 1);
	const copyAgain = (
		source: ReturnType<typeof getSource>,
		selectedItems: EditorSelectionItem[],
	) => {
		const again = getTimelineCopy({...source, selectedItems});
		return again.canCopy ? JSON.parse(again.text) : again.reason;
	};

	for (let index = 0; index < 500; index++) {
		const project = {rootDir: '/', files: {[filePath]: printFile(random)}};
		const context = project.files[filePath];
		const timing = [random.pick([0, 0, 10]), random.pick([1, 1, 2])] as const;
		const source = getSource(project, ...timing);
		const rows = getRows(project, source);
		const animated = rows.filter(({keyframes}) => keyframes.length > 0);
		if (animated.length === 0) {
			count('no keyframes');
			continue;
		}

		const row = random.pick(animated);
		const start = random.int(0, row.keyframes.length - 1);
		const end = random.int(start, row.keyframes.length - 1);
		const kind = random.pick(['keyframes', 'keyframes', 'easing', 'mixed']);
		const selectedItems =
			kind === 'easing'
				? [
						random.pick(row.easings),
						...random.pick([
							[],
							[],
							[random.pick(random.pick(animated).easings)],
						]),
					]
				: [
						...row.keyframes.slice(start, end + 1),
						...random.pick([[], row.easings.slice(start, end)]),
						...(kind === 'mixed'
							? [random.pick([row.prop, random.pick(animated).keyframes[0]])]
							: []),
					];
		const copy = getTimelineCopy({...source, selectedItems});
		if (!copy.canCopy) {
			count(`copy ${copy.type}: ${copy.reason}`);
			continue;
		}

		count(`copy ${copy.type}`);
		const payload = JSON.parse(copy.text);
		for (let attempt = 0; attempt < 4; attempt++) {
			const target = random.pick(rows);
			const other = random.pick(rows);
			const animatedTarget = random.pick(animated);
			const [layerItem] = pickSelection(random, source, 'layer');
			const onto = random.pick<EditorSelectionItem[]>(
				copy.type === 'easing'
					? [
							animatedTarget.easings,
							[random.pick(animatedTarget.easings)],
							[
								random.pick(animatedTarget.easings),
								random.pick(random.pick(animated).easings),
							],
							// The keyframe after this easing was removed.
							[
								{
									...animatedTarget.easings[0],
									segmentIndex: animatedTarget.easings.length,
								} as EditorSelectionItem,
							],
							[target.prop],
						]
					: [
							[target.prop],
							[target.prop],
							animatedTarget.keyframes,
							[layerItem],
							[target.prop, other.prop],
							pickSelection(random, source, 'all'),
						],
			);
			const paste = getTimelinePaste({
				...source,
				text: copy.text,
				html: '',
				selectedItems: onto,
				playheadFrame: random.int(0, 20) * 2,
			});
			if (!paste.canPaste) {
				count(`paste ${paste.type}: ${paste.reason}`);
				continue;
			}

			if (
				paste.type !== copy.type ||
				(paste.type !== 'keyframes' && paste.type !== 'easing')
			) {
				throw new Error(`Pasted ${paste.type} for ${copy.type}`);
			}

			const pasted = applyPaste(project, paste);
			const afterSource = getSource(pasted, ...timing);
			const afterRows = new Map(
				getRows(pasted, afterSource).map((item) => [item.name, item]),
			);
			const changedNames = new Set<string>();
			for (const change of paste.changes) {
				const name = JSON.stringify([
					change.nodePathInfo.sequenceSubscriptionKey.nodePath,
					change.effectIndex,
					change.key,
				]);
				changedNames.add(name);
				const after = afterRows.get(name)!;
				if (change.operation.type === 'easing') {
					expect(
						copyAgain(afterSource, [
							after.easings[change.operation.segmentIndex],
						]).easing,
						context,
					).toEqual(payload.easing);
					count('paste easing');
					continue;
				}

				const frames = change.operation.keyframes.map(
					({displayFrame}) => displayFrame,
				);
				const first = after.frames.indexOf(frames[0]);
				// Nothing is left between the pasted keyframes.
				expect(
					after.frames.slice(first, first + frames.length),
					context,
				).toEqual(frames);
				const {keyframes, easing, fieldType} = copyAgain(
					afterSource,
					after.keyframes.slice(first, first + frames.length),
				);
				expect({keyframes, easing, fieldType}, context).toEqual({
					keyframes: payload.keyframes,
					easing: payload.easing,
					fieldType: payload.fieldType,
				});
				const before = rows.find((item) => item.name === name);
				count(
					`paste keyframes: ${change.effectIndex === null ? 'layer' : 'effect'}, ${
						before && before.frames.length > 0 ? 'keyframed' : 'static'
					}`,
				);
			}

			for (const {name, frames} of rows) {
				if (!changedNames.has(name)) {
					expect(afterRows.get(name)?.frames, context).toEqual(frames);
				}
			}
		}
	}

	const expected = [
		'copy keyframes',
		'copy keyframes: mixed-selection',
		'copy keyframes: not-continuous',
		'copy easing',
		'copy easing: multiple-selected',
		'paste keyframes: layer, static',
		'paste keyframes: layer, keyframed',
		'paste keyframes: effect, static',
		'paste keyframes: effect, keyframed',
		'paste keyframes: nothing-selected',
		'paste keyframes: multiple-props',
		'paste keyframes: not-editable',
		'paste keyframes: incompatible',
		'paste easing',
		'paste easing: nothing-selected',
		'paste easing: segment-not-found',
	];
	for (const name of expected) {
		expect(occurrences.get(name) ?? 0, name).toBeGreaterThan(0);
	}
}, 60_000);

test('a param is refused at the same places, whether it is written or not', () => {
	const inComponent = (element: string) =>
		`export const Target: React.FC<{rest: object}> = ({rest}) => ${element};`;
	type Reasons = Record<
		'keyframes' | 'keyframed' | 'static',
		'not-editable' | null
	>;
	const all: Reasons = {keyframes: null, keyframed: null, static: null};
	const none: Reasons = {
		keyframes: 'not-editable',
		keyframed: 'not-editable',
		static: 'not-editable',
	};
	const places: [string, (solid: string) => string, Reasons][] = [
		['component', inComponent, all],
		[
			'parent with an offset',
			(solid) => inComponent(`<Sequence from={10}>${solid}</Sequence>`),
			all,
		],
		[
			'outside of a component',
			(solid) => `export const target = ${solid};`,
			{...none, static: null},
		],
		[
			'looping parent',
			(solid) => inComponent(`<Video loop>${solid}</Video>`),
			{...all, keyframes: 'not-editable'},
		],
		[
			'parent with a spread',
			(solid) => inComponent(`<Sequence {...rest}>${solid}</Sequence>`),
			none,
		],
	];
	for (const [name, place, expected] of places) {
		for (const params of ['{}', '{amount: 2}']) {
			const project = {
				rootDir: '/',
				files: {
					[filePath]: `import {interpolate, Sequence, Solid, useCurrentFrame} from 'remotion';
import {brightness} from '@remotion/effects/brightness';

export const Source: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<Solid
			effects={[
				brightness({amount: ${printKeyframes(['1', '4'])}}),
				brightness({amount: 3}),
			]}
		/>
	);
};

${place(`<Solid effects={[brightness(${params})]} />`)}
`,
				},
			};
			const source = getSource(project);
			const [from, onto] = source.layers.map(({nodePathInfo}) => nodePathInfo!);
			const rowInfo = {...from, auxiliaryKeys: ['effects', '0', 'amount']};
			const getProp = (
				nodePathInfo: SequenceNodePathInfo,
				i: number,
			): EditorSelectionItem => ({
				type: 'sequence-effect-prop',
				nodePathInfo,
				i,
				key: 'amount',
			});
			const reasons = Object.entries({
				keyframes: [0, 20].map(
					(frame): EditorSelectionItem => ({
						type: 'keyframe',
						nodePathInfo: rowInfo,
						frame,
					}),
				),
				keyframed: [getProp(from, 0)],
				static: [getProp(from, 1)],
			}).map(([kind, selectedItems]) => {
				const copy = getTimelineCopy({...source, selectedItems});
				if (!copy.canCopy) throw new Error(`Cannot copy ${kind}`);
				const paste = getTimelinePaste({
					...source,
					text: copy.text,
					html: '',
					selectedItems: [getProp(onto, 0)],
					playheadFrame: 0,
				});
				if (!paste.canPaste) return [kind, paste.reason];
				expect(applyPaste(project, paste).files[filePath]).not.toBe(
					project.files[filePath],
				);
				return [kind, null];
			});
			expect(Object.fromEntries(reasons), `${name}, ${params}`).toEqual(
				expected,
			);
		}
	}
});
