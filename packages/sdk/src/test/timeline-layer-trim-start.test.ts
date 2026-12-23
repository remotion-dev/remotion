import {expect, test} from 'bun:test';
import type {RefObject} from 'react';
import {
	Internals,
	type InteractivitySchema,
	type PropStatuses,
	type RuntimeValueStore,
	type SequenceNodePath,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import {
	EditorInternals,
	getEditorSequenceActions,
	getTimelineLayerTrim,
	type TimelineLayerTrim,
} from '../index';
import type {EditorSelectionItem} from '../selection';
import {getTimelineLayerTrimStartReason} from '../sequence-actions';
import {getTimelineSequenceLeftEdgeDragValues} from '../timeline-layer-trim';

const makeRuntimeValueStore = (
	snapshot: Readonly<Record<string, unknown>>,
): RuntimeValueStore => ({
	getSnapshot: () => snapshot,
	subscribe: () => () => undefined,
});

const makeKey = (
	nodePath: SequenceNodePath,
	effectKeys: string[][] = [],
): SequencePropsSubscriptionKey => ({
	absolutePath: '/project/src/Comp.tsx',
	nodePath,
	sequenceKeys: ['from', 'durationInFrames'],
	effectKeys,
	videoConfigValues: null,
});

const makeNodePathInfo = (
	nodePath: SequenceNodePath,
	auxiliaryKeys: string[],
	supportsEffects = true,
	effectKeys: string[][] = [],
): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: makeKey(nodePath, effectKeys),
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
	refForOutline = null,
	duration = 100,
	from = 0,
	premountDisplay = null,
	postmountDisplay = null,
	componentIdentity = null,
	currentRuntimeValueDotNotation = {},
	isInsideSeries = false,
	startMediaFrom = 0,
	trimBefore = null,
	type = 'sequence',
	showInTimeline = true,
	singleChildComponent,
	timelineOrder = null,
	sequencePlaybackRate = 1,
}: {
	readonly schema: InteractivitySchema;
	readonly effects?: readonly {readonly schema: InteractivitySchema}[];
	readonly id?: string;
	readonly overrideId?: string;
	readonly parentId?: string | null;
	readonly refForOutline?: RefObject<HTMLElement | null> | null;
	readonly duration?: number;
	readonly from?: number;
	readonly premountDisplay?: number | null;
	readonly postmountDisplay?: number | null;
	readonly componentIdentity?: string | null;
	readonly currentRuntimeValueDotNotation?: Record<string, unknown>;
	readonly isInsideSeries?: boolean;
	readonly startMediaFrom?: number;
	readonly trimBefore?: number | null;
	readonly type?: TSequence['type'];
	readonly showInTimeline?: boolean;
	readonly singleChildComponent?: unknown;
	readonly timelineOrder?: number | null;
	readonly sequencePlaybackRate?: number;
}): TSequence =>
	({
		type,
		from,
		trimBefore,
		duration,
		id,
		displayName: id,
		documentationLink: null,
		parent: parentId,
		showInTimeline,
		timelineOrder,
		singleChildComponent,
		loopDisplay: undefined,
		getStack: () => null,
		premountDisplay,
		postmountDisplay,
		controls: {
			schema,
			runtimeValues: makeRuntimeValueStore(currentRuntimeValueDotNotation),
			overrideId,
			supportsEffects: true,
			componentIdentity,
			componentName: '<Sequence>',
		},
		marker: null,
		refForOutline,
		isInsideSeries,
		effects,
		effectRuntimeValues: null,
		sequencePlaybackRate,
		frozenFrame: null,
		startMediaFrom,
	}) as TSequence;

const makeLeftEdgePropStatuses = (
	nodePaths: readonly SequencePropsSubscriptionKey[],
	includeTrimBefore = false,
	includeTimelineRange = true,
	durationInFramesCodeValues: readonly (number | undefined)[] | null = null,
): PropStatuses => {
	const propStatuses: PropStatuses = {};
	for (const [index, nodePath] of nodePaths.entries()) {
		propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)] = {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				...(includeTimelineRange
					? {
							durationInFrames: {
								status: 'static' as const,
								keyframeDisplayOffsetAdjustment: null,
								codeValue: durationInFramesCodeValues?.[index],
							},
							from: {
								status: 'static' as const,
								keyframeDisplayOffsetAdjustment: null,
								codeValue: 0,
							},
						}
					: {}),
				...(includeTrimBefore
					? {
							trimBefore: {
								status: 'static' as const,
								keyframeDisplayOffsetAdjustment: null,
								codeValue: 0,
							},
						}
					: {}),
			},
			effects: [],
		};
	}

	return propStatuses;
};

