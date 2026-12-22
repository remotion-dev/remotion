import {expect, test} from 'bun:test';
import {
	Internals,
	type InteractivitySchema,
	type PropStatuses,
	type SequenceNodePath,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	getEffectPropClipboardDataFromSelection,
	getPasteEffectPropTarget,
	type PasteEffectPropTarget,
} from '../effect-prop-clipboard';
import {
	getEffectsClipboardEnvelopeFromSelections,
	getPasteEffectsTarget,
	getSnapshotsFromSelection,
	type PasteEffectsTarget,
} from '../effects-clipboard';
import type {SequenceNodePathInfo} from '../index';
import {
	getPasteSequencePropTarget,
	getSequencePropClipboardDataFromSelection,
} from '../sequence-prop-clipboard';

// No edit is being saved.
const projectEffectPropStatuses = (propStatuses: PropStatuses) => propStatuses;
const getEffectItems = (
	_nodePath: SequencePropsSubscriptionKey,
	effects: TSequence['effects'],
) => effects.map((definition) => ({definition}));

const makeNodePathInfo = (
	nodePath: SequenceNodePath,
	auxiliaryKeys: string[],
	supportsEffects = true,
	effectKeys: string[][] = [],
): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath: '/project/src/Comp.tsx',
		nodePath,
		sequenceKeys: ['from', 'durationInFrames'],
		effectKeys,
		videoConfigValues: null,
	},
	auxiliaryKeys,
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects,
});

const makeTimelineSequence = ({
	schema,
	effects = [],
	id = 'sequence',
	overrideId = 'override',
}: {
	readonly schema: InteractivitySchema;
	readonly effects?: readonly {readonly schema: InteractivitySchema}[];
	readonly id?: string;
	readonly overrideId?: string;
}): TSequence =>
	({
		type: 'sequence',
		from: 0,
		trimBefore: null,
		duration: 100,
		id,
		displayName: id,
		documentationLink: null,
		parent: null,
		showInTimeline: true,
		timelineOrder: null,
		loopDisplay: undefined,
		getStack: () => null,
		premountDisplay: null,
		postmountDisplay: null,
		controls: {
			schema,
			runtimeValues: {
				getSnapshot: () => ({}),
				subscribe: () => () => undefined,
			},
			overrideId,
			supportsEffects: true,
			componentIdentity: null,
			componentName: '<Sequence>',
		},
		marker: null,
		refForOutline: null,
		isInsideSeries: false,
		effects,
		effectRuntimeValues: null,
		sequencePlaybackRate: 1,
		frozenFrame: null,
	}) as unknown as TSequence;

test('pasting effects is blocked for sequences that do not support effects', () => {
	const unsupportedSequenceNodePathInfo = makeNodePathInfo(
		['body', 0],
		[],
		false,
	);
	const supportedSequenceNodePathInfo = makeNodePathInfo(['body', 1], [], true);

	expect(
		getPasteEffectsTarget([
			{type: 'sequence', nodePathInfo: unsupportedSequenceNodePathInfo},
		]),
	).toEqual({
		type: 'unsupported',
	} satisfies PasteEffectsTarget);
	expect(
		getPasteEffectsTarget([
			{type: 'sequence', nodePathInfo: supportedSequenceNodePathInfo},
		]),
	).toEqual({
		type: 'valid',
		nodePathInfo: supportedSequenceNodePathInfo,
	} satisfies PasteEffectsTarget);
});

test('pasting effects treats effect selections on one sequence as one target', () => {
	const firstEffectNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '0'],
		true,
		[['0']],
	);
	const secondEffectNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '1'],
		true,
		[['1']],
	);

	expect(
		getPasteEffectsTarget([
			{type: 'sequence-effect', nodePathInfo: firstEffectNodePathInfo, i: 0},
			{type: 'sequence-effect', nodePathInfo: secondEffectNodePathInfo, i: 1},
		]),
	).toEqual({
		type: 'valid',
		nodePathInfo: firstEffectNodePathInfo,
	} satisfies PasteEffectsTarget);
});

