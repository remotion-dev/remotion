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
import {getEditorSequenceSelectionKey} from '../selection';
import {
	getTimelineSequenceDurationDragChanges,
	getTimelineSequenceDurationDragTargets,
	getTimelineSequenceDurationDragValue,
} from '../timeline-layer-trim';

const {isTimelineSequenceDurationDraggable} = EditorInternals;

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

const makeDurationPropStatuses = (
	nodePaths: readonly SequencePropsSubscriptionKey[],
): PropStatuses => {
	const propStatuses: PropStatuses = {};
	for (const nodePath of nodePaths) {
		propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)] = {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				durationInFrames: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 100,
				},
			},
			effects: [],
		};
	}

	return propStatuses;
};

test('Timeline duration drag applies the same delta to selected sequences', () => {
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
			from: 0,
		}),
		makeTimelineSequence({
			schema,
			id: 'second',
			overrideId: 'second',
			duration: 15,
			from: 10,
		}),
	];
	const targets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: firstNodePathInfo,
		draggedSequenceMediaDurationDragLimits: null,
		selectedSequenceMediaDurationDragLimits: null,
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
		propStatuses: makeDurationPropStatuses([
			firstNodePathInfo.sequenceSubscriptionKey,
			secondNodePathInfo.sequenceSubscriptionKey,
		]),
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	});

	expect(targets?.map((target) => target.initialDuration)).toEqual([40, 15]);
	expect(targets?.map((target) => target.maximumDuration)).toEqual([1000, 990]);
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: -10,
		}).map((change) => change.value),
	).toEqual([30, 5]);
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: -10,
		}).map((change) => change.schema),
	).toEqual([schema, schema]);
});

test('Timeline duration drag clamps each selected media item to its asset end', () => {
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
			type: 'video',
		}),
		makeTimelineSequence({
			schema,
			id: 'second',
			overrideId: 'second',
			duration: 15,
			type: 'audio',
		}),
	];
	const common = {
		draggedNodePathInfo: firstNodePathInfo,
		draggedSequenceMediaDurationDragLimits: {
			initialDuration: 40,
			maximumDuration: 45,
		},
		selectedItems: [
			{type: 'sequence' as const, nodePathInfo: firstNodePathInfo},
			{type: 'sequence' as const, nodePathInfo: secondNodePathInfo},
		],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				first: firstNodePathInfo.sequenceSubscriptionKey,
				second: secondNodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeDurationPropStatuses([
			firstNodePathInfo.sequenceSubscriptionKey,
			secondNodePathInfo.sequenceSubscriptionKey,
		]),
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	};

	expect(
		getTimelineSequenceDurationDragTargets({
			...common,
			selectedSequenceMediaDurationDragLimits: null,
		}),
	).toBe(null);

	const targets = getTimelineSequenceDurationDragTargets({
		...common,
		selectedSequenceMediaDurationDragLimits: new Map([
			[
				getEditorSequenceSelectionKey(secondNodePathInfo),
				{initialDuration: 15, maximumDuration: 18},
			],
		]),
	});
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: 10,
		}).map((change) => change.value),
	).toEqual([45, 18]);
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: -10,
		}).map((change) => change.value),
	).toEqual([30, 5]);
});

test('Timeline duration drag uses the declared duration for negative from values', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			duration: 36,
			from: -3,
		}),
	];
	const targets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: nodePathInfo,
		draggedSequenceMediaDurationDragLimits: null,
		selectedSequenceMediaDurationDragLimits: null,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeDurationPropStatuses([
			nodePathInfo.sequenceSubscriptionKey,
		]),
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	});

	expect(targets?.map((target) => target.initialDuration)).toEqual([36]);
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: 0,
		}),
	).toEqual([]);
});