// Passes the statuses the way Studio does.
const trimStart = ({
	dragged,
	selectedItems,
	sequences,
	overrideIdsToNodePaths,
	propStatuses,
	compositionDurationInFrames = Infinity,
}: {
	readonly dragged: SequenceNodePathInfo;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: TSequence[];
	readonly overrideIdsToNodePaths: Record<string, SequencePropsSubscriptionKey>;
	readonly propStatuses: PropStatuses;
	readonly compositionDurationInFrames?: number;
}): TimelineLayerTrim =>
	getTimelineLayerTrim({
		edge: 'start',
		layers: EditorInternals.createTimelineCalculator()({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		sequences,
		draggedNodePathInfo: dragged,
		selectedItems,
		compositionDurationInFrames,
		getSourceStatus: ({nodePathInfo}) => {
			const status =
				propStatuses[
					Internals.makeSequencePropsSubscriptionKey(
						nodePathInfo.sequenceSubscriptionKey,
					)
				];
			return status?.canUpdate ? status : null;
		},
		getMediaDurationInSeconds: () => null,
		getMediaDurationDragLimits: null,
	});

const canTrim = (trim: TimelineLayerTrim) => {
	if (!trim.canTrim) {
		throw new Error(`Expected a trim, got ${trim.reason}`);
	}

	return trim;
};

const changes = (trim: TimelineLayerTrim, delta: number) =>
	canTrim(trim)
		.getResult({delta})
		.propChanges.map(({key, value}) => [key, value]);

const valuesOf = (trim: TimelineLayerTrim, delta: number) =>
	canTrim(trim)
		.getResult({delta})
		.optimisticValues.map(({key, value}) => [key, value.value]);

const twoSequences = (schema: InteractivitySchema) => {
	const first = makeNodePathInfo(['body', 0], []);
	const second = makeNodePathInfo(['body', 1], []);
	return {
		first,
		second,
		sequences: [
			makeTimelineSequence({
				schema,
				id: 'first',
				overrideId: 'first',
				duration: 40,
				from: 5,
			}),
			makeTimelineSequence({
				schema,
				id: 'second',
				overrideId: 'second',
				duration: 15,
				from: 10,
			}),
		],
		overrideIdsToNodePaths: {
			first: first.sequenceSubscriptionKey,
			second: second.sequenceSubscriptionKey,
		},
		selectedItems: [
			{type: 'sequence' as const, nodePathInfo: first},
			{type: 'sequence' as const, nodePathInfo: second},
		],
	};
};

test('trims the start in the child clock after a recent end trim', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const sequence = makeTimelineSequence({
		schema: Internals.baseSchema,
		duration: 10,
		sequencePlaybackRate: 2,
		trimBefore: 4,
		currentRuntimeValueDotNotation: {
			durationInFrames: 20,
			playbackRate: 2,
			trimBefore: 4,
		},
	});

	expect(
		changes(
			trimStart({
				dragged: nodePathInfo,
				selectedItems: [{type: 'sequence', nodePathInfo}],
				sequences: [sequence],
				overrideIdsToNodePaths: {override: nodePath},
				propStatuses: makeLeftEdgePropStatuses([nodePath], true, true, [16]),
			}),
			2,
		),
	).toEqual([
		['from', 2],
		['durationInFrames', 12],
		['trimBefore', 8],
	]);
});

test('changes from, durationInFrames and trimBefore of selected layers', () => {
	const schema = {} satisfies InteractivitySchema;
	const firstNodePathInfo = makeNodePathInfo(['body', 0], []);
	const secondNodePathInfo = makeNodePathInfo(['body', 1], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			id: 'first',
			overrideId: 'first',
			duration: 40,
			from: 5,
		}),
		makeTimelineSequence({
			schema,
			id: 'second',
			overrideId: 'second',
			duration: 15,
			from: 10,
			type: 'image',
		}),
	];
	const trim = trimStart({
		dragged: firstNodePathInfo,
		selectedItems: [
			{type: 'sequence', nodePathInfo: firstNodePathInfo},
			{type: 'sequence', nodePathInfo: secondNodePathInfo},
		],
		sequences,
		overrideIdsToNodePaths: {
			first: firstNodePathInfo.sequenceSubscriptionKey,
			second: secondNodePathInfo.sequenceSubscriptionKey,
		},
		propStatuses: makeLeftEdgePropStatuses(
			[
				firstNodePathInfo.sequenceSubscriptionKey,
				secondNodePathInfo.sequenceSubscriptionKey,
			],
			true,
		),
	});

	expect(changes(trim, 6)).toEqual([
		['from', 11],
		['durationInFrames', 34],
		['trimBefore', 6],
		['from', 16],
		['durationInFrames', 9],
		['trimBefore', 6],
	]);
	expect(canTrim(trim).getResult({delta: 6}).delta).toBe(6);
	expect(
		canTrim(trim)
			.getResult({delta: 6})
			.propChanges.map((c) => c.defaultValue),
	).toEqual([0, null, 0, 0, null, 0]);
});

