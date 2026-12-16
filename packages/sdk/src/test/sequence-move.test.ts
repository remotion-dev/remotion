import {expect, test} from 'bun:test';
import {
	Internals,
	type InteractivitySchema,
	type PropStatuses,
	type SequenceNodePath,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {createTimelineCalculator} from '../calculate-timeline';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import {getTimelineSequenceTimingLimits} from '../get-timeline-sequence-timing-limits';
import {
	getTimelineSequenceFromDragChanges,
	getTimelineSequenceFromDragDelta,
	getTimelineSequenceFromDragKeyframeMoves,
	getTimelineSequenceFromDragTargets,
	getTimelineSequenceFromDragValue,
	timelineSequenceFromDragSnapThresholdPx,
} from '../sequence-move';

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
	duration = 100,
	from = 0,
	componentIdentity = null,
	currentRuntimeValueDotNotation = {},
	trimBefore = null,
	type = 'sequence',
	sequencePlaybackRate = 1,
}: {
	readonly schema: InteractivitySchema;
	readonly effects?: readonly {readonly schema: InteractivitySchema}[];
	readonly id?: string;
	readonly overrideId?: string;
	readonly parentId?: string | null;
	readonly duration?: number;
	readonly from?: number;
	readonly componentIdentity?: string | null;
	readonly currentRuntimeValueDotNotation?: Record<string, unknown>;
	readonly trimBefore?: number | null;
	readonly type?: TSequence['type'];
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
		showInTimeline: true,
		timelineOrder: null,
		loopDisplay: undefined,
		getStack: () => null,
		premountDisplay: null,
		postmountDisplay: null,
		controls: {
			schema,
			runtimeValues: {
				getSnapshot: () => currentRuntimeValueDotNotation,
				subscribe: () => () => undefined,
			},
			videoConfigValues: null,
			overrideId,
			supportsEffects: true,
			componentIdentity,
			componentName: '<Sequence>',
		},
		marker: null,
		refForOutline: null,
		isInsideSeries: false,
		effects: effects as TSequence['effects'],
		effectRuntimeValues: null,
		sequencePlaybackRate,
		playbackRateCurve: null,
		frozenFrame: null,
		startMediaFrom: 0,
	}) as TSequence;

const makeFromPropStatuses = (
	nodePaths: readonly SequencePropsSubscriptionKey[],
): PropStatuses => {
	const propStatuses: PropStatuses = {};
	for (const nodePath of nodePaths) {
		propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)] = {
			durationDependentKeyframes: null,
			canUpdate: true,
			props: {
				from: {
					status: 'static',
					keyframeDisplayOffsetAdjustment: null,
					codeValue: 0,
				},
			},
			effects: [],
		};
	}

	return propStatuses;
};

const getProjectedEffects: Parameters<
	typeof getTimelineSequenceFromDragTargets
>[0]['getProjectedEffects'] = ({sequence, propStatuses}) => ({
	effects: sequence.effects.map((definition) => ({definition})),
	propStatuses,
});

const getMediaDurationInSeconds = () => null;

test('Timeline from drag applies the same delta to selected sequences', () => {
	const calculate = createTimelineCalculator();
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
			type: 'audio',
		}),
	];
	const overrideIdsToNodePaths = {
		first: firstNodePathInfo.sequenceSubscriptionKey,
		second: secondNodePathInfo.sequenceSubscriptionKey,
	};
	const targets = getTimelineSequenceFromDragTargets({
		draggedNodePathInfo: firstNodePathInfo,
		selectedItems: [
			{type: 'sequence', nodePathInfo: firstNodePathInfo},
			{type: 'sequence', nodePathInfo: secondNodePathInfo},
		],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		overrideIdsToNodePaths,
		propStatuses: makeFromPropStatuses([
			firstNodePathInfo.sequenceSubscriptionKey,
			secondNodePathInfo.sequenceSubscriptionKey,
		]),
		getProjectedEffects,
		getMediaDurationInSeconds,
	});

	expect(targets?.map((target) => target.initialFrom)).toEqual([0, 10]);

	for (const [deltaFrames, expected] of [
		[-100, 0],
		[100, 79],
	]) {
		expect(
			getTimelineSequenceFromDragDelta({
				deltaFrames,
				timelineDurationInFrames: 90,
				pxPerFrame: 10,
				snappingEnabled: true,
				targets: targets!,
			}),
		).toBe(expected);
	}

	expect(
		getTimelineSequenceFromDragChanges({
			targets: targets ?? [],
			deltaFrames: 12,
		}).map((change) => change.value),
	).toEqual([12, 22]);
});