test.each([
	{
		name: 'negative ancestor start',
		parentFrom: -30,
		parentPlaybackRate: 1,
		parentTrimBefore: 0,
		childFrom: 0,
		childPlaybackRate: 1,
		expectedDurationInFrames: 31,
	},
	{
		name: 'positive child start under a negative ancestor',
		parentFrom: -30,
		parentPlaybackRate: 1,
		parentTrimBefore: 0,
		childFrom: 10,
		childPlaybackRate: 1,
		expectedDurationInFrames: 21,
	},
	{
		name: 'ancestor trimBefore',
		parentFrom: 0,
		parentPlaybackRate: 1,
		parentTrimBefore: 30,
		childFrom: 0,
		childPlaybackRate: 1,
		expectedDurationInFrames: 31,
	},
	{
		name: 'sped-up ancestor',
		parentFrom: -30,
		parentPlaybackRate: 2,
		parentTrimBefore: 0,
		childFrom: 0,
		childPlaybackRate: 1,
		expectedDurationInFrames: 62,
	},
	{
		name: 'sped-up ancestor with a slowed-down child',
		parentFrom: -30,
		parentPlaybackRate: 2,
		parentTrimBefore: 0,
		childFrom: 0,
		childPlaybackRate: 0.5,
		expectedDurationInFrames: 31,
	},
])('Timeline duration drag retains one visible frame: $name', (scenario) => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0, 'children', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const parent = makeTimelineSequence({
		schema,
		id: 'parent',
		overrideId: 'parent',
		from: scenario.parentFrom,
		duration: 300,
		trimBefore: scenario.parentTrimBefore,
		sequencePlaybackRate: scenario.parentPlaybackRate,
	});
	const child = makeTimelineSequence({
		schema,
		id: 'child',
		overrideId: 'child',
		parentId: parent.id,
		from: scenario.childFrom,
		duration: 60 * scenario.parentPlaybackRate,
		sequencePlaybackRate: scenario.childPlaybackRate,
	});
	const overrideIdsToNodePaths = {child: nodePath};
	const sequences = [parent, child];
	const targets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: nodePathInfo,
		draggedSequenceMediaDurationDragLimits: null,
		selectedSequenceMediaDurationDragLimits: null,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		propStatuses: makeDurationPropStatuses([nodePath]),
		timelineDurationInFrames: 600,
		getMediaDurationInSeconds: () => null,
	});
	const changes = getTimelineSequenceDurationDragChanges({
		targets: targets ?? [],
		deltaFrames: -1000,
	});

	expect(changes.map(({fieldKey, value}) => ({fieldKey, value}))).toEqual([
		{
			fieldKey: 'durationInFrames',
			value: scenario.expectedDurationInFrames,
		},
	]);

	const resizedTracks = calculate({
		sequences: [
			parent,
			{
				...child,
				duration: Number(changes[0].value) / child.sequencePlaybackRate,
			},
		],
		overrideIdsToNodePaths,
	}).tracks;
	expect(
		resizedTracks.find((track) => track.sequence.id === child.id)?.sequence
			.duration,
	).toBe(1);
});

test('Timeline duration drag clamps to the composition end', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			duration: 40,
			from: 30,
		}),
	];
	const targets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: nodePathInfo,
		draggedSequenceMediaDurationDragLimits: null,
		selectedSequenceMediaDurationDragLimits: null,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeDurationPropStatuses([
			nodePathInfo.sequenceSubscriptionKey,
		]),
		timelineDurationInFrames: 180,
		getMediaDurationInSeconds: () => null,
	});

	expect(targets?.[0].maximumDuration).toBe(150);
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: 200,
		})[0].value,
	).toBe(150);
});

test('Timeline duration drag supports interactive video clips', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const video = makeTimelineSequence({
		schema: Internals.baseSchema,
		type: 'video',
		duration: 78,
	});

	expect(isTimelineSequenceDurationDraggable(video)).toBe(true);
	const sequences = [video];
	expect(
		getTimelineSequenceDurationDragTargets({
			draggedNodePathInfo: nodePathInfo,
			draggedSequenceMediaDurationDragLimits: {
				initialDuration: 78,
				maximumDuration: 1000,
			},
			selectedSequenceMediaDurationDragLimits: null,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths: {
					override: nodePathInfo.sequenceSubscriptionKey,
				},
			}).tracks,
			propStatuses: makeDurationPropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
			timelineDurationInFrames: 1000,
			getMediaDurationInSeconds: () => null,
		}),
	).toEqual([
		{
			fileName: nodePathInfo.sequenceSubscriptionKey.absolutePath,
			parentPlaybackRate: 1,
			initialDuration: 78,
			maximumDuration: 1000,
			minimumDuration: 1,
			minimumDurationReason: 'Minimum duration',
			maximumDurationReason: 'Composition edge',
			nodePath: nodePathInfo.sequenceSubscriptionKey,
			schema: Internals.baseSchema,
			endField: {fieldKey: 'durationInFrames', trimBefore: 0, playbackRate: 1},
		},
	]);
});