test.each([
	{durationInFrames: null, from: 0, parentRate: 1, childRate: 1},
	{durationInFrames: 465, from: 33, parentRate: 1, childRate: 1},
	{durationInFrames: 232.5, from: 33, parentRate: 2, childRate: 0.5},
])(
	'trims from the visible start of a clipped child: %j',
	({durationInFrames, from, parentRate, childRate}) => {
		const calculate = EditorInternals.createTimelineCalculator();
		const schema = {} satisfies InteractivitySchema;
		const nodePathInfo = makeNodePathInfo(['body', 0, 'children', 0], []);
		const child = makeTimelineSequence({
			schema,
			id: 'captions',
			parentId: 'parent',
			from,
			duration: (durationInFrames ?? 498 * childRate) / childRate,
			trimBefore: from * childRate,
			sequencePlaybackRate: childRate,
		});
		const sequences = [
			makeTimelineSequence({
				schema,
				id: 'parent',
				overrideId: 'parent',
				from: 30,
				duration: 129 / parentRate,
				trimBefore: 369,
				sequencePlaybackRate: parentRate,
			}),
			child,
		];
		const overrideIdsToNodePaths = {
			override: nodePathInfo.sequenceSubscriptionKey,
		};
		const result = canTrim(
			trimStart({
				dragged: nodePathInfo,
				selectedItems: [{type: 'sequence', nodePathInfo}],
				sequences,
				overrideIdsToNodePaths,
				propStatuses: makeLeftEdgePropStatuses(
					[nodePathInfo.sequenceSubscriptionKey],
					true,
					true,
					[durationInFrames ?? undefined],
				),
			}),
		).getResult({delta: 6});
		const values = Object.fromEntries(
			result.propChanges.map((change) => {
				if (typeof change.value !== 'number') {
					throw new Error('Expected numeric trim values');
				}

				return [change.key, change.value] as const;
			}),
		);
		expect(values).toEqual({
			from: 369 + 6 * parentRate,
			durationInFrames: (129 - 6 * parentRate) * childRate,
			trimBefore: (369 + 6 * parentRate) * childRate,
		});
		expect(result.delta).toBe(6);
		const {tracks} = calculate({
			sequences: [
				sequences[0],
				{
					...child,
					from: values.from,
					duration: values.durationInFrames / childRate,
					trimBefore: values.trimBefore,
					autoDuration: false,
				} as TSequence,
			],
			overrideIdsToNodePaths,
		});
		expect(
			tracks.find((track) => track.sequence.id === 'captions')?.sequence,
		).toMatchObject({from: 36, duration: 129 / parentRate - 6});
	},
);

const makeCascadingStatuses = (
	subscriptionKey: SequencePropsSubscriptionKey,
) => ({
	[Internals.makeSequencePropsSubscriptionKey(subscriptionKey)]: {
		durationDependentKeyframes: null,
		effectsSource: 'editable' as const,
		canUpdate: true as const,
		props: {
			durationInFrames: {
				status: 'static' as const,
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 40,
			},
			trimBefore: {
				status: 'static' as const,
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 3,
			},
		},
		effects: [],
	},
});

test.each([
	'dev.remotion.transitions.TransitionSeries.Sequence',
	'dev.remotion.remotion.Series.Sequence',
])(
	'a %s changes its duration and trimBefore, not from',
	(componentIdentity) => {
		const nodePathInfo = makeNodePathInfo(['body', 0], []);
		const subscriptionKey = nodePathInfo.sequenceSubscriptionKey;
		const trim = canTrim(
			trimStart({
				dragged: nodePathInfo,
				selectedItems: [{type: 'sequence', nodePathInfo}],
				sequences: [
					makeTimelineSequence({
						schema: {},
						componentIdentity,
						duration: 40,
						from: 12,
						isInsideSeries: true,
						trimBefore: 3,
					}),
				],
				overrideIdsToNodePaths: {override: subscriptionKey},
				propStatuses: makeCascadingStatuses(subscriptionKey),
			}),
		);

		expect(
			trim.initialValues.map(({key, value}) => [key, value.value]),
		).toEqual([
			['durationInFrames', 40],
			['trimBefore', 3],
		]);
		expect(changes(trim, 6)).toEqual([
			['durationInFrames', 34],
			['trimBefore', 9],
		]);
		// The start of the clip stays; its content moves.
		expect(trim.getResult({delta: 6}).delta).toBe(6);
		expect(trim.getResult({delta: 1000})).toMatchObject({
			delta: 39,
			limitReasons: ['minimum-duration'],
		});
	},
);

