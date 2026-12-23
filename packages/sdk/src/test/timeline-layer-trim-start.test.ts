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
import {EditorInternals} from '../index';
import {
	getTimelineSequenceLeftEdgeDragChanges,
	getTimelineSequenceLeftEdgeDragTargets,
	getTimelineSequenceLeftEdgeDragValues,
} from '../timeline-layer-trim';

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

test('Left edge trim preserves a recent right edge trim in the child clock', () => {
	const calculate = EditorInternals.createTimelineCalculator();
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
	const sequences = [sequence];
	const targets = getTimelineSequenceLeftEdgeDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {override: nodePath},
		}).tracks,
		propStatuses: makeLeftEdgePropStatuses([nodePath], true, true, [16]),
		getMediaDurationInSeconds: () => null,
		getMediaMetadata: () => null,
	});

	expect(
		getTimelineSequenceLeftEdgeDragChanges({
			targets: targets ?? [],
			deltaFrames: 2,
		}).map((change) => [change.fieldKey, change.value]),
	).toEqual([
		['from', 2],
		['durationInFrames', 12],
		['trimBefore', 8],
	]);
});

test('Timeline left edge drag adjusts from, duration and trimBefore for selected sequences', () => {
	const calculate = EditorInternals.createTimelineCalculator();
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
	const targets = getTimelineSequenceLeftEdgeDragTargets({
		draggedNodePathInfo: firstNodePathInfo,
		selectedItems: [
			{type: 'sequence', nodePathInfo: firstNodePathInfo},
			{type: 'sequence', nodePathInfo: secondNodePathInfo},
		],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				first: firstNodePathInfo.sequenceSubscriptionKey,
				second: secondNodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeLeftEdgePropStatuses(
			[
				firstNodePathInfo.sequenceSubscriptionKey,
				secondNodePathInfo.sequenceSubscriptionKey,
			],
			true,
		),
		getMediaDurationInSeconds: () => null,
		getMediaMetadata: () => null,
	});

	expect(
		getTimelineSequenceLeftEdgeDragChanges({
			targets: targets ?? [],
			deltaFrames: 6,
		}).map((change) => [change.fieldKey, change.value]),
	).toEqual([
		['from', 11],
		['durationInFrames', 34],
		['trimBefore', 6],
		['from', 16],
		['durationInFrames', 9],
		['trimBefore', 6],
	]);
});

test.each([
	{durationInFrames: null, from: 0, parentRate: 1, childRate: 1},
	{durationInFrames: 465, from: 33, parentRate: 1, childRate: 1},
	{durationInFrames: 232.5, from: 33, parentRate: 2, childRate: 0.5},
])(
	'left edge trimming uses the visible start of a clipped child: %j',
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
		const targets = getTimelineSequenceLeftEdgeDragTargets({
			draggedNodePathInfo: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths,
			}).tracks,
			propStatuses: makeLeftEdgePropStatuses(
				[nodePathInfo.sequenceSubscriptionKey],
				true,
				true,
				[durationInFrames ?? undefined],
			),
			getMediaDurationInSeconds: () => null,
			getMediaMetadata: () => null,
		});
		const changes = getTimelineSequenceLeftEdgeDragChanges({
			targets: targets ?? [],
			deltaFrames: 6,
		});
		const values = Object.fromEntries(
			changes.map((change) => {
				if (typeof change.value !== 'number') {
					throw new Error('Expected numeric trim values');
				}

				return [change.fieldKey, change.value] as const;
			}),
		);
		expect(values).toEqual({
			from: 369 + 6 * parentRate,
			durationInFrames: (129 - 6 * parentRate) * childRate,
			trimBefore: (369 + 6 * parentRate) * childRate,
		});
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

test('TransitionSeries.Sequence self-trim changes its duration and trimBefore', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const subscriptionKey = nodePathInfo.sequenceSubscriptionKey;
	const sequences = [
		makeTimelineSequence({
			schema,
			componentIdentity: 'dev.remotion.transitions.TransitionSeries.Sequence',
			duration: 40,
			from: 12,
			isInsideSeries: true,
			trimBefore: 3,
		}),
	];
	const targets = getTimelineSequenceLeftEdgeDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				override: subscriptionKey,
			},
		}).tracks,
		propStatuses: {
			[Internals.makeSequencePropsSubscriptionKey(subscriptionKey)]: {
				durationDependentKeyframes: null,
				effectsSource: 'editable',
				canUpdate: true,
				props: {
					durationInFrames: {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 40,
					},
					trimBefore: {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 3,
					},
				},
				effects: [],
			},
		},
		getMediaDurationInSeconds: () => null,
		getMediaMetadata: () => null,
	});

	expect(targets?.[0]).toMatchObject({
		initialDuration: 40,
		initialFrom: 0,
		initialTrimBefore: 3,
		positionField: null,
	});
	expect(
		getTimelineSequenceLeftEdgeDragChanges({
			targets: targets ?? [],
			deltaFrames: 6,
		}).map((change) => [change.fieldKey, change.value]),
	).toEqual([
		['durationInFrames', 34],
		['trimBefore', 9],
	]);
});