test('Timeline edge drags edit durationInFrames in the child clock', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const propStatuses: PropStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			canUpdate: true,
			props: {
				durationInFrames: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 20,
				},
			},
			effects: [],
		},
	};
	const sequences = [
		makeTimelineSequence({
			schema: Internals.baseSchema,
			duration: 10,
			sequencePlaybackRate: 2,
			currentRuntimeValueDotNotation: {
				durationInFrames: 20,
				playbackRate: 2,
				trimBefore: 4,
			},
		}),
	];
	const targets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: nodePathInfo,
		draggedSequenceMediaDurationDragLimits: null,
		selectedSequenceMediaDurationDragLimits: null,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {override: nodePath},
		}).tracks,
		propStatuses,
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	});

	expect(targets?.[0].endField).toEqual({
		fieldKey: 'durationInFrames',
		trimBefore: 4,
		playbackRate: 2,
	});
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: 2,
		})[0],
	).toMatchObject({fieldKey: 'durationInFrames', value: 24});
});

test('Looping timeline items cannot be resized', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const loopedSequence = {
		...makeTimelineSequence({
			schema: Internals.baseSchema,
			duration: 20,
		}),
		loopDisplay: {
			durationInFrames: 5,
			sourceDurationInFrames: 5,
			numberOfTimes: 4,
			startOffset: 0,
		},
	} satisfies TSequence;
	const selection = {
		type: 'sequence' as const,
		nodePathInfo,
	};

	expect(isTimelineSequenceDurationDraggable(loopedSequence)).toBe(false);
	const loopedVideo = {
		...loopedSequence,
		type: 'video',
		src: 'video.mp4',
		muted: false,
		startMediaFrom: 0,
		mediaFrameAtSequenceZero: 0,
		playbackRate: 1,
		loopVolumeCurveBehavior: 'repeat',
		frozenMediaFrame: null,
	} satisfies TSequence;
	const sequences = [loopedVideo];
	const resizeTargets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: nodePathInfo,
		draggedSequenceMediaDurationDragLimits: null,
		selectedSequenceMediaDurationDragLimits: null,
		selectedItems: [selection],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				override: nodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeDurationPropStatuses([
			nodePathInfo.sequenceSubscriptionKey,
		]),
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	});
	expect(resizeTargets).toBeNull();
});

test('Timeline duration drag clamps explicit audio and video to the asset end', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	for (const type of ['audio', 'video'] as const) {
		const nodePathInfo = makeNodePathInfo(['body', type], []);
		const nodePath = nodePathInfo.sequenceSubscriptionKey;
		const sequences = [
			makeTimelineSequence({
				schema: Internals.baseSchema,
				type,
				duration: 200,
				from: -192,
			}),
		];
		const targets = getTimelineSequenceDurationDragTargets({
			draggedNodePathInfo: nodePathInfo,
			draggedSequenceMediaDurationDragLimits: {
				initialDuration: 200,
				maximumDuration: 225,
			},
			selectedSequenceMediaDurationDragLimits: null,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses: makeDurationPropStatuses([nodePath]),
			timelineDurationInFrames: 1000,
			getMediaDurationInSeconds: () => null,
		});

		expect(targets?.[0].maximumDuration).toBe(225);
		expect(
			getTimelineSequenceDurationDragChanges({
				targets: targets ?? [],
				deltaFrames: 100,
			})[0].value,
		).toBe(225);
	}
});