test('Timeline left edge drag clamps trimBefore to the visible range', () => {
	expect(
		getTimelineSequenceLeftEdgeDragValues({
			initialDuration: 4,
			initialFrom: 20,
			initialTrimBefore: 2,
			deltaFrames: 10,
			playbackRate: 1,
		}),
	).toEqual({
		durationInFrames: 1,
		from: 23,
		trimBefore: 5,
	});
	expect(
		getTimelineSequenceLeftEdgeDragValues({
			initialDuration: 4,
			initialFrom: 20,
			initialTrimBefore: 2,
			deltaFrames: -10,
			playbackRate: 1,
		}),
	).toEqual({
		durationInFrames: 6,
		from: 18,
		trimBefore: 0,
	});
});

test('scales trimBefore of media and animated images by their playbackRate', () => {
	const schema = {} satisfies InteractivitySchema;
	const cases = [
		{componentIdentity: 'dev.remotion.media.Video', type: 'video'},
		{componentIdentity: 'dev.remotion.media.Audio', type: 'audio'},
		{componentIdentity: 'dev.remotion.gif.Gif', type: 'sequence'},
		{
			componentIdentity: 'dev.remotion.remotion.AnimatedImage',
			type: 'sequence',
		},
	] as const;

	for (const [index, testCase] of cases.entries()) {
		const nodePathInfo = makeNodePathInfo(['body', index], []);
		const trim = trimStart({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [
				makeTimelineSequence({
					schema,
					componentIdentity: testCase.componentIdentity,
					currentRuntimeValueDotNotation: {playbackRate: 2},
					type: testCase.type,
				}),
			],
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
			propStatuses: makeLeftEdgePropStatuses(
				[nodePathInfo.sequenceSubscriptionKey],
				true,
			),
		});

		// `durationInFrames` is 100 frames of the timeline, so 200 at rate 2.
		expect(
			canTrim(trim).initialValues.find(({key}) => key === 'durationInFrames')
				?.value.value,
		).toBe(200);
		expect(
			canTrim(trim)
				.getResult({delta: 6})
				.propChanges.find((change) => change.key === 'trimBefore')?.value,
		).toBe(12);
	}
});

test('Timeline left edge drag clamps scaled trimBefore at zero', () => {
	expect(
		getTimelineSequenceLeftEdgeDragValues({
			initialDuration: 10,
			initialFrom: 20,
			initialTrimBefore: 8,
			deltaFrames: -10,
			playbackRate: 2,
		}),
	).toEqual({
		durationInFrames: 14,
		from: 16,
		trimBefore: 0,
	});
});

test('Timeline left edge drag reaches exact zero with fractional playback rates', () => {
	for (const playbackRate of [0.7, 1.4, 1.55, 2.8]) {
		expect(
			getTimelineSequenceLeftEdgeDragValues({
				initialDuration: 300,
				initialFrom: 400,
				initialTrimBefore: 252,
				deltaFrames: -400,
				playbackRate,
			}).trimBefore,
		).toBe(0);
	}

	expect(
		getTimelineSequenceLeftEdgeDragValues({
			initialDuration: 300,
			initialFrom: 400,
			initialTrimBefore: 252,
			deltaFrames: -1,
			playbackRate: 1.5,
		}).trimBefore,
	).toBe(250.5);
});

test('changes and clamps trimBefore of a video that starts later in its file', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const trim = trimStart({
		dragged: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences: [
			makeTimelineSequence({
				schema,
				duration: 40,
				from: 12,
				startMediaFrom: 8,
				type: 'video',
			}),
		],
		overrideIdsToNodePaths: {
			override: nodePathInfo.sequenceSubscriptionKey,
		},
		propStatuses: makeLeftEdgePropStatuses(
			[nodePathInfo.sequenceSubscriptionKey],
			true,
		),
	});

	expect(
		canTrim(trim).initialValues.find(({key}) => key === 'trimBefore')?.value
			.value,
	).toBe(8);
	expect(changes(trim, -20)).toEqual([
		['from', 4],
		['durationInFrames', 48],
		['trimBefore', 0],
	]);
});

