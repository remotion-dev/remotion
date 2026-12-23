import {expect, test} from 'bun:test';
import {
	Internals,
	type CanUpdateSequencePropSource,
	type InteractivitySchema,
	type PropStatuses,
	type SequenceNodePath,
	type TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	getTimelineCopy,
	getTimelineCut,
	getTimelinePaste,
	type EditorLayer,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
	type TimelinePaste,
} from '../index';

type Source = {
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
};

const toClipboardSource = ({
	tracks,
	propStatuses,
}: Source): Pick<
	Parameters<typeof getTimelinePaste>[0],
	'layers' | 'getSourceStatus'
> => ({
	layers: tracks,
	getSourceStatus: ({nodePathInfo: {sequenceSubscriptionKey}}) => {
		const status =
			propStatuses[
				Internals.makeSequencePropsSubscriptionKey(sequenceSubscriptionKey)
			];
		return status?.canUpdate
			? {
					canUpdate: true,
					props: status.props,
					effects: status.effects,
					effectSchemas: null,
				}
			: status
				? {canUpdate: false}
				: null;
	},
});

/** The copied payload, or the reason why nothing is copied. */
const copy = ({
	selections,
	...source
}: Source & {readonly selections: readonly EditorSelectionItem[]}) => {
	const result = getTimelineCopy({
		...toClipboardSource(source),
		selectedItems: selections,
	});
	return result.canCopy ? JSON.parse(result.text) : result.reason;
};

const paste = ({
	payload,
	selectedItems,
	timelinePosition,
	...source
}: Source & {
	readonly payload: unknown;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly timelinePosition: number;
}) =>
	getTimelinePaste({
		...toClipboardSource(source),
		text: JSON.stringify(payload),
		html: '',
		selectedItems,
		playheadFrame: timelinePosition,
	});