test('An overlong explicit Video can be shortened without snapping', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const sequences = [
		makeTimelineSequence({
			schema: Internals.baseSchema,
			type: 'video',
			duration: 300,
			from: -192,
		}),
	];
	const targets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: nodePathInfo,
		draggedSequenceMediaDurationDragLimits: {
			initialDuration: 300,
			maximumDuration: 225,
		},
		selectedSequenceMediaDurationDragLimits: null,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {override: nodePath},
		}).tracks,
		propStatuses: makeDurationPropStatuses([nodePath]),
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	});

	expect(targets?.[0].maximumDuration).toBe(300);
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: 1,
		}),
	).toEqual([]);
	expect(
		getTimelineSequenceDurationDragChanges({
			targets: targets ?? [],
			deltaFrames: -1,
		})[0].value,
	).toBe(299);
});

test('Timeline duration drag trims audio and video without an explicit duration', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	for (const type of ['audio', 'video'] as const) {
		const nodePathInfo = makeNodePathInfo(['body', type], []);
		const media = makeTimelineSequence({
			schema: Internals.baseSchema,
			type,
			duration: Infinity,
		});
		const nodePath = nodePathInfo.sequenceSubscriptionKey;
		const sequences = [media];
		const targets = getTimelineSequenceDurationDragTargets({
			draggedNodePathInfo: nodePathInfo,
			draggedSequenceMediaDurationDragLimits: {
				initialDuration: 70,
				maximumDuration: 77,
			},
			selectedSequenceMediaDurationDragLimits: null,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths: {
					override: nodePath,
				},
			}).tracks,
			propStatuses: {
				[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
					durationDependentKeyframes: null,
					effectsSource: 'editable',
					canUpdate: true,
					props: {
						durationInFrames: {
							status: 'static',
							keyframeDisplayOffsetAdjustment: null,
							codeValue: undefined,
						},
					},
					effects: [],
				},
			},
			timelineDurationInFrames: 1000,
			getMediaDurationInSeconds: () => null,
		});

		expect(isTimelineSequenceDurationDraggable(media)).toBe(true);
		expect(targets?.[0].initialDuration).toBe(70);
		expect(targets?.[0].maximumDuration).toBe(77);
		expect(
			getTimelineSequenceDurationDragChanges({
				targets: targets ?? [],
				deltaFrames: 10,
			})[0].value,
		).toBe(77);
		expect(
			getTimelineSequenceDurationDragChanges({
				targets: targets ?? [],
				deltaFrames: -10,
			}),
		).toEqual([
			{
				fileName: nodePath.absolutePath,
				nodePath,
				fieldKey: 'durationInFrames',
				value: 60,
				defaultValue: null,
				schema: Internals.baseSchema,
			},
		]);
	}
});

test('Timeline duration drag waits for an effective implicit media duration', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const sequences = [
		makeTimelineSequence({
			schema: Internals.baseSchema,
			type: 'video',
			duration: Infinity,
		}),
	];
	expect(
		getTimelineSequenceDurationDragTargets({
			draggedNodePathInfo: nodePathInfo,
			draggedSequenceMediaDurationDragLimits: null,
			selectedSequenceMediaDurationDragLimits: null,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses: {
				[Internals.makeSequencePropsSubscriptionKey(nodePath)]: {
					durationDependentKeyframes: null,
					effectsSource: 'editable',
					canUpdate: true,
					props: {
						durationInFrames: {
							status: 'static',
							keyframeDisplayOffsetAdjustment: null,
							codeValue: undefined,
						},
					},
					effects: [],
				},
			},
			timelineDurationInFrames: 1000,
			getMediaDurationInSeconds: () => null,
		}),
	).toBe(null);
});

test('Timeline duration drag clamps each selected sequence to one frame', () => {
	expect(
		getTimelineSequenceDurationDragValue({
			initialDuration: 4,
			deltaFrames: -10,
			maximumDuration: 1000,
		}),
	).toBe(1);
	expect(
		getTimelineSequenceDurationDragValue({
			initialDuration: 20,
			deltaFrames: -10,
			maximumDuration: 1000,
		}),
	).toBe(10);
});