test('cannot trim a layer without a from prop', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);

	expect(
		trimStart({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [
				makeTimelineSequence({
					schema,
					duration: 40,
					from: 0,
					startMediaFrom: 8,
					type: 'video',
				}),
			],
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
			propStatuses: makeLeftEdgePropStatuses(
				[nodePathInfo.sequenceSubscriptionKey],
				true,
				false,
			),
		}),
	).toEqual({canTrim: false, reason: 'no-from-prop', nodePathInfo});
});

test('cannot trim a layer without a trimBefore prop', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);

	expect(
		trimStart({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [makeTimelineSequence({schema, type: 'audio'})],
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
			propStatuses: makeLeftEdgePropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
		}),
	).toEqual({canTrim: false, reason: 'no-trim-before-prop', nodePathInfo});
});

test('trims no layer if one selected layer cannot be trimmed', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const propStatuses = makeLeftEdgePropStatuses(
		[first.sequenceSubscriptionKey, second.sequenceSubscriptionKey],
		true,
	);
	const secondStatus =
		propStatuses[
			Internals.makeSequencePropsSubscriptionKey(second.sequenceSubscriptionKey)
		];
	if (!secondStatus.canUpdate) {
		throw new Error('Expected a status');
	}

	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(second.sequenceSubscriptionKey)
	] = {
		...secondStatus,
		props: {...secondStatus.props, trimBefore: {status: 'computed'}},
	};

	expect(
		trimStart({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses,
		}),
	).toEqual({
		canTrim: false,
		reason: 'trim-before-not-static',
		nodePathInfo: second,
	});
	expect(
		trimStart({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeLeftEdgePropStatuses(
				[first.sequenceSubscriptionKey],
				true,
			),
		}),
	).toEqual({canTrim: false, reason: 'source-unknown', nodePathInfo: second});
});

test('a selection with keyframes cannot be trimmed', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const keyframe: EditorSelectionItem = {
		type: 'keyframe',
		nodePathInfo: first,
		frame: 0,
	};
	const common = {
		sequences,
		overrideIdsToNodePaths,
		propStatuses: makeLeftEdgePropStatuses(
			[first.sequenceSubscriptionKey, second.sequenceSubscriptionKey],
			true,
		),
	};

	expect(
		trimStart({
			...common,
			dragged: first,
			selectedItems: [...selectedItems, keyframe],
		}),
	).toEqual({canTrim: false, reason: 'mixed-selection', nodePathInfo: first});
	expect(
		canTrim(trimStart({...common, dragged: first, selectedItems: [keyframe]}))
			.nodePathInfos,
	).toEqual([first]);
});

test('a layer that is not in the timeline cannot be trimmed', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, sequences, overrideIdsToNodePaths} = twoSequences(schema);
	const missing = makeNodePathInfo(['body', 7], []);

	expect(
		trimStart({
			dragged: missing,
			selectedItems: [],
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeLeftEdgePropStatuses(
				[first.sequenceSubscriptionKey],
				true,
			),
		}),
	).toEqual({
		canTrim: false,
		reason: 'not-linked-to-source',
		nodePathInfo: missing,
	});
});

test('trims only the dragged layer if it is not selected', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths} =
		twoSequences(schema);
	const third = makeNodePathInfo(['body', 2], []);

	expect(
		canTrim(
			trimStart({
				dragged: first,
				selectedItems: [
					{type: 'sequence', nodePathInfo: second},
					{type: 'sequence', nodePathInfo: third},
				],
				sequences: [
					...sequences,
					makeTimelineSequence({
						schema,
						id: 'third',
						overrideId: 'third',
						duration: 25,
						from: 20,
					}),
				],
				overrideIdsToNodePaths: {
					...overrideIdsToNodePaths,
					third: third.sequenceSubscriptionKey,
				},
				propStatuses: makeLeftEdgePropStatuses(
					[
						first.sequenceSubscriptionKey,
						second.sequenceSubscriptionKey,
						third.sequenceSubscriptionKey,
					],
					true,
				),
			}),
		).nodePathInfos,
	).toEqual([first]);
});