/** The props that are changed, or the reason why nothing is pasted. */
const describePaste = (input: Parameters<typeof paste>[0]) => {
	const result = paste(input);
	if (!result.canPaste) return result.reason;
	if (result.type !== 'keyframes' && result.type !== 'easing') {
		throw new Error(`Unexpected paste: ${result.type}`);
	}

	return result.changes.map(({effectIndex, key}) => `${effectIndex} ${key}`);
};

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
	parentId = null,
	from = 0,
}: {
	readonly schema: InteractivitySchema;
	readonly effects?: readonly {readonly schema: InteractivitySchema}[];
	readonly id?: string;
	readonly overrideId?: string;
	readonly parentId?: string | null;
	readonly from?: number;
}): TSequence =>
	({
		type: 'sequence',
		from,
		trimBefore: null,
		duration: 100,
		id,
		displayName: id,
		documentationLink: null,
		parent: parentId,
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

test('copying selected keyframes preserves their frame deltas', () => {
	const calculate = createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], ['controls', 'opacity']);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const schema = {
		opacity: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				opacity: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 10, value: 0.4},
						{frame: 30, value: 0.8},
					],
					easing: [],
					clamping: {left: 'clamp', right: 'clamp'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
			},
			effects: [],
		},
	} satisfies PropStatuses;

	expect(
		copy({
			selections: [
				{type: 'keyframe', nodePathInfo, frame: 30},
				{type: 'keyframe', nodePathInfo, frame: 10},
				{
					type: 'easing',
					nodePathInfo,
					fromFrame: 10,
					toFrame: 30,
					segmentIndex: 0,
				},
			],
			tracks: calculate({
				sequences: [makeTimelineSequence({schema, from: 20})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
		}),
	).toEqual({
		type: 'keyframe',
		version: 1,
		remotionClipboard: 'keyframe',
		fieldType: 'number',
		field: {type: 'sequence', fieldKey: 'opacity'},
		keyframes: [
			{frameOffset: 0, value: 0.4},
			{frameOffset: 20, value: 0.8},
		],
		easing: [{type: 'linear'}],
	});
});

test('copy and paste keep an easing across speed changes on the parent clock', () => {
	const schema = Internals.sequenceSchema;
	const nodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'playbackRate'],
	);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const {tracks} = createTimelineCalculator()({
		sequences: [
			{
				...makeTimelineSequence({
					schema,
					id: 'parent',
					from: 10,
					overrideId: 'parent',
				}),
				playbackRateCurve: {rate: (f) => (f < 10 ? 1 : 2), behavior: 'repeat'},
			},
			makeTimelineSequence({schema, parentId: 'parent'}),
		],
		overrideIdsToNodePaths: {override: nodePath},
	});
	const ease = {type: 'bezier', x1: 0.2, y1: 0.1, x2: 0.4, y2: 0.5} as const;
	const status = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		effects: [],
		props: {
			playbackRate: {
				status: 'keyframed',
				keyframeSyntax: 'frame-callback',
				keyframeDisplayOffsetAdjustment: null,
				interpolationFunction: 'interpolate',
				keyframes: [
					{frame: 4, value: 0.5},
					{frame: 18, value: 2},
				],
				easing: [ease],
				clamping: {left: 'clamp', right: 'clamp'},
				posterize: undefined,
				output: undefined,
				outputType: null,
			},
		},
	} satisfies PropStatuses[string];
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	const propStatuses = {[key]: status};
	const payload = copy({
		selections: [
			{type: 'keyframe', nodePathInfo, frame: 14},
			{type: 'keyframe', nodePathInfo, frame: 24},
			{
				type: 'easing',
				nodePathInfo,
				fromFrame: 14,
				toFrame: 24,
				segmentIndex: 0,
			},
		],
		tracks,
		propStatuses,
	});
	expect(payload).toMatchObject({
		keyframes: [
			{frameOffset: 0, value: 0.5},
			{frameOffset: 10, value: 2},
		],
		easing: [ease],
	});
	for (const props of [
		status.props,
		{
			playbackRate: {
				status: 'static' as const,
				codeValue: 1,
				keyframeDisplayOffsetAdjustment: null,
			},
		},
	]) {
		expect(
			paste({
				selectedItems: [
					{type: 'sequence-prop', nodePathInfo, key: 'playbackRate'},
				],
				payload,
				timelinePosition: 16,
				tracks,
				propStatuses: {[key]: {...status, props}},
			}),
		).toMatchObject({
			canPaste: true,
			changes: [
				{
					operation: {
						isCallback: true,
						callbackFrames: [6, 22],
						easing: [ease],
					},
				},
			],
		});
	}
});