test('copying a keyframed effect creates a structured snapshot', () => {
	const effectNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '0'],
		true,
		[['0']],
	);
	const nodePath = effectNodePathInfo.sequenceSubscriptionKey;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {},
			effects: [
				{
					canUpdate: true,
					callee: 'effect',
					importPath: '@remotion/effect',
					hasUnlistedParams: false,
					effectIndex: 0,
					props: {
						intensity: {
							status: 'keyframed',
							keyframeSyntax: 'expression',
							keyframeDisplayOffsetAdjustment: null,
							interpolationFunction: 'interpolate',
							keyframes: [
								{frame: 0, value: 10},
								{frame: 100, value: 20},
							],
							easing: [{type: 'linear'}],
							clamping: {left: 'clamp', right: 'clamp'},
							posterize: undefined,
							output: undefined,
							outputType: null,
						},
					},
				},
			],
		},
	} satisfies PropStatuses;

	expect(
		getSnapshotsFromSelection({
			selection: {
				type: 'sequence-effect',
				nodePathInfo: effectNodePathInfo,
				i: 0,
			},
			propStatuses,
			projectEffectPropStatuses,
		}),
	).toEqual([
		{
			callee: 'effect',
			importPath: '@remotion/effect',
			params: {
				intensity: {
					type: 'keyframed',
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 0, value: 10},
						{frame: 100, value: 20},
					],
					easing: [{type: 'linear'}],
					clamping: {left: 'clamp', right: 'clamp'},
				},
			},
		},
	]);
});

test('cut effect clipboard metadata preserves source order', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], ['effects', '0'], true, [
		['0'],
	]);
	const blur = {
		callee: 'blur',
		importPath: '@remotion/effects/blur',
		params: {},
	};
	const brightness = {
		callee: 'brightness',
		importPath: '@remotion/effects/brightness',
		params: {},
	};
	const envelope = getEffectsClipboardEnvelopeFromSelections({
		selectedItems: [
			{type: 'sequence-effect', nodePathInfo, i: 1},
			{type: 'sequence-effect', nodePathInfo, i: 0},
			{
				type: 'sequence-effect',
				nodePathInfo: {...nodePathInfo, index: 1},
				i: 1,
			},
		],
		payload: {
			type: 'effects-additive',
			version: 3,
			remotionClipboard: 'effects',
			effects: [blur, brightness],
		},
	});

	expect(envelope.sourceIdentity).not.toBe(null);
	expect(envelope.originalEffectIndices).toEqual([0, 1]);
	expect(envelope.payload.effects).toEqual([brightness, blur]);
});

test('copying a selected effect prop creates an effect prop payload', () => {
	const effectPropNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '0', 'intensity'],
		true,
		[['0', 'intensity']],
	);
	const nodePath = effectPropNodePathInfo.sequenceSubscriptionKey;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {},
			effects: [
				{
					canUpdate: true,
					callee: 'halftone',
					importPath: '@remotion/effects/halftone',
					hasUnlistedParams: false,
					effectIndex: 0,
					props: {
						intensity: {
							status: 'keyframed',
							keyframeSyntax: 'expression',
							keyframeDisplayOffsetAdjustment: null,
							interpolationFunction: 'interpolate',
							keyframes: [
								{frame: 0, value: 10},
								{frame: 100, value: 20},
							],
							easing: [{type: 'linear'}],
							clamping: {left: 'clamp', right: 'clamp'},
							posterize: undefined,
							output: undefined,
							outputType: null,
						},
					},
				},
			],
		},
	} satisfies PropStatuses;

	expect(
		getEffectPropClipboardDataFromSelection({
			selection: {
				type: 'sequence-effect-prop',
				nodePathInfo: effectPropNodePathInfo,
				i: 0,
				key: 'intensity',
			},
			propStatuses,
			projectEffectPropStatuses,
		}),
	).toEqual({
		type: 'effect-prop',
		version: 1,
		remotionClipboard: 'effect-prop',
		effect: {
			callee: 'halftone',
			importPath: '@remotion/effects/halftone',
		},
		key: 'intensity',
		param: {
			type: 'keyframed',
			interpolationFunction: 'interpolate',
			keyframes: [
				{frame: 0, value: 10},
				{frame: 100, value: 20},
			],
			easing: [{type: 'linear'}],
			clamping: {left: 'clamp', right: 'clamp'},
		},
	});
});