test('a dragged clip of a Series is trimmed alone, even if other layers are selected', () => {
	const schema = {} satisfies InteractivitySchema;
	const clip = makeNodePathInfo(['body', 0], []);
	const other = makeNodePathInfo(['body', 1], []);
	const trim = canTrim(
		trimStart({
			dragged: clip,
			selectedItems: [
				{type: 'sequence', nodePathInfo: clip},
				{type: 'sequence', nodePathInfo: other},
			],
			sequences: [
				makeTimelineSequence({
					schema,
					id: 'clip',
					overrideId: 'clip',
					componentIdentity: 'dev.remotion.remotion.Series.Sequence',
					duration: 40,
					isInsideSeries: true,
					trimBefore: 3,
				}),
				makeTimelineSequence({
					schema,
					id: 'other',
					overrideId: 'other',
					duration: 30,
					from: 50,
				}),
			],
			overrideIdsToNodePaths: {
				clip: clip.sequenceSubscriptionKey,
				other: other.sequenceSubscriptionKey,
			},
			propStatuses: {
				...makeCascadingStatuses(clip.sequenceSubscriptionKey),
				...makeLeftEdgePropStatuses([other.sequenceSubscriptionKey], true),
			},
		}),
	);

	expect(trim.nodePathInfos).toEqual([clip]);
});

test('changes a source node once if two layers come from it', () => {
	const schema = {} satisfies InteractivitySchema;
	const first = {
		...makeNodePathInfo(['body', 0], []),
		numberOfSequencesWithThisNodePath: 2,
	};
	const second = {...first, index: 1};
	const trim = canTrim(
		trimStart({
			dragged: second,
			selectedItems: [
				{type: 'sequence', nodePathInfo: first},
				{type: 'sequence', nodePathInfo: second},
			],
			sequences: [
				makeTimelineSequence({schema, id: 'a', overrideId: 'a', duration: 10}),
				makeTimelineSequence({
					schema,
					id: 'b',
					overrideId: 'b',
					duration: 10,
					from: 30,
				}),
			],
			overrideIdsToNodePaths: {
				a: first.sequenceSubscriptionKey,
				b: first.sequenceSubscriptionKey,
			},
			propStatuses: makeLeftEdgePropStatuses(
				[first.sequenceSubscriptionKey],
				true,
			),
		}),
	);

	expect(trim.nodePathInfos).toEqual([first]);
	expect(changes(trim, 5)).toEqual([
		['from', 5],
		['durationInFrames', 5],
		['trimBefore', 5],
	]);
});

test('lists the reason of every layer at a limit', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const trim = canTrim(
		trimStart({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeLeftEdgePropStatuses(
				[first.sequenceSubscriptionKey, second.sequenceSubscriptionKey],
				true,
			),
		}),
	);

	expect(trim.getResult({delta: 5}).limitReasons).toEqual([]);
	expect(trim.getResult({delta: 14}).limitReasons).toEqual([
		'minimum-duration',
	]);
	expect(trim.getResult({delta: 100}).limitReasons).toEqual([
		'minimum-duration',
		'minimum-duration',
	]);
	// Both layers start at the start of their source, which has no own code.
	expect(trim.getResult({delta: 0}).limitReasons).toEqual([
		'trim-limit',
		'trim-limit',
	]);
	expect(trim.getResult({delta: -100})).toMatchObject({
		delta: 0,
		limitReasons: ['trim-limit', 'trim-limit'],
		propChanges: [],
	});
});

test('a layer that starts before the composition can be trimmed from its visible start', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const trim = canTrim(
		trimStart({
			dragged: nodePathInfo,
			selectedItems: [],
			sequences: [makeTimelineSequence({schema, duration: 40, from: -10})],
			overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
			propStatuses: makeLeftEdgePropStatuses(
				[nodePathInfo.sequenceSubscriptionKey],
				true,
			),
			compositionDurationInFrames: 100,
		}),
	);

	expect(trim.getResult({delta: -5})).toMatchObject({
		delta: 0,
		limitReasons: ['trim-limit'],
		propChanges: [],
	});
	expect(changes(trim, 5)).toEqual([
		['from', 5],
		['durationInFrames', 25],
		['trimBefore', 15],
	]);
});

test('applies the delta in the clock of a sped-up parent', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0, 'children', 0], []);
	const parent = makeTimelineSequence({
		schema,
		id: 'parent',
		overrideId: 'parent',
		duration: 300,
		sequencePlaybackRate: 2,
	});
	const child = makeTimelineSequence({
		schema,
		id: 'child',
		overrideId: 'child',
		parentId: parent.id,
		duration: 40,
		from: 10,
	});
	const result = canTrim(
		trimStart({
			dragged: nodePathInfo,
			selectedItems: [],
			sequences: [parent, child],
			overrideIdsToNodePaths: {child: nodePathInfo.sequenceSubscriptionKey},
			propStatuses: makeLeftEdgePropStatuses(
				[nodePathInfo.sequenceSubscriptionKey],
				true,
			),
		}),
	).getResult({delta: 5});

	expect(result.delta).toBe(5);
	expect(result.propChanges.map(({key, value}) => [key, value])).toEqual([
		['from', 20],
		['durationInFrames', 30],
		['trimBefore', 10],
	]);
	expect(structuredClone(result)).toEqual(result);
});