test('Timeline from drag only moves selected sequences without selected ancestors', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const parentNodePathInfo = makeNodePathInfo(['body', 0], []);
	const childNodePathInfo = makeNodePathInfo(['body', 0, 'children', 0], []);
	const videoNodePathInfo = makeNodePathInfo(['body', 1], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			id: 'parent',
			overrideId: 'parent',
			from: 10,
		}),
		makeTimelineSequence({
			schema,
			id: 'child',
			overrideId: 'child',
			parentId: 'parent',
			from: 5,
		}),
		makeTimelineSequence({
			schema,
			id: 'video',
			overrideId: 'video',
			from: 20,
			type: 'video',
		}),
	];
	const overrideIdsToNodePaths = {
		parent: parentNodePathInfo.sequenceSubscriptionKey,
		child: childNodePathInfo.sequenceSubscriptionKey,
		video: videoNodePathInfo.sequenceSubscriptionKey,
	};
	const targets = getTimelineSequenceFromDragTargets({
		draggedNodePathInfo: parentNodePathInfo,
		selectedItems: [
			{type: 'sequence', nodePathInfo: parentNodePathInfo},
			{type: 'sequence', nodePathInfo: childNodePathInfo},
			{type: 'sequence', nodePathInfo: videoNodePathInfo},
		],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		overrideIdsToNodePaths,
		propStatuses: makeFromPropStatuses([
			parentNodePathInfo.sequenceSubscriptionKey,
			childNodePathInfo.sequenceSubscriptionKey,
			videoNodePathInfo.sequenceSubscriptionKey,
		]),
		getProjectedEffects,
		getMediaDurationInSeconds,
	});

	expect(targets?.map((target) => target.initialFrom)).toEqual([10, 20]);
	expect(
		getTimelineSequenceFromDragChanges({
			targets: targets ?? [],
			deltaFrames: -4,
		}).map((change) => change.value),
	).toEqual([6, 16]);
});

test('Timeline from drag moves all owned sequence keyframes by the same delta', () => {
	const calculate = createTimelineCalculator();
	const schema = {
		'style.translate': {type: 'translate', default: '0px 0px'},
		opacity: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const propStatuses = makeFromPropStatuses([nodePath]);
	propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)] = {
		durationDependentKeyframes: null,
		canUpdate: true,
		props: {
			from: {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 0,
			},
			'style.translate': {
				status: 'keyframed',
				keyframeSyntax: 'expression',
				keyframeDisplayOffsetAdjustment: null,
				interpolationFunction: 'interpolate',
				keyframes: [
					{frame: 0, value: '0px 0px'},
					{frame: 40, value: '100px 50px'},
				],
				easing: [{type: 'linear'}],
				clamping: {left: 'extend', right: 'extend'},
				posterize: undefined,
				output: undefined,
			},
			opacity: {
				status: 'keyframed',
				keyframeSyntax: 'expression',
				keyframeDisplayOffsetAdjustment: null,
				interpolationFunction: 'interpolate',
				keyframes: [
					{frame: 10, value: 0},
					{frame: 20, value: 1},
				],
				easing: [{type: 'linear'}],
				clamping: {left: 'clamp', right: 'clamp'},
				posterize: undefined,
				output: undefined,
			},
		},
		effects: [],
	};
	const sequences = [
		makeTimelineSequence({
			schema,
			duration: 40,
			from: 0,
		}),
	];
	const overrideIdsToNodePaths = {override: nodePath};
	const targets = getTimelineSequenceFromDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		overrideIdsToNodePaths,
		propStatuses,
		getProjectedEffects,
		getMediaDurationInSeconds,
	});

	expect(
		getTimelineSequenceFromDragKeyframeMoves({
			targets: targets ?? [],
			deltaFrames: 12,
		}).sequenceKeyframes.map((keyframe) => [
			keyframe.fieldKey,
			keyframe.fromFrame,
			keyframe.toFrame,
		]),
	).toEqual([
		['style.translate', 0, 12],
		['style.translate', 40, 52],
		['opacity', 10, 22],
		['opacity', 20, 32],
	]);
});