test('copying effect keyframes in a parent with a playbackRate callback uses the parent clock', () => {
	const nodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '0', 'amount'],
		true,
		[['0', 'amount']],
	);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const {tracks} = createTimelineCalculator()({
		sequences: [
			{
				...makeTimelineSequence({
					schema: Internals.sequenceSchema,
					id: 'parent',
					overrideId: 'parent',
				}),
				playbackRateCurve: {rate: (f) => (f < 20 ? 1 : 2), behavior: 'repeat'},
			},
			makeTimelineSequence({
				schema: {},
				parentId: 'parent',
				effects: [
					{
						schema: {
							amount: {type: 'number', default: 0, hiddenFromList: false},
						},
					},
				],
			}),
		],
		overrideIdsToNodePaths: {override: nodePath},
	});
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {},
			effects: [
				{
					canUpdate: true,
					callee: 'brightness',
					importPath: '@remotion/effects/brightness',
					hasUnlistedParams: false,
					effectIndex: 0,
					props: {
						amount: {
							status: 'keyframed',
							keyframeSyntax: 'expression',
							keyframeDisplayOffsetAdjustment: null,
							interpolationFunction: 'interpolate',
							keyframes: [
								{frame: 0, value: 0},
								{frame: 10, value: 0.25},
								{frame: 30, value: 0.5},
							],
							easing: [],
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

	// The child's frame 30 plays at frame 25 of the composition.
	expect(
		copy({
			selections: [
				{type: 'keyframe', nodePathInfo, frame: 10},
				{type: 'keyframe', nodePathInfo, frame: 25},
			],
			tracks,
			propStatuses,
		}),
	).toMatchObject({
		keyframes: [
			{frameOffset: 0, value: 0.25},
			{frameOffset: 15, value: 0.5},
		],
	});
});

test('pasting keyframes onto a sequence targets the copied property', () => {
	const calculate = createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const schema = {
		'style.translate': {
			type: 'translate',
			default: 'none',
		},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				'style.translate': {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 'none',
				},
			},
			effects: [],
		},
	} satisfies PropStatuses;

	expect(
		paste({
			selectedItems: [{type: 'sequence', nodePathInfo}],
			payload: {
				type: 'keyframe',
				version: 1,
				remotionClipboard: 'keyframe',
				fieldType: 'translate',
				field: {type: 'sequence', fieldKey: 'style.translate'},
				keyframes: [
					{frameOffset: 0, value: '0px 0px'},
					{frameOffset: 20, value: '100px 0px'},
				],
				easing: [{type: 'linear'}],
			},
			timelinePosition: 50,
			tracks: calculate({
				sequences: [makeTimelineSequence({schema})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
		}),
	).toMatchObject({
		canPaste: true,
		changes: [
			{
				nodePathInfo: {sequenceSubscriptionKey: nodePath},
				key: 'style.translate',
				effectIndex: null,
				operation: {
					keyframes: [
						{displayFrame: 50, value: '0px 0px'},
						{displayFrame: 70, value: '100px 0px'},
					],
				},
			},
		],
	});
});

test('copying selected keyframes requires one property', () => {
	const calculate = createTimelineCalculator();
	const opacityNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'opacity'],
	);
	const otherNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'otherOpacity'],
	);
	const nodePath = opacityNodePathInfo.sequenceSubscriptionKey;
	const schema = {
		opacity: {type: 'number', default: 1, hiddenFromList: false},
		otherOpacity: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				opacity: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [{frame: 10, value: 0.4}],
					easing: [],
					clamping: {left: 'clamp', right: 'clamp'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
				otherOpacity: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [{frame: 30, value: 2}],
					easing: [],
					clamping: {left: 'clamp', right: 'clamp'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
			},
			effects: [],
		},
	} satisfies PropStatuses;

	expect(
		copy({
			selections: [
				{type: 'keyframe', nodePathInfo: opacityNodePathInfo, frame: 10},
				{type: 'keyframe', nodePathInfo: otherNodePathInfo, frame: 30},
			],
			tracks: calculate({
				sequences: [makeTimelineSequence({schema})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
		}),
	).toBe('not-continuous');
});

test('pasting keyframes targets one selected property at the playhead', () => {
	const calculate = createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], ['controls', 'opacity']);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const schema = {
		opacity: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				opacity: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 1,
				},
			},
			effects: [],
		},
	} satisfies PropStatuses;

	expect(
		paste({
			selectedItems: [
				{type: 'keyframe', nodePathInfo, frame: 10},
				{type: 'keyframe', nodePathInfo, frame: 30},
			],
			payload: {
				type: 'keyframe',
				version: 1,
				remotionClipboard: 'keyframe',
				fieldType: 'number',
				field: null,
				keyframes: [
					{frameOffset: 0, value: 0.4},
					{frameOffset: 20, value: 0.8},
				],
				easing: [{type: 'linear'}],
			},
			timelinePosition: 50,
			tracks: calculate({
				sequences: [makeTimelineSequence({schema, from: 20})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
		}),
	).toEqual({
		canPaste: true,
		type: 'keyframes',
		changes: [
			{
				nodePathInfo: {...nodePathInfo, auxiliaryKeys: []},
				effectIndex: null,
				key: 'opacity',
				schema,
				operation: {
					type: 'paste',
					isCallback: false,
					callbackFrames: null,
					keyframeDisplayOffset: 0,
					keyframePlaybackRate: 1,
					keyframes: [
						{displayFrame: 50, value: 0.4},
						{displayFrame: 70, value: 0.8},
					],
					easing: [{type: 'linear'}],
				},
			},
		],
	} satisfies TimelinePaste);
});

test('pasting keyframes prepares display-clock values and copied easing', () => {
	const calculate = createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], ['controls', 'opacity']);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const schema = {
		opacity: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				opacity: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 40, value: 0},
						{frame: 60, value: 0.5},
						{frame: 80, value: 1},
					],
					easing: [{type: 'linear'}, {type: 'linear'}],
					clamping: {left: 'clamp', right: 'clamp'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
			},
			effects: [],
		},
	} satisfies PropStatuses;
	const copiedEasing = {
		type: 'bezier',
		x1: 0.42,
		y1: 0,
		x2: 0.58,
		y2: 1,
	} as const;

	expect(
		paste({
			selectedItems: [{type: 'sequence-prop', nodePathInfo, key: 'opacity'}],
			payload: {
				type: 'keyframe',
				version: 1,
				remotionClipboard: 'keyframe',
				fieldType: 'number',
				field: null,
				keyframes: [
					{frameOffset: 0, value: 0.25},
					{frameOffset: 20, value: 0.75},
				],
				easing: [copiedEasing],
			},
			timelinePosition: 50,
			tracks: calculate({
				sequences: [makeTimelineSequence({schema})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
		}),
	).toEqual({
		canPaste: true,
		type: 'keyframes',
		changes: [
			{
				nodePathInfo: {...nodePathInfo, auxiliaryKeys: []},
				effectIndex: null,
				key: 'opacity',
				schema,
				operation: {
					type: 'paste',
					isCallback: false,
					callbackFrames: null,
					keyframeDisplayOffset: 0,
					keyframePlaybackRate: 1,
					keyframes: [
						{displayFrame: 50, value: 0.25},
						{displayFrame: 70, value: 0.75},
					],
					easing: [copiedEasing],
				},
			},
		],
	} satisfies TimelinePaste);
});

test.each([
	['background', 'number', [0.4, 0.5], 'linear', 'incompatible'],
	['points', 'number', [5, 8], 'linear', 'incompatible'],
	['points', 'number', [5, 8], 'step1', 'valid'],
	['weight', null, ['normal', 'italic'], 'step1', 'incompatible'],
	['muted', 'boolean', [true, false], 'step1', 'valid'],
] as const)(
	'pasting keyframes onto %s with values of type %s, %p and %s easing is %s',
	(key, fieldType, values, easing, result) => {
		const calculate = createTimelineCalculator();
		const nodePathInfo = makeNodePathInfo(['body', 0], ['controls', key]);
		const nodePath = nodePathInfo.sequenceSubscriptionKey;
		const schema = {
			background: {type: 'color', default: '#ffffff'},
			points: {
				type: 'number',
				default: 5,
				integer: true,
				hiddenFromList: false,
			},
			weight: {type: 'font-weight', default: 400},
			muted: {type: 'boolean', default: false},
		} satisfies InteractivitySchema;
		const propStatuses = {
			[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
				durationDependentKeyframes: null,
				effectsSource: 'editable',
				canUpdate: true,
				props: {
					[key]: {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: undefined,
					},
				},
				effects: [],
			},
		} satisfies PropStatuses;

		expect(
			describePaste({
				selectedItems: [{type: 'sequence-prop', nodePathInfo, key}],
				payload: {
					type: 'keyframe',
					version: 1,
					remotionClipboard: 'keyframe',
					fieldType,
					field: null,
					keyframes: values.map((value, index) => ({
						frameOffset: index * 10,
						value,
					})),
					easing: [{type: easing}],
				},
				timelinePosition: 50,
				tracks: calculate({
					sequences: [makeTimelineSequence({schema})],
					overrideIdsToNodePaths: {override: nodePath},
				}).tracks,
				propStatuses,
			}),
		).toEqual(result === 'valid' ? [`null ${key}`] : result);
	},
);

test('copying a selected sequence easing creates an easing payload', () => {
	const calculate = createTimelineCalculator();
	const opacityNodePathInfo = makeNodePathInfo(
		['body', 0],
		['controls', 'opacity'],
	);
	const nodePath = opacityNodePathInfo.sequenceSubscriptionKey;
	const easing = {
		type: 'bezier',
		x1: 0.42,
		y1: 0,
		x2: 0.58,
		y2: 1,
	} as const;
	const schema = {
		opacity: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const propStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				opacity: {
					status: 'keyframed',
					keyframeSyntax: 'expression',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 0, value: 0},
						{frame: 100, value: 1},
					],
					easing: [easing],
					clamping: {left: 'clamp', right: 'clamp'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
			},
			effects: [],
		},
	} satisfies PropStatuses;

	expect(
		copy({
			selections: [
				{
					type: 'easing',
					nodePathInfo: opacityNodePathInfo,
					fromFrame: 0,
					toFrame: 100,
					segmentIndex: 0,
				},
			],
			tracks: calculate({
				sequences: [makeTimelineSequence({schema})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
		}),
	).toEqual({
		type: 'easing',
		version: 1,
		remotionClipboard: 'easing',
		easing,
	});
});

test('copying a selected effect easing creates an easing payload', () => {
	const calculate = createTimelineCalculator();
	const effectPropNodePathInfo = makeNodePathInfo(
		['body', 0],
		['effects', '0', 'intensity'],
		true,
		[['0', 'intensity']],
	);
	const nodePath = effectPropNodePathInfo.sequenceSubscriptionKey;
	const schema = {} satisfies InteractivitySchema;
	const effectSchema = {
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
					callee: 'halftone',
					importPath: '@remotion/effects/halftone',
					hasUnlistedParams: false,
					effectIndex: 0,
					props: {
						intensity: {
							status: 'keyframed',
							keyframeSyntax: 'expression',
							keyframeDisplayOffsetAdjustment: null,
							interpolationFunction: 'interpolateColors',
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
		copy({
			selections: [
				{
					type: 'easing',
					nodePathInfo: effectPropNodePathInfo,
					fromFrame: 0,
					toFrame: 100,
					segmentIndex: 0,
				},
			],
			tracks: calculate({
				sequences: [
					makeTimelineSequence({
						schema,
						effects: [{schema: effectSchema}],
					}),
				],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
		}),
	).toEqual({
		type: 'easing',
		version: 1,
		remotionClipboard: 'easing',
		easing: {type: 'linear'},
	});
});

test('pasting an easing targets every selected easing and names why there is none', () => {
	const layerPath = makeNodePathInfo(['body', 0], ['controls', 'opacity']);
	const effectPath = {...layerPath, auxiliaryKeys: ['effects', '0', 'amount']};
	const nodePath = layerPath.sequenceSubscriptionKey;
	const number = {type: 'number', default: 1, hiddenFromList: false} as const;
	const keyframed: CanUpdateSequencePropSource = {
		status: 'keyframed',
		keyframeSyntax: 'expression',
		keyframeDisplayOffsetAdjustment: null,
		interpolationFunction: 'interpolate',
		keyframes: [
			{frame: 0, value: 0},
			{frame: 50, value: 1},
		],
		easing: [{type: 'linear'}],
		clamping: {left: 'clamp', right: 'clamp'},
		posterize: undefined,
		output: undefined,
		outputType: null,
	};
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	const input = {
		payload: {
			type: 'easing',
			version: 1,
			remotionClipboard: 'easing',
			easing: {type: 'step1'},
		},
		timelinePosition: 0,
		tracks: createTimelineCalculator()({
			sequences: [
				makeTimelineSequence({
					schema: {opacity: number, scale: number},
					effects: [{schema: {amount: number}}],
				}),
			],
			overrideIdsToNodePaths: {override: nodePath},
		}).tracks,
		propStatuses: {
			[key]: {
				durationDependentKeyframes: null,
				effectsSource: 'editable',
				canUpdate: true,
				props: {opacity: keyframed},
				effects: [
					{
						canUpdate: true,
						callee: 'brightness',
						importPath: '@remotion/effects/brightness',
						hasUnlistedParams: false,
						effectIndex: 0,
						props: {amount: keyframed},
					},
				],
			},
		},
	} satisfies Omit<Parameters<typeof paste>[0], 'selectedItems'>;
	const select = (
		nodePathInfo: SequenceNodePathInfo,
		segmentIndex: number,
	): EditorSelectionItem => ({
		type: 'easing',
		nodePathInfo,
		fromFrame: 0,
		toFrame: 50,
		segmentIndex,
	});
	const pasteOnto = (...selectedItems: EditorSelectionItem[]) =>
		describePaste({...input, selectedItems});

	const notKeyframed = select(
		{...layerPath, auxiliaryKeys: ['controls', 'scale']},
		0,
	);
	const keyframe: EditorSelectionItem = {
		type: 'keyframe',
		nodePathInfo: effectPath,
		frame: 50,
	};
	expect(pasteOnto()).toBe('nothing-selected');
	expect(pasteOnto(select(layerPath, 0), keyframe)).toBe('nothing-selected');
	expect(pasteOnto(select(effectPath, 0), select(layerPath, 0))).toEqual([
		'0 amount',
		'null opacity',
	]);
	expect(pasteOnto(select(layerPath, 1), select(layerPath, 0))).toEqual([
		'null opacity',
	]);
	expect(pasteOnto(select(layerPath, 1), select(effectPath, 1))).toBe(
		'segment-not-found',
	);
	expect(pasteOnto(notKeyframed)).toBe('not-editable');
	expect(pasteOnto(select(layerPath, 1), notKeyframed)).toBe('not-editable');
	expect(
		paste({...input, selectedItems: [select(effectPath, 0)]}),
	).toMatchObject({
		changes: [
			{
				nodePathInfo: {...layerPath, auxiliaryKeys: []},
				schema: {amount: number},
				operation: {type: 'easing', segmentIndex: 0, easing: {type: 'step1'}},
			},
		],
	});
	expect(
		describePaste({
			...input,
			payload: {...input.payload, version: 2},
			selectedItems: [],
		}),
	).toBe('unsupported-version');

	const copyItems = (...selections: EditorSelectionItem[]) =>
		copy({...input, selections});
	expect(copyItems(keyframe).keyframes).toEqual([{frameOffset: 0, value: 1}]);
	expect(copyItems(select(layerPath, 0), select(effectPath, 0))).toBe(
		'multiple-selected',
	);
	expect(
		copyItems(select(layerPath, 0), {
			type: 'sequence',
			nodePathInfo: layerPath,
		}),
	).toBe('multiple-selected');
	expect(copyItems(select(layerPath, 1))).toBe('segment-not-found');
	expect(copyItems(notKeyframed)).toBe('not-copyable');
	expect(copyItems(keyframe, {type: 'sequence', nodePathInfo: layerPath})).toBe(
		'mixed-selection',
	);

	// Keyframes and easings cannot be cut.
	expect(
		getTimelineCut({
			...toClipboardSource(input),
			selectedItems: [keyframe, select(layerPath, 0)],
		}),
	).toEqual({canCut: false, reason: 'nothing-selected'});

	// The layer is still being saved.
	const unknown = {...input, propStatuses: {}};
	const onlyEffectsKnown = {
		...toClipboardSource(input),
		getSourceStatus: () => ({
			canUpdate: true as const,
			props: null,
			effects: input.propStatuses[key].effects,
			effectSchemas: null,
		}),
	};
	const uneditable = {
		...toClipboardSource(input),
		getSourceStatus: () => ({canUpdate: false as const}),
	};
	for (const path of [layerPath, effectPath]) {
		const easing = select(path, 0);
		const item = {type: 'keyframe', nodePathInfo: path, frame: 0} as const;
		expect(copy({...unknown, selections: [easing]})).toBe('source-unknown');
		expect(copy({...unknown, selections: [item]})).toBe('source-unknown');
		expect(describePaste({...unknown, selectedItems: [easing]})).toBe(
			'source-unknown',
		);
		expect(
			getTimelineCopy({...uneditable, selectedItems: [easing]}),
		).toMatchObject({reason: 'not-copyable'});
		expect(
			getTimelineCopy({...uneditable, selectedItems: [item]}),
		).toMatchObject({reason: 'not-continuous'});
		expect(
			getTimelinePaste({
				...uneditable,
				text: JSON.stringify(input.payload),
				html: '',
				selectedItems: [easing],
				playheadFrame: 0,
			}),
		).toMatchObject({reason: 'not-editable'});
		expect(
			getTimelineCopy({...onlyEffectsKnown, selectedItems: [easing]}),
		).toMatchObject(
			path === effectPath ? {canCopy: true} : {reason: 'source-unknown'},
		);
	}

	// The last known status of an effect that has no import path. Keyframes are
	// not pasted onto it, and the effect is not copied, until the layer is known.
	const lastKnown = {
		...onlyEffectsKnown,
		getSourceStatus: () => ({
			...onlyEffectsKnown.getSourceStatus(),
			effects: [{...input.propStatuses[key].effects[0], importPath: null}],
		}),
	};
	const pasteLastKnown = (
		payload: unknown,
		selectedItems: EditorSelectionItem[],
	) =>
		getTimelinePaste({
			...lastKnown,
			text: JSON.stringify(payload),
			html: '',
			selectedItems,
			playheadFrame: 0,
		});
	expect(
		getTimelineCopy({...lastKnown, selectedItems: [select(effectPath, 0)]}),
	).toMatchObject({canCopy: true, type: 'easing'});
	expect(
		getTimelineCopy({...lastKnown, selectedItems: [keyframe]}),
	).toMatchObject({canCopy: true, type: 'keyframes'});
	expect(pasteLastKnown(input.payload, [select(effectPath, 0)])).toMatchObject({
		canPaste: true,
		changes: [{key: 'amount'}],
	});
	expect(pasteLastKnown(copyItems(keyframe), [keyframe])).toMatchObject({
		type: 'keyframes',
		reason: 'source-unknown',
	});
	expect(
		getTimelineCopy({
			...lastKnown,
			selectedItems: [
				{type: 'sequence-effect', nodePathInfo: effectPath, i: 0},
			],
		}),
	).toMatchObject({type: 'effects', reason: 'source-unknown'});

	// The key of the source changes with the effects, the selection keeps its key.
	const outdated: SequenceNodePathInfo = {
		...layerPath,
		sequenceSubscriptionKey: {...nodePath, effectKeys: [['0', 'amount']]},
	};
	expect(copyItems(select(outdated, 0)).easing).toEqual({type: 'linear'});
	expect(paste({...input, selectedItems: [select(outdated, 0)]})).toMatchObject(
		{
			changes: [{nodePathInfo: {sequenceSubscriptionKey: nodePath}}],
		},
	);
});

test('says why keyframes cannot be pasted, and pastes once per run of the clock', () => {
	const layerPath = makeNodePathInfo(['body', 0], ['controls', 'volume']);
	const nodePath = layerPath.sequenceSubscriptionKey;
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	const number = {type: 'number', default: 1, hiddenFromList: false} as const;
	const staticProp = {
		status: 'static',
		codeValue: 1,
		keyframeDisplayOffsetAdjustment: null,
	} as const;
	const loop = makeTimelineSequence({
		schema: Internals.sequenceSchema,
		id: 'loop',
		overrideId: 'loop',
	});
	const input = {
		tracks: createTimelineCalculator()({
			sequences: [
				{
					...loop,
					playbackRateCurve: {rate: () => 1, behavior: 'repeat'},
					loopDisplay: {
						durationInFrames: 20,
						numberOfTimes: 5,
						startOffset: 0,
						sourceDurationInFrames: 20,
					},
				},
				makeTimelineSequence({
					schema: {volume: number, scale: number, locked: number},
					parentId: 'loop',
				}),
			],
			overrideIdsToNodePaths: {override: nodePath},
		}).tracks,
		propStatuses: {
			[key]: {
				durationDependentKeyframes: null,
				effectsSource: 'editable',
				canUpdate: true,
				effects: [],
				props: {
					volume: {
						...staticProp,
						status: 'keyframed',
						keyframeSyntax: 'frame-callback',
						interpolationFunction: 'interpolate',
						keyframes: [
							{frame: 0, value: 0},
							{frame: 10, value: 1},
						],
						easing: [{type: 'linear'}],
						clamping: {left: 'clamp', right: 'clamp'},
						posterize: undefined,
						output: undefined,
						outputType: null,
					},
					scale: staticProp,
					locked: {...staticProp, canKeyframe: false},
				},
			},
		},
		payload: {
			type: 'keyframe',
			version: 1,
			remotionClipboard: 'keyframe',
			fieldType: 'number',
			field: {type: 'sequence', fieldKey: 'volume'},
			keyframes: [
				{frameOffset: 0, value: 0.1},
				{frameOffset: 5, value: 0.2},
				{frameOffset: 20, value: 0.1},
				{frameOffset: 25, value: 0.2},
			],
			easing: [{type: 'step1'}, {type: 'linear'}, {type: 'step1'}],
		},
		timelinePosition: 5,
	} satisfies Omit<Parameters<typeof paste>[0], 'selectedItems'>;
	const prop = (name: string): EditorSelectionItem => ({
		type: 'sequence-prop',
		nodePathInfo: {...layerPath, auxiliaryKeys: ['controls', name]},
		key: name,
	});
	const layer: EditorSelectionItem = {
		type: 'sequence',
		nodePathInfo: {...layerPath, auxiliaryKeys: []},
	};

	const pasted = paste({...input, selectedItems: [prop('volume')]});
	expect(pasted).toEqual(paste({...input, selectedItems: [layer]}));
	expect(pasted).toMatchObject({
		canPaste: true,
		changes: [
			{
				operation: {
					callbackFrames: [5, 10],
					keyframes: [
						{displayFrame: 5, value: 0.1},
						{displayFrame: 10, value: 0.2},
					],
					easing: [{type: 'step1'}],
				},
			},
			{
				operation: {
					callbackFrames: [5, 10],
					keyframes: [
						{displayFrame: 25, value: 0.1},
						{displayFrame: 30, value: 0.2},
					],
					easing: [{type: 'step1'}],
				},
			},
		],
	});

	const getReason = (
		selectedItems: EditorSelectionItem[],
		changed: Partial<typeof input> | {propStatuses: PropStatuses} = {},
	) => describePaste({...input, ...changed, selectedItems});
	expect(getReason([])).toBe('nothing-selected');
	expect(getReason([layer, prop('volume')])).toBe('nothing-selected');
	expect(getReason([prop('volume'), prop('scale')])).toBe('multiple-props');
	expect(getReason([prop('volume'), layer])).toBe('multiple-props');
	expect(getReason([prop('locked')])).toBe('not-editable');
	expect(getReason([prop('volume')], {propStatuses: {}})).toBe(
		'source-unknown',
	);
	expect(
		getReason([prop('volume')], {
			payload: {...input.payload, fieldType: 'color'},
		}),
	).toBe('incompatible');
	// The second run would write another value to the same frame.
	expect(
		getReason([prop('volume')], {
			payload: {
				...input.payload,
				keyframes: input.payload.keyframes.map((point, index) => ({
					...point,
					value: index / 10,
				})),
			},
		}),
	).toBe('incompatible');
	expect(getReason([], {payload: {...input.payload, version: 2}})).toBe(
		'unsupported-version',
	);
});