test('uses the rate of a speed curve', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const trim = trimStart({
		dragged: nodePathInfo,
		selectedItems: [],
		sequences: [
			{
				...makeTimelineSequence({
					schema: Internals.baseSchema,
					duration: 10,
				}),
				playbackRateCurve: {rate: () => 3, behavior: 'repeat'},
			},
		],
		overrideIdsToNodePaths: {override: nodePath},
		propStatuses: makeLeftEdgePropStatuses([nodePath], true),
	});

	expect(changes(trim, 2)).toEqual([
		['from', 2],
		['durationInFrames', 24],
		['trimBefore', 6],
	]);
});

test('the initial duration of a layer that takes the length of its content is its visible length', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const trim = canTrim(
		trimStart({
			dragged: nodePathInfo,
			selectedItems: [],
			sequences: [
				{
					...makeTimelineSequence({schema, duration: 60, from: 20}),
					autoDuration: true,
				},
				makeTimelineSequence({
					schema,
					id: 'child',
					overrideId: 'child',
					parentId: 'sequence',
					duration: 25,
				}),
			],
			overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
			propStatuses: makeLeftEdgePropStatuses(
				[nodePathInfo.sequenceSubscriptionKey],
				true,
			),
			compositionDurationInFrames: 50,
		}),
	);

	expect(valuesOf(trim, 0)).toEqual([
		['from', 20],
		['durationInFrames', 25],
		['trimBefore', 0],
	]);
	expect(changes(trim, 5)).toEqual([
		['from', 25],
		['durationInFrames', 20],
		['trimBefore', 5],
	]);
});

test('the values at delta 0 are the initial values, and nothing changes', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const trim = canTrim(
		trimStart({
			dragged: second,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeLeftEdgePropStatuses(
				[first.sequenceSubscriptionKey, second.sequenceSubscriptionKey],
				true,
			),
		}),
	);

	expect(trim.getResult({delta: 0})).toEqual({
		delta: 0,
		snapFrame: null,
		limitReasons: ['trim-limit', 'trim-limit'],
		optimisticValues: trim.initialValues,
		propChanges: [],
	});
	expect(trim.initialValues.map(({key, value}) => [key, value.value])).toEqual([
		['from', 5],
		['durationInFrames', 40],
		['trimBefore', 0],
		['from', 10],
		['durationInFrames', 15],
		['trimBefore', 0],
	]);
});