test('Timeline from drag moves only descendant keyframes tied to an outer frame clock', () => {
	const calculate = createTimelineCalculator();
	const parentNodePathInfo = makeNodePathInfo(['body', 0], []);
	const parentNodePath = parentNodePathInfo.sequenceSubscriptionKey;
	const outerFrameDescendantNodePath = makeNodePathInfo(
		['body', 0, 'children', 0],
		[],
	).sequenceSubscriptionKey;
	const localFrameDescendantNodePath = makeNodePathInfo(
		['body', 1],
		[],
	).sequenceSubscriptionKey;
	const propStatuses = makeFromPropStatuses([parentNodePath]);
	const keyframedColorStatus = {
		status: 'keyframed' as const,
		keyframeSyntax: 'expression' as const,
		interpolationFunction: 'interpolateColors' as const,
		keyframes: [
			{frame: 0, value: '#0b84f3'},
			{frame: 100, value: '#f43b00'},
		],
		easing: [{type: 'linear' as const}],
		clamping: {left: 'extend' as const, right: 'extend' as const},
		posterize: undefined,
		output: undefined,
	};
	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(outerFrameDescendantNodePath)
	] = {
		durationDependentKeyframes: null,
		canUpdate: true,
		props: {
			color: {
				...keyframedColorStatus,
				keyframeDisplayOffsetAdjustment: 0,
			},
		},
		effects: [],
	};
	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(localFrameDescendantNodePath)
	] = {
		durationDependentKeyframes: null,
		canUpdate: true,
		props: {
			color: {
				...keyframedColorStatus,
				keyframeDisplayOffsetAdjustment: null,
			},
		},
		effects: [],
	};

	const sequences = [
		makeTimelineSequence({
			schema: {},
			id: 'parent',
			overrideId: 'parent-override',
		}),
		makeTimelineSequence({
			schema: {color: {type: 'color', default: '#000000'}},
			id: 'outer-frame-descendant',
			overrideId: 'outer-frame-descendant-override',
			parentId: 'parent',
		}),
		makeTimelineSequence({
			schema: {color: {type: 'color', default: '#000000'}},
			id: 'local-frame-descendant',
			overrideId: 'local-frame-descendant-override',
			parentId: 'parent',
		}),
	];
	const overrideIdsToNodePaths = {
		'parent-override': parentNodePath,
		'outer-frame-descendant-override': outerFrameDescendantNodePath,
		'local-frame-descendant-override': localFrameDescendantNodePath,
	};
	const targets = getTimelineSequenceFromDragTargets({
		draggedNodePathInfo: parentNodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo: parentNodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		overrideIdsToNodePaths,
		propStatuses,
		getProjectedEffects,
		getMediaDurationInSeconds,
	});

	expect(
		getTimelineSequenceFromDragKeyframeMoves({
			targets: targets ?? [],
			deltaFrames: 10,
		}).sequenceKeyframes.map((keyframe) => ({
			nodePath: keyframe.nodePath,
			fromFrame: keyframe.fromFrame,
			toFrame: keyframe.toFrame,
			keyframeDisplayOffsetAdjustmentDelta:
				keyframe.keyframeDisplayOffsetAdjustmentDelta,
		})),
	).toEqual([
		{
			nodePath: outerFrameDescendantNodePath,
			fromFrame: 0,
			toFrame: 10,
			keyframeDisplayOffsetAdjustmentDelta: -10,
		},
		{
			nodePath: outerFrameDescendantNodePath,
			fromFrame: 100,
			toFrame: 110,
			keyframeDisplayOffsetAdjustmentDelta: -10,
		},
	]);
});