test('Timeline duration drag is blocked if one selected sequence cannot update duration', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const firstNodePathInfo = makeNodePathInfo(['body', 0], []);
	const secondNodePathInfo = makeNodePathInfo(['body', 1], []);
	const propStatuses = makeDurationPropStatuses([
		firstNodePathInfo.sequenceSubscriptionKey,
	]);

	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(
			secondNodePathInfo.sequenceSubscriptionKey,
		)
	] = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {},
		effects: [],
	};

	const sequences = [
		makeTimelineSequence({
			schema,
			id: 'first',
			overrideId: 'first',
			duration: 40,
		}),
		makeTimelineSequence({
			schema,
			id: 'second',
			overrideId: 'second',
			duration: 15,
			from: 10,
		}),
	];
	expect(
		getTimelineSequenceDurationDragTargets({
			draggedNodePathInfo: firstNodePathInfo,
			draggedSequenceMediaDurationDragLimits: null,
			selectedSequenceMediaDurationDragLimits: null,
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
			propStatuses,
			timelineDurationInFrames: 1000,
			getMediaDurationInSeconds: () => null,
		}),
	).toBe(null);
});

test('Timeline duration drag is blocked if one selected sequence duration is keyframed', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const firstNodePathInfo = makeNodePathInfo(['body', 0], []);
	const secondNodePathInfo = makeNodePathInfo(['body', 1], []);
	const propStatuses = makeDurationPropStatuses([
		firstNodePathInfo.sequenceSubscriptionKey,
		secondNodePathInfo.sequenceSubscriptionKey,
	]);

	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(
			secondNodePathInfo.sequenceSubscriptionKey,
		)
	] = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {
			durationInFrames: {
				status: 'keyframed',
				keyframeSyntax: 'expression',
				keyframeDisplayOffsetAdjustment: null,
				interpolationFunction: 'interpolate',
				keyframes: [{frame: 0, value: 15}],
				easing: [{type: 'linear'}],
				clamping: {left: 'clamp', right: 'clamp'},
				posterize: undefined,
				output: undefined,
				outputType: null,
			},
		},
		effects: [],
	};

	const sequences = [
		makeTimelineSequence({
			schema,
			id: 'first',
			overrideId: 'first',
			duration: 40,
		}),
		makeTimelineSequence({
			schema,
			id: 'second',
			overrideId: 'second',
			duration: 15,
			from: 10,
		}),
	];
	expect(
		getTimelineSequenceDurationDragTargets({
			draggedNodePathInfo: firstNodePathInfo,
			draggedSequenceMediaDurationDragLimits: null,
			selectedSequenceMediaDurationDragLimits: null,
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
			propStatuses,
			timelineDurationInFrames: 1000,
			getMediaDurationInSeconds: () => null,
		}),
	).toBe(null);
});

test('Timeline duration drag ignores selection if dragged sequence is not selected', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const firstNodePathInfo = makeNodePathInfo(['body', 0], []);
	const secondNodePathInfo = makeNodePathInfo(['body', 1], []);
	const thirdNodePathInfo = makeNodePathInfo(['body', 2], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			id: 'first',
			overrideId: 'first',
			duration: 40,
		}),
		makeTimelineSequence({
			schema,
			id: 'second',
			overrideId: 'second',
			duration: 15,
			from: 10,
		}),
		makeTimelineSequence({
			schema,
			id: 'third',
			overrideId: 'third',
			duration: 25,
			from: 20,
		}),
	];
	const targets = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: firstNodePathInfo,
		draggedSequenceMediaDurationDragLimits: null,
		selectedSequenceMediaDurationDragLimits: null,
		selectedItems: [
			{type: 'sequence', nodePathInfo: secondNodePathInfo},
			{type: 'sequence', nodePathInfo: thirdNodePathInfo},
		],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				first: firstNodePathInfo.sequenceSubscriptionKey,
				second: secondNodePathInfo.sequenceSubscriptionKey,
				third: thirdNodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		propStatuses: makeDurationPropStatuses([
			firstNodePathInfo.sequenceSubscriptionKey,
			secondNodePathInfo.sequenceSubscriptionKey,
			thirdNodePathInfo.sequenceSubscriptionKey,
		]),
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	});

	expect(targets?.map((target) => target.nodePath)).toEqual([
		firstNodePathInfo.sequenceSubscriptionKey,
	]);
});