test('asks for the source of the trimmed layers and of the layers nested in them', () => {
	const schema = {} satisfies InteractivitySchema;
	const parentInfo = makeNodePathInfo(['body', 0], []);
	const childInfo = makeNodePathInfo(['body', 0, 'children', 0], []);
	const otherInfo = makeNodePathInfo(['body', 1], []);
	const sequences = [
		makeTimelineSequence({schema, id: 'parent', overrideId: 'parent'}),
		makeTimelineSequence({
			schema,
			id: 'child',
			overrideId: 'child',
			parentId: 'parent',
			duration: 50,
		}),
		makeTimelineSequence({schema, id: 'other', overrideId: 'other'}),
	];
	const asked: string[] = [];
	const trim = getTimelineLayerTrim({
		edge: 'start',
		layers: EditorInternals.createTimelineCalculator()({
			sequences,
			overrideIdsToNodePaths: {
				parent: parentInfo.sequenceSubscriptionKey,
				child: childInfo.sequenceSubscriptionKey,
				other: otherInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		sequences,
		draggedNodePathInfo: parentInfo,
		selectedItems: [],
		compositionDurationInFrames: 1000,
		getSourceStatus: ({sequence, keys}) => {
			asked.push(`${sequence.id}:${keys.join(',')}`);
			return null;
		},
		getMediaDurationInSeconds: () => null,
		getMediaDurationDragLimits: null,
	});

	expect(asked).toEqual(['parent:', 'child:']);
	expect(trim).toEqual({
		canTrim: false,
		reason: 'source-unknown',
		nodePathInfo: parentInfo,
	});
});

const staticStatus = {
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue: 10,
} as const;
const startProps = {
	from: staticStatus,
	durationInFrames: staticStatus,
	trimBefore: staticStatus,
};
const withoutProp = (key: keyof typeof startProps) =>
	Object.fromEntries(
		Object.entries(startProps).filter(([propKey]) => propKey !== key),
	);

test.each([
	[
		'track-container',
		{timelineTrack: {id: 'track', role: 'track'}},
		startProps,
	],
	['inside-series', {isInsideSeries: true}, startProps],
	['unsupported-layer-type', {type: 'inline-audio'}, startProps],
	['not-linked-to-source', {controls: null}, startProps],
	['source-unknown', {}, null],
	['no-from-prop', {}, withoutProp('from')],
	['from-not-static', {}, {...startProps, from: {status: 'computed'}}],
	['no-duration-prop', {}, withoutProp('durationInFrames')],
	[
		'duration-not-static',
		{},
		{...startProps, durationInFrames: {status: 'computed'}},
	],
	['no-trim-before-prop', {}, withoutProp('trimBefore')],
	[
		'trim-before-not-static',
		{},
		{...startProps, trimBefore: {status: 'computed'}},
	],
	[
		null,
		{
			isInsideSeries: true,
			controls: {
				...makeTimelineSequence({schema: {}}).controls,
				componentIdentity: 'dev.remotion.remotion.Series.Sequence',
			},
		},
		{...startProps, from: {status: 'computed'}},
	],
	[null, {type: 'video'}, startProps],
] as const)(
	'the reason %s matches canTrimStart',
	(reason, overrides, statuses) => {
		const nodePathInfo = makeNodePathInfo(['body', 0], []);
		const sequence = {
			...makeTimelineSequence({schema: {}}),
			...overrides,
		} as TSequence;
		expect(
			getTimelineLayerTrimStartReason({
				track: {sequence, nodePathInfo},
				propStatuses: statuses,
			}),
		).toBe(reason);
		expect(
			getEditorSequenceActions({
				track: {sequence, nodePathInfo},
				propStatuses: statuses,
			}).canTrimStart,
		).toBe(reason === null);
	},
);

// Source-only trims (Studio's "Adjust source start") still use the internal builder.
test.each<[number, number, [string, number][]]>([
	[4, 20, []],
	// The layer then needs an explicit duration, so that it does not grow.
	[
		5,
		50,
		[
			['durationInFrames', 100],
			['trimBefore', 50],
		],
	],
])(
	'a source-only trim of a %s s video without a duration stops at the end of the file',
	(mediaDurationInSeconds, maximumSourceOffset, expectedChanges) => {
		const nodePathInfo = makeNodePathInfo(['body', 0], []);
		const sequence = makeTimelineSequence({
			schema: {},
			type: 'video',
			duration: 100,
			startMediaFrom: 20,
			currentRuntimeValueDotNotation: {trimBefore: 20},
		});
		const video = {
			...sequence,
			src: 'video.mp4',
			playbackRate: 1,
			controls: {
				...sequence.controls!,
				videoConfigValues: {
					fps: 30,
					width: 1920,
					height: 1080,
					durationInFrames: 1000,
				},
			},
		} as TSequence;
		const propStatuses = makeLeftEdgePropStatuses(
			[nodePathInfo.sequenceSubscriptionKey],
			true,
		);
		const status =
			propStatuses[
				Internals.makeSequencePropsSubscriptionKey(
					nodePathInfo.sequenceSubscriptionKey,
				)
			];
		if (!status?.canUpdate) throw new Error('Expected a status');
		status.props.trimBefore = {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 20,
		};
		const asked: string[] = [];
		const targets = EditorInternals.getTimelineSequenceLeftEdgeDragTargets({
			draggedNodePathInfo: nodePathInfo,
			selectedItems: [],
			sequences: [video],
			tracks: EditorInternals.createTimelineCalculator()({
				sequences: [video],
				overrideIdsToNodePaths: {
					override: nodePathInfo.sequenceSubscriptionKey,
				},
			}).tracks,
			propStatuses,
			timelineDurationInFrames: 1000,
			trimBeforeOnly: true,
			getMediaDurationInSeconds: (src) => {
				asked.push(src);
				return mediaDurationInSeconds;
			},
		})!;

		expect(asked).toContain('video.mp4');
		expect(targets).toHaveLength(1);
		expect(targets[0].sourceOnlyLimits?.maximumSourceOffset).toBe(
			maximumSourceOffset,
		);
		expect(targets[0].sourceOnlyLimits?.maximumReason).toBe('source-end');
		expect(
			EditorInternals.getTimelineSequenceLeftEdgeDragChanges({
				targets,
				deltaFrames: -1000,
				trimBeforeOnly: true,
			}).map(({fieldKey, value}) => [fieldKey, value]),
		).toEqual(expectedChanges);
	},
);