test('Timeline from drag moves owned effect keyframes by the same delta', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const effectSchema = {
		intensity: {type: 'number', default: 0, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], [], true, [
		['0', 'intensity'],
	]);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const propStatuses = makeFromPropStatuses([nodePath]);
	propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)] = {
		durationDependentKeyframes: null,
		canUpdate: true,
		props: {
			from: {
				status: 'static',
				keyframeDisplayOffsetAdjustment: null,
				codeValue: 0,
			},
		},
		effects: [
			{
				canUpdate: true,
				callee: 'halftone',
				importPath: '@remotion/effects/halftone',
				effectIndex: 0,
				props: {
					intensity: {
						status: 'keyframed',
						keyframeSyntax: 'expression',
						keyframeDisplayOffsetAdjustment: null,
						interpolationFunction: 'interpolate',
						keyframes: [
							{frame: 5, value: 10},
							{frame: 25, value: 20},
						],
						easing: [{type: 'linear'}],
						clamping: {left: 'clamp', right: 'clamp'},
						posterize: undefined,
						output: undefined,
					},
				},
			},
		],
	};
	const sequences = [
		makeTimelineSequence({
			schema,
			effects: [{schema: effectSchema}],
		}),
	];
	const overrideIdsToNodePaths = {override: nodePath};
	const targets = getTimelineSequenceFromDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		overrideIdsToNodePaths,
		propStatuses,
		getProjectedEffects,
		getMediaDurationInSeconds,
	});

	expect(
		getTimelineSequenceFromDragKeyframeMoves({
			targets: targets ?? [],
			deltaFrames: -7,
		}).effectKeyframes.map((keyframe) => [
			keyframe.effectIndex,
			keyframe.fieldKey,
			keyframe.fromFrame,
			keyframe.toFrame,
		]),
	).toEqual([
		[0, 'intensity', 5, -2],
		[0, 'intensity', 25, 18],
	]);
});

test('Timeline from drag supports negative offsets', () => {
	expect(
		getTimelineSequenceFromDragValue({
			initialFrom: 4,
			deltaFrames: -10,
		}),
	).toBe(-6);
});

test('Timeline from drag snaps a root sequence to frame 0', () => {
	const nodePath = makeNodePathInfo(['body', 0], []).sequenceSubscriptionKey;
	const target = {
		parentPlaybackRate: 1,
		canSnapToTimelineStart: true,
		minimumDeltaFrames: -100,
		maximumDeltaFrames: Infinity,
		initialTimelineStart: 8,
		effectKeyframes: [],
		fileName: nodePath.absolutePath,
		initialFrom: 8,
		nodePath,
		sequenceKeyframes: [],
	};
	const pxPerFrame = timelineSequenceFromDragSnapThresholdPx / 2;

	expect(
		getTimelineSequenceFromDragDelta({
			timelineDurationInFrames: 90,
			deltaFrames: -6,
			pxPerFrame,
			snappingEnabled: true,
			targets: [target],
		}),
	).toBe(-8);
	expect(
		getTimelineSequenceFromDragDelta({
			timelineDurationInFrames: 90,
			deltaFrames: -6,
			pxPerFrame,
			snappingEnabled: false,
			targets: [target],
		}),
	).toBe(-6);
	expect(
		getTimelineSequenceFromDragDelta({
			timelineDurationInFrames: 90,
			deltaFrames: -5,
			pxPerFrame,
			snappingEnabled: true,
			targets: [target],
		}),
	).toBe(-5);
});