test('copies a keyframed sequence prop between components with matching schemas', () => {
	const calculate = createTimelineCalculator();
	const sourceNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'style.rotate'],
	);
	const targetNodePathInfo = makeNodePathInfo(['body', 1], []);
	const sourceNodePath = sourceNodePathInfo.sequenceSubscriptionKey;
	const targetNodePath = targetNodePathInfo.sequenceSubscriptionKey;
	const schema = {
		'style.rotate': {
			type: 'rotation-css',
			default: '0deg',
		},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(sourceNodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				'style.rotate': {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 0, value: '0deg'},
						{frame: 30, value: '90deg'},
					],
					easing: [{type: 'linear'}],
					clamping: {left: 'extend', right: 'extend'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
			},
			effects: [],
		},
		[Internals.makeSequencePropsSubscriptionKey(targetNodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				'style.rotate': {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: undefined,
				},
			},
			effects: [],
		},
	} satisfies PropStatuses;
	const sequences = [
		makeTimelineSequence({schema, overrideId: 'video'}),
		makeTimelineSequence({schema, overrideId: 'absolute-fill'}),
	];
	const overrideIdsToNodePaths = {
		video: sourceNodePath,
		'absolute-fill': targetNodePath,
	};
	const payload = getSequencePropClipboardDataFromSelection({
		selection: {
			type: 'sequence-prop',
			nodePathInfo: sourceNodePathInfo,
			key: 'style.rotate',
		},
		propStatuses,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
	});

	expect(payload).toMatchObject({
		type: 'sequence-prop',
		key: 'style.rotate',
		fieldType: 'rotation-css',
		param: {type: 'keyframed'},
	});
	if (payload === null) {
		throw new Error('Expected a sequence prop clipboard payload');
	}

	expect(
		getPasteSequencePropTarget({
			selectedItems: [{type: 'sequence', nodePathInfo: targetNodePathInfo}],
			payload,
			propStatuses,
			projectEffectPropStatuses,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths,
			}).tracks,
		}),
	).toMatchObject({
		type: 'valid',
		targets: [{nodePath: targetNodePath, fieldKey: 'style.rotate'}],
	});
});

test('pasting an effect prop targets a matching selected effect', () => {
	const calculate = createTimelineCalculator();
	const effectNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '1'],
		true,
		[['1']],
	);
	const nodePath = effectNodePathInfo.sequenceSubscriptionKey;
	const effectSchema = {
		intensity: {type: 'number', default: 0, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const effectDefinition = {type: 'test/halftone', schema: effectSchema};
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {},
			effects: [
				{
					canUpdate: true,
					callee: 'halftone',
					importPath: '@remotion/effects/halftone',
					hasUnlistedParams: false,
					effectIndex: 1,
					props: {
						intensity: {
							status: 'static',
							keyframeDisplayOffsetAdjustment: null,
							codeValue: 0,
						},
					},
				},
			],
		},
	} satisfies PropStatuses;

	expect(
		getPasteEffectPropTarget({
			selectedItems: [
				{type: 'sequence-effect', nodePathInfo: effectNodePathInfo, i: 1},
			],
			payload: {
				type: 'effect-prop',
				version: 1,
				remotionClipboard: 'effect-prop',
				effect: {
					callee: 'halftone',
					importPath: '@remotion/effects/halftone',
				},
				key: 'intensity',
				param: {type: 'static', value: 10},
			},
			propStatuses,
			projectEffectPropStatuses,
			getEffectItems,
			tracks: calculate({
				sequences: [
					makeTimelineSequence({
						schema: {},
						effects: [effectDefinition, effectDefinition],
					}),
				],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
		}),
	).toEqual({
		type: 'valid',
		targets: [
			{
				fileName: '/project/src/Comp.tsx',
				nodePath,
				effectIndex: 1,
				fieldKey: 'intensity',
				defaultValue: '0',
				schema: effectSchema,
			},
		],
	} satisfies PasteEffectPropTarget);
});

