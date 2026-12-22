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
import type {EffectProjection} from '../clipboard-paste-check';
import {
	getEasingClipboardDataFromSelection,
	getPasteEasingTarget,
} from '../easing-clipboard';
import type {EditorSelectionItem, SequenceNodePathInfo} from '../index';
import {
	getKeyframeClipboardDataFromSelections,
	getPasteKeyframeTarget,
	type PasteKeyframeTarget,
} from '../keyframe-clipboard';

// No edit is being saved.
const effectProjection: EffectProjection = {
	getEffectItems: (_nodePath, effects) =>
		effects.map((definition) => ({definition})),
	projectEffectPropStatuses: (propStatuses) => propStatuses,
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
		getKeyframeClipboardDataFromSelections({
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
			...effectProjection,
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
	const payload = getKeyframeClipboardDataFromSelections({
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
		...effectProjection,
	});
	expect(payload).toMatchObject({
		keyframes: [
			{frameOffset: 0, value: 0.5},
			{frameOffset: 10, value: 2},
		],
		easing: [ease],
	});
	if (!payload) throw new Error('Expected a speed ramp on the clipboard');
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
			getPasteKeyframeTarget({
				selectedItems: [
					{type: 'sequence-prop', nodePathInfo, key: 'playbackRate'},
				],
				payload,
				timelinePosition: 16,
				tracks,
				propStatuses: {[key]: {...status, props}},
				...effectProjection,
			}),
		).toMatchObject({
			type: 'valid',
			isCallback: true,
			callbackRanges: [{startIndex: 0, frames: [6, 22]}],
			easing: [ease],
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
		getKeyframeClipboardDataFromSelections({
			selections: [
				{type: 'keyframe', nodePathInfo, frame: 10},
				{type: 'keyframe', nodePathInfo, frame: 25},
			],
			tracks,
			propStatuses,
			...effectProjection,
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
		getPasteKeyframeTarget({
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
			...effectProjection,
		}),
	).toMatchObject({
		type: 'valid',
		nodePath,
		fieldKey: 'style.translate',
		effectIndex: null,
		keyframes: [
			{displayFrame: 50, value: '0px 0px'},
			{displayFrame: 70, value: '100px 0px'},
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
		getKeyframeClipboardDataFromSelections({
			selections: [
				{type: 'keyframe', nodePathInfo: opacityNodePathInfo, frame: 10},
				{type: 'keyframe', nodePathInfo: otherNodePathInfo, frame: 30},
			],
			tracks: calculate({
				sequences: [makeTimelineSequence({schema})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
			...effectProjection,
		}),
	).toBe(null);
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
		getPasteKeyframeTarget({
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
			...effectProjection,
		}),
	).toEqual({
		type: 'valid',
		fileName: '/project/src/Comp.tsx',
		nodePath,
		fieldKey: 'opacity',
		effectIndex: null,
		isCallback: false,
		callbackRanges: null,
		sequenceId: 'sequence',
		keyframeDisplayOffset: 0,
		keyframePlaybackRate: 1,
		keyframes: [
			{displayFrame: 50, value: 0.4},
			{displayFrame: 70, value: 0.8},
		],
		easing: [{type: 'linear'}],
		schema,
	} satisfies PasteKeyframeTarget);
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
		getPasteKeyframeTarget({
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
			...effectProjection,
		}),
	).toEqual({
		type: 'valid',
		fileName: '/project/src/Comp.tsx',
		nodePath,
		fieldKey: 'opacity',
		effectIndex: null,
		isCallback: false,
		callbackRanges: null,
		sequenceId: 'sequence',
		keyframeDisplayOffset: 0,
		keyframePlaybackRate: 1,
		keyframes: [
			{displayFrame: 50, value: 0.25},
			{displayFrame: 70, value: 0.75},
		],
		easing: [copiedEasing],
		schema,
	} satisfies PasteKeyframeTarget);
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
			getPasteKeyframeTarget({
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
				...effectProjection,
			}).type,
		).toBe(result);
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
		getEasingClipboardDataFromSelection({
			selection: {
				type: 'easing',
				nodePathInfo: opacityNodePathInfo,
				fromFrame: 0,
				toFrame: 100,
				segmentIndex: 0,
			},
			tracks: calculate({
				sequences: [makeTimelineSequence({schema})],
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
			...effectProjection,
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
		getEasingClipboardDataFromSelection({
			selection: {
				type: 'easing',
				nodePathInfo: effectPropNodePathInfo,
				fromFrame: 0,
				toFrame: 100,
				segmentIndex: 0,
			},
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
			...effectProjection,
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
	const registered = new Set<string>();
	const input = {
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
		// As in Remotion Studio, only effects that were read before are projected.
		getEffectItems: (path, effects) => {
			registered.add(Internals.makeSequencePropsSubscriptionKey(path));
			return effectProjection.getEffectItems(path, effects);
		},
		projectEffectPropStatuses: (propStatuses, path) =>
			registered.has(Internals.makeSequencePropsSubscriptionKey(path))
				? propStatuses
				: {},
	} satisfies Omit<Parameters<typeof getPasteEasingTarget>[0], 'selectedItems'>;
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
	const paste = (...selectedItems: EditorSelectionItem[]) => {
		registered.clear();
		const target = getPasteEasingTarget({...input, selectedItems});
		return target.type === 'valid'
			? target.updates.map(({type, fieldKey}) => `${type} ${fieldKey}`)
			: target.type;
	};

	const notKeyframed = select(
		{...layerPath, auxiliaryKeys: ['controls', 'scale']},
		0,
	);
	expect(paste()).toBe('none');
	expect(
		paste(select(layerPath, 0), {
			type: 'keyframe',
			nodePathInfo: layerPath,
			frame: 0,
		}),
	).toBe('none');
	expect(paste(select(effectPath, 0), select(layerPath, 0))).toEqual([
		'effect amount',
		'sequence opacity',
	]);
	expect(paste(select(layerPath, 1), select(layerPath, 0))).toEqual([
		'sequence opacity',
	]);
	expect(paste(select(layerPath, 1), select(effectPath, 1))).toBe(
		'segment-gone',
	);
	expect(paste(notKeyframed)).toBe('uncopyable');
	expect(paste(select(layerPath, 1), notKeyframed)).toBe('uncopyable');

	registered.clear();
	expect(
		getKeyframeClipboardDataFromSelections({
			...input,
			selections: [{type: 'keyframe', nodePathInfo: effectPath, frame: 50}],
		})?.keyframes,
	).toEqual([{frameOffset: 0, value: 1}]);
});