test('Timeline from drag does not snap nested sequences to the timeline start', () => {
	const nodePath = makeNodePathInfo(['body', 0], []).sequenceSubscriptionKey;

	expect(
		getTimelineSequenceFromDragDelta({
			timelineDurationInFrames: 90,
			deltaFrames: -6,
			pxPerFrame: timelineSequenceFromDragSnapThresholdPx / 2,
			snappingEnabled: true,
			targets: [
				{
					parentPlaybackRate: 1,
					canSnapToTimelineStart: false,
					minimumDeltaFrames: -100,
					maximumDeltaFrames: Infinity,
					initialTimelineStart: 8,
					effectKeyframes: [],
					fileName: nodePath.absolutePath,
					initialFrom: 8,
					nodePath,
					sequenceKeyframes: [],
				},
			],
		}),
	).toBe(-6);
});

test('Timeline from drag saves relative from for nested sequences', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const childNodePathInfo = makeNodePathInfo(['body', 1], []);
	const sequences = [
		makeTimelineSequence({
			schema,
			id: 'parent',
			overrideId: 'parent',
			duration: 100,
			from: 50,
		}),
		makeTimelineSequence({
			schema,
			id: 'child',
			overrideId: 'child',
			duration: 20,
			from: 10,
			parentId: 'parent',
		}),
	];
	const overrideIdsToNodePaths = {
		child: childNodePathInfo.sequenceSubscriptionKey,
	};
	const targets = getTimelineSequenceFromDragTargets({
		draggedNodePathInfo: childNodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo: childNodePathInfo}],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		overrideIdsToNodePaths,
		propStatuses: makeFromPropStatuses([
			childNodePathInfo.sequenceSubscriptionKey,
		]),
		getProjectedEffects,
		getMediaDurationInSeconds,
	});

	expect(targets?.map((target) => target.initialFrom)).toEqual([10]);
	expect(
		getTimelineSequenceFromDragChanges({
			targets: targets ?? [],
			deltaFrames: 5,
		}).map((change) => change.value),
	).toEqual([15]);
});

test('Timeline from drag is blocked if one selected sequence cannot update from', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const firstNodePathInfo = makeNodePathInfo(['body', 0], []);
	const secondNodePathInfo = makeNodePathInfo(['body', 1], []);
	const propStatuses = makeFromPropStatuses([
		firstNodePathInfo.sequenceSubscriptionKey,
	]);

	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(
			secondNodePathInfo.sequenceSubscriptionKey,
		)
	] = {
		durationDependentKeyframes: null,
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
	const overrideIdsToNodePaths = {
		first: firstNodePathInfo.sequenceSubscriptionKey,
		second: secondNodePathInfo.sequenceSubscriptionKey,
	};
	expect(
		getTimelineSequenceFromDragTargets({
			draggedNodePathInfo: firstNodePathInfo,
			selectedItems: [
				{type: 'sequence', nodePathInfo: firstNodePathInfo},
				{type: 'sequence', nodePathInfo: secondNodePathInfo},
			],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths,
			}).tracks,
			overrideIdsToNodePaths,
			propStatuses,
			getProjectedEffects,
			getMediaDurationInSeconds,
		}),
	).toBe(null);
});

test('Timeline from drag removes the prop at the default value', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const [change] = getTimelineSequenceFromDragChanges({
		targets: [
			{
				parentPlaybackRate: 1,
				canSnapToTimelineStart: true,
				minimumDeltaFrames: -100,
				maximumDeltaFrames: Infinity,
				initialTimelineStart: 8,
				effectKeyframes: [],
				fileName: nodePathInfo.sequenceSubscriptionKey.absolutePath,
				initialFrom: 5,
				nodePath: nodePathInfo.sequenceSubscriptionKey,
				sequenceKeyframes: [],
			},
		],
		deltaFrames: -5,
	});

	expect(change).toEqual({
		fileName: nodePathInfo.sequenceSubscriptionKey.absolutePath,
		nodePath: nodePathInfo.sequenceSubscriptionKey,
		fieldKey: 'from',
		value: 0,
		defaultValue: '0',
		schema: NoReactInternals.sequenceSchema,
	});
});