test('pasting an effect prop targets multiple matching selected effects', () => {
	const calculate = createTimelineCalculator();
	const firstNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '0'],
		true,
		[['intensity']],
	);
	const secondNodePathInfo = makeNodePathInfo(
		['body', 1],
		['effects', '0', 'intensity'],
		true,
		[['intensity']],
	);
	const firstNodePath = firstNodePathInfo.sequenceSubscriptionKey;
	const secondNodePath = secondNodePathInfo.sequenceSubscriptionKey;
	const effectSchema = {
		intensity: {type: 'number', default: 0, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const effectStatus = {
		canUpdate: true,
		callee: 'halftone',
		importPath: '@remotion/effects/halftone',
		hasUnlistedParams: false,
		effectIndex: 0,
		props: {
			intensity: {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 0,
			},
		},
	} as const;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(firstNodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {},
			effects: [effectStatus],
		},
		[Internals.makeSequencePropsSubscriptionKey(secondNodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {},
			effects: [effectStatus],
		},
	} satisfies PropStatuses;

	expect(
		getPasteEffectPropTarget({
			selectedItems: [
				{
					type: 'sequence-effect',
					nodePathInfo: firstNodePathInfo,
					i: 0,
				},
				{
					type: 'sequence-effect-prop',
					nodePathInfo: secondNodePathInfo,
					i: 0,
					key: 'intensity',
				},
			],
			payload: {
				type: 'effect-prop',
				version: 1,
				remotionClipboard: 'effect-prop',
				effect: {
					callee: 'halftone',
					importPath: '@remotion/effects/halftone',
				},
				key: 'intensity',
				param: {type: 'static', value: 10},
			},
			propStatuses,
			projectEffectPropStatuses,
			getEffectItems,
			tracks: calculate({
				sequences: [
					makeTimelineSequence({
						schema: {},
						effects: [{schema: effectSchema}],
						id: 'first',
						overrideId: 'first',
					}),
					makeTimelineSequence({
						schema: {},
						effects: [{schema: effectSchema}],
						id: 'second',
						overrideId: 'second',
					}),
				],
				overrideIdsToNodePaths: {
					first: firstNodePath,
					second: secondNodePath,
				},
			}).tracks,
		}),
	).toEqual({
		type: 'valid',
		targets: [
			{
				fileName: '/project/src/Comp.tsx',
				nodePath: firstNodePath,
				effectIndex: 0,
				fieldKey: 'intensity',
				defaultValue: '0',
				schema: effectSchema,
			},
			{
				fileName: '/project/src/Comp.tsx',
				nodePath: secondNodePath,
				effectIndex: 0,
				fieldKey: 'intensity',
				defaultValue: '0',
				schema: effectSchema,
			},
		],
	} satisfies PasteEffectPropTarget);
});