test('Series.Sequence self-trim changes its duration and trimBefore', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const subscriptionKey = nodePathInfo.sequenceSubscriptionKey;
	const sequences = [
		makeTimelineSequence({
			schema,
			componentIdentity: 'dev.remotion.remotion.Series.Sequence',
			duration: 40,
			from: 12,
			isInsideSeries: true,
			trimBefore: 3,
		}),
	];
	const targets = getTimelineSequenceLeftEdgeDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				override: subscriptionKey,
			},
		}).tracks,
		propStatuses: {
			[Internals.makeSequencePropsSubscriptionKey(subscriptionKey)]: {
				durationDependentKeyframes: null,
				effectsSource: 'editable',
				canUpdate: true,
				props: {
					durationInFrames: {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 40,
					},
					trimBefore: {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue: 3,
					},
				},
				effects: [],
			},
		},
		getMediaDurationInSeconds: () => null,
		getMediaMetadata: () => null,
	});

	expect(targets?.[0]).toMatchObject({
		initialDuration: 40,
		initialFrom: 0,
		initialTrimBefore: 3,
		minimumDuration: 1,
		positionField: null,
	});
	expect(
		getTimelineSequenceLeftEdgeDragChanges({
			targets: targets ?? [],
			deltaFrames: 6,
		}).map((change) => [change.fieldKey, change.value]),
	).toEqual([
		['durationInFrames', 34],
		['trimBefore', 9],
	]);
});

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

test('Timeline left edge drag scales media trimBefore by the runtime playbackRate', () => {
	const calculate = EditorInternals.createTimelineCalculator();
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
		const sequences = [
			makeTimelineSequence({
				schema,
				componentIdentity: testCase.componentIdentity,
				currentRuntimeValueDotNotation: {playbackRate: 2},
				type: testCase.type,
			}),
		];
		const targets = getTimelineSequenceLeftEdgeDragTargets({
			draggedNodePathInfo: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths: {
					override: nodePathInfo.sequenceSubscriptionKey,
				},
			}).tracks,
			propStatuses: makeLeftEdgePropStatuses(
				[nodePathInfo.sequenceSubscriptionKey],
				true,
			),
			getMediaDurationInSeconds: () => null,
			getMediaMetadata: () => null,
		});

		expect(targets?.[0].playbackRate).toBe(2);
		expect(
			getTimelineSequenceLeftEdgeDragChanges({
				targets: targets ?? [],
				deltaFrames: 6,
			}).find((change) => change.fieldKey === 'trimBefore')?.value,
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

test('Timeline left edge drag adjusts and clamps media trimBefore', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			duration: 40,
			from: 12,
			startMediaFrom: 8,
			type: 'video',
		}),
	];
	const targets = getTimelineSequenceLeftEdgeDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeLeftEdgePropStatuses(
			[nodePathInfo.sequenceSubscriptionKey],
			true,
		),
		getMediaDurationInSeconds: () => null,
		getMediaMetadata: () => null,
	});

	expect(targets?.map((target) => target.initialTrimBefore)).toEqual([8]);
	expect(
		getTimelineSequenceLeftEdgeDragChanges({
			targets: targets ?? [],
			deltaFrames: -20,
		}).map((change) => [change.fieldKey, change.value]),
	).toEqual([
		['from', 4],
		['durationInFrames', 48],
		['trimBefore', 0],
	]);
});

test('Timeline left edge drag is blocked without timeline range props', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			duration: 40,
			from: 0,
			startMediaFrom: 8,
			type: 'video',
		}),
	];
	const targets = getTimelineSequenceLeftEdgeDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeLeftEdgePropStatuses(
			[nodePathInfo.sequenceSubscriptionKey],
			true,
			false,
		),
		getMediaDurationInSeconds: () => null,
		getMediaMetadata: () => null,
	});

	expect(targets).toBe(null);
});

test('Timeline left edge drag is blocked if trimBefore cannot update', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);

	const sequences = [
		makeTimelineSequence({
			schema,
			type: 'audio',
		}),
	];
	expect(
		getTimelineSequenceLeftEdgeDragTargets({
			draggedNodePathInfo: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths: {
					override: nodePathInfo.sequenceSubscriptionKey,
				},
			}).tracks,
			propStatuses: makeLeftEdgePropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
			getMediaDurationInSeconds: () => null,
			getMediaMetadata: () => null,
		}),
	).toBe(null);
});