test.each([
	{
		name: 'negative ancestor',
		parentFrom: -30,
		parentDuration: 300,
		parentTrimBefore: 0,
		childFrom: 10,
		childDuration: 60,
		deltaFrames: -10,
		expectedFrom: 0,
	},
	{
		name: 'trimmed ancestor',
		parentFrom: 0,
		parentDuration: 300,
		parentTrimBefore: 30,
		childFrom: 10,
		childDuration: 60,
		deltaFrames: -10,
		expectedFrom: 0,
	},
	{
		name: 'clipped trailing edge',
		parentFrom: 0,
		parentDuration: 60,
		parentTrimBefore: 0,
		childFrom: 40,
		childDuration: 40,
		deltaFrames: 10,
		expectedFrom: 50,
	},
])('Timeline moves preserve existing ancestor clipping: $name', (scenario) => {
	const calculate = createTimelineCalculator();
	const nodePathInfo = makeNodePathInfo(['body', 0, 'children', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const parent = makeTimelineSequence({
		schema: {},
		id: 'parent',
		overrideId: 'parent',
		from: scenario.parentFrom,
		duration: scenario.parentDuration,
		trimBefore: scenario.parentTrimBefore,
	});
	const child = makeTimelineSequence({
		schema: {},
		id: 'child',
		overrideId: 'child',
		parentId: parent.id,
		from: scenario.childFrom,
		duration: scenario.childDuration,
	});
	const sequences = [parent, child];
	const overrideIdsToNodePaths = {child: nodePath};
	const propStatuses = makeFromPropStatuses([nodePath]);
	const {tracks} = calculate({sequences, overrideIdsToNodePaths});
	const limits = getTimelineSequenceTimingLimits({
		getMediaDurationInSeconds,
		track: tracks.find((t) => t.sequence.id === child.id)!,
		tracks,
		sequences,
		propStatuses,
		timelineDurationInFrames: 600,
		movingSequenceIds: null,
	});
	// Re-entering the existing From in the inspector must preserve it.
	expect(
		Math.max(limits.minimumFrom, Math.min(limits.maximumFrom, child.from)),
	).toBe(child.from);
	expect(scenario.expectedFrom).toBeGreaterThanOrEqual(limits.minimumFrom);
	expect(scenario.expectedFrom).toBeLessThanOrEqual(limits.maximumFrom);
	const targets = getTimelineSequenceFromDragTargets({
		draggedNodePathInfo: nodePathInfo,
		selectedItems: [],
		sequences,
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		overrideIdsToNodePaths,
		propStatuses,
		getProjectedEffects,
		getMediaDurationInSeconds,
	});
	expect(targets).not.toBeNull();
	const deltaFrames = getTimelineSequenceFromDragDelta({
		targets: targets!,
		deltaFrames: scenario.deltaFrames,
		timelineDurationInFrames: 600,
		pxPerFrame: 10,
		snappingEnabled: false,
	});
	const changes = getTimelineSequenceFromDragChanges({
		targets: targets!,
		deltaFrames,
	});
	expect(changes.map((c) => c.value)).toEqual([scenario.expectedFrom]);
	const movedTracks = calculate({
		sequences: [parent, {...child, from: Number(changes[0].value)}],
		overrideIdsToNodePaths,
	}).tracks;
	expect(
		movedTracks.find((t) => t.sequence.id === child.id)!.sequence.duration,
	).toBeGreaterThanOrEqual(1);
});

test.each([
	{parentPlaybackRate: 1, media: false},
	{parentPlaybackRate: 2, media: false},
	{parentPlaybackRate: 1, media: true},
])(
	'Timeline moves stop at Track neighbours after timing edits: %j',
	({parentPlaybackRate, media}) => {
		const calculate = createTimelineCalculator();
		const nodePathInfo = makeNodePathInfo(['body', 0, 'children', 1], []);
		const nodePath = nodePathInfo.sequenceSubscriptionKey;
		const parent = makeTimelineSequence({
			schema: {},
			id: 'track',
			overrideId: 'track',
			from: 30,
			duration: 400,
			sequencePlaybackRate: parentPlaybackRate,
			componentIdentity: 'dev.remotion.remotion.Track',
		});
		parent.timelineTrack = {
			id: parent.id,
			role: 'track',
			name: 'Track',
			seriesOffset: null,
		};
		const previous = makeTimelineSequence({
			schema: {},
			id: 'previous',
			overrideId: 'previous',
			parentId: parent.id,
			duration: 80,
		});
		const child = makeTimelineSequence({
			schema: Internals.sequenceSchema,
			id: 'child',
			overrideId: 'child',
			parentId: parent.id,
			from: 100,
			duration: media ? 34 : 40,
			type: media ? 'video' : 'sequence',
			componentIdentity: media ? 'dev.remotion.media.Video' : null,
			currentRuntimeValueDotNotation: media
				? {durationInFrames: 42, playbackRate: 2, trimBefore: 30}
				: {},
		});
		const next = makeTimelineSequence({
			schema: {},
			id: 'next',
			overrideId: 'next',
			parentId: parent.id,
			from: 160,
			duration: 60,
		});
		for (const item of [previous, child, next])
			item.timelineTrack = {
				id: parent.id,
				role: 'clip',
				name: 'Track',
				seriesOffset: null,
			};
		const sequences = [parent, previous, child, next];
		const overrideIdsToNodePaths = {child: nodePath};
		const propStatuses = makeFromPropStatuses([nodePath]);
		if (media) {
			const status =
				propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
			if (!status.canUpdate) throw new Error('Expected editable media');
			status.props.durationInFrames = {
				status: 'static',
				codeValue: 68,
				keyframeDisplayOffsetAdjustment: null,
			};
		}

		const targets = getTimelineSequenceFromDragTargets({
			draggedNodePathInfo: nodePathInfo,
			selectedItems: [],
			sequences,
			tracks: calculate({
				sequences,
				overrideIdsToNodePaths,
			}).tracks,
			overrideIdsToNodePaths,
			propStatuses,
			getProjectedEffects,
			getMediaDurationInSeconds,
		});
		expect(targets).not.toBeNull();
		for (const [requestedDelta, expectedFrom] of [
			[-1000, 80],
			[1000, media ? 126 : 120],
		]) {
			const deltaFrames = getTimelineSequenceFromDragDelta({
				targets: targets!,
				deltaFrames: requestedDelta,
				timelineDurationInFrames: 600,
				pxPerFrame: 10,
				snappingEnabled: false,
			});
			const changes = getTimelineSequenceFromDragChanges({
				targets: targets!,
				deltaFrames,
			});
			expect(changes.map((c) => c.value)).toEqual([expectedFrom]);
			const movedTracks = calculate({
				sequences: [
					parent,
					previous,
					{...child, from: Number(changes[0].value)},
					next,
				],
				overrideIdsToNodePaths,
			}).tracks;
			const moved = movedTracks.find(
				(t) => t.sequence.id === child.id,
			)!.sequence;
			const before = movedTracks.find(
				(t) => t.sequence.id === previous.id,
			)!.sequence;
			const after = movedTracks.find(
				(t) => t.sequence.id === next.id,
			)!.sequence;
			expect(moved.from).toBeGreaterThanOrEqual(before.from + before.duration);
			expect(moved.from + moved.duration).toBeLessThanOrEqual(after.from);
		}
	},
);