test('pasting an effect prop requires the same effect type and prop key', () => {
	const calculate = createTimelineCalculator();
	const effectPropNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '0', 'opacity'],
		true,
		[['0', 'opacity']],
	);
	const nodePath = effectPropNodePathInfo.sequenceSubscriptionKey;
	const effectSchema = {
		opacity: {type: 'number', default: 1, hiddenFromList: false},
		intensity: {type: 'number', default: 0, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {},
			effects: [
				{
					canUpdate: true,
					callee: 'blur',
					importPath: '@remotion/effects/blur',
					hasUnlistedParams: false,
					effectIndex: 0,
					props: {
						opacity: {
							status: 'static',
							keyframeDisplayOffsetAdjustment: null,
							codeValue: 1,
						},
						intensity: {
							status: 'static',
							keyframeDisplayOffsetAdjustment: null,
							codeValue: 0,
						},
					},
				},
			],
		},
	} satisfies PropStatuses;
	const basePayload = {
		type: 'effect-prop' as const,
		version: 1 as const,
		remotionClipboard: 'effect-prop' as const,
		effect: {
			callee: 'halftone',
			importPath: '@remotion/effects/halftone',
		},
		key: 'intensity',
		param: {type: 'static' as const, value: 10},
	};

	expect(
		getPasteEffectPropTarget({
			selectedItems: [
				{
					type: 'sequence-effect-prop',
					nodePathInfo: effectPropNodePathInfo,
					i: 0,
					key: 'opacity',
				},
			],
			payload: basePayload,
			propStatuses,
			projectEffectPropStatuses,
			getEffectItems,
			tracks: calculate({
				sequences: [
					makeTimelineSequence({
						schema: {},
						effects: [{schema: effectSchema}],
					}),
				],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
		}),
	).toEqual({type: 'prop-mismatch'} satisfies PasteEffectPropTarget);

	expect(
		getPasteEffectPropTarget({
			selectedItems: [
				{type: 'sequence-effect', nodePathInfo: effectPropNodePathInfo, i: 0},
			],
			payload: basePayload,
			propStatuses,
			projectEffectPropStatuses,
			getEffectItems,
			tracks: calculate({
				sequences: [
					makeTimelineSequence({
						schema: {},
						effects: [{schema: effectSchema}],
					}),
				],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
		}),
	).toEqual({type: 'effect-type-mismatch'} satisfies PasteEffectPropTarget);

	expect(
		getPasteEffectPropTarget({
			selectedItems: [
				{type: 'sequence-effect', nodePathInfo: effectPropNodePathInfo, i: 0},
			],
			payload: {
				...basePayload,
				effect: {callee: 'motionBlur', importPath: '@remotion/effects/blur'},
			},
			propStatuses,
			projectEffectPropStatuses,
			getEffectItems,
			tracks: calculate({
				sequences: [
					makeTimelineSequence({
						schema: {},
						effects: [{schema: effectSchema}],
					}),
				],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
		}),
	).toEqual({type: 'effect-type-mismatch'} satisfies PasteEffectPropTarget);
});

test('pasting an effect prop reads the effects of a layer before its statuses', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], ['effects', '0']);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const reads: string[] = [];

	expect(
		getPasteEffectPropTarget({
			selectedItems: [{type: 'sequence-effect', nodePathInfo, i: 0}],
			payload: {
				type: 'effect-prop',
				version: 1,
				remotionClipboard: 'effect-prop',
				effect: {
					callee: 'halftone',
					importPath: '@remotion/effects/halftone',
				},
				key: 'intensity',
				param: {type: 'static', value: 10},
			},
			propStatuses: {},
			projectEffectPropStatuses: (propStatuses) => {
				reads.push('statuses');
				return propStatuses;
			},
			getEffectItems: (path, effects) => {
				reads.push('effects');
				return getEffectItems(path, effects);
			},
			tracks: createTimelineCalculator()({
				sequences: [
					makeTimelineSequence({
						schema: {},
						effects: [
							{
								schema: {
									intensity: {
										type: 'number',
										default: 0,
										hiddenFromList: false,
									},
								},
							},
						],
					}),
				],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
		}),
	).toEqual({type: 'status-unknown'} satisfies PasteEffectPropTarget);
	expect(reads).toEqual(['effects', 'statuses', 'statuses']);
});
