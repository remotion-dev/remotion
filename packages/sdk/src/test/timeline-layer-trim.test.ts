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
import {getEditorSequenceSelectionKey} from '../selection';
import {getTimelineLayerTrimEndReason} from '../sequence-actions';
import {
	getTimelineSequenceDurationDragValue,
	getTimelineSequenceEndFieldValue,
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

type MediaLimits = {
	readonly initialDuration: number;
	readonly maximumDuration: number;
};

const trimEnd = ({
	dragged,
	selectedItems,
	sequences,
	overrideIdsToNodePaths,
	propStatuses,
	compositionDurationInFrames,
	mediaLimits = null,
}: {
	readonly dragged: SequenceNodePathInfo;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: TSequence[];
	readonly overrideIdsToNodePaths: Record<string, SequencePropsSubscriptionKey>;
	readonly propStatuses: PropStatuses;
	readonly compositionDurationInFrames: number;
	readonly mediaLimits?:
		| readonly (readonly [SequenceNodePathInfo, MediaLimits])[]
		| null;
}): TimelineLayerTrim =>
	getTimelineLayerTrim({
		edge: 'end',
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
		getMediaDurationDragLimits:
			mediaLimits === null
				? null
				: (nodePathInfo) =>
						mediaLimits.find(
							([info]) =>
								getEditorSequenceSelectionKey(info) ===
								getEditorSequenceSelectionKey(nodePathInfo),
						)?.[1] ?? null,
	});

const canTrim = (trim: TimelineLayerTrim) => {
	if (!trim.canTrim) {
		throw new Error(`Expected a trim, got ${trim.reason}`);
	}

	return trim;
};

const values = (trim: TimelineLayerTrim, delta: number) =>
	canTrim(trim)
		.getResult({delta})
		.optimisticValues.map(({value}) => value.value);

const changedValues = (trim: TimelineLayerTrim, delta: number) =>
	canTrim(trim)
		.getResult({delta})
		.propChanges.map(({value}) => value);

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

test('applies the same delta to selected layers', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const trim = canTrim(
		trimEnd({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeDurationPropStatuses([
				first.sequenceSubscriptionKey,
				second.sequenceSubscriptionKey,
			]),
			compositionDurationInFrames: 1000,
		}),
	);

	expect(trim.nodePathInfos).toEqual([first, second]);
	expect(trim.initialValues.map(({value}) => value.value)).toEqual([40, 15]);
	expect(values(trim, 10_000)).toEqual([1000, 990]);
	expect(changedValues(trim, -10)).toEqual([30, 5]);
	expect(
		trim.getResult({delta: -10}).propChanges.map((change) => change.schema),
	).toEqual([schema, schema]);
});

test('clamps each selected media layer to the end of its file', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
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
		dragged: first,
		selectedItems,
		sequences,
		overrideIdsToNodePaths,
		propStatuses: makeDurationPropStatuses([
			first.sequenceSubscriptionKey,
			second.sequenceSubscriptionKey,
		]),
		compositionDurationInFrames: 1000,
	};

	expect(
		trimEnd({
			...common,
			mediaLimits: [[first, {initialDuration: 40, maximumDuration: 45}]],
		}),
	).toEqual({
		canTrim: false,
		reason: 'unknown-media-duration',
		nodePathInfo: second,
	});

	const trim = trimEnd({
		...common,
		mediaLimits: [
			[first, {initialDuration: 40, maximumDuration: 45}],
			[second, {initialDuration: 15, maximumDuration: 18}],
		],
	});
	expect(changedValues(trim, 10)).toEqual([45, 18]);
	expect(changedValues(trim, -10)).toEqual([30, 5]);
	expect(canTrim(trim).getResult({delta: 10}).limitReasons).toEqual([
		'source-end',
		'source-end',
	]);
});

test('the rolling edit gets media limits of the dragged layer and of the registry', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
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
		draggedNodePathInfo: first,
		draggedSequenceMediaDurationDragLimits: {
			initialDuration: 40,
			maximumDuration: 45,
		},
		selectedItems,
		sequences,
		tracks: EditorInternals.createTimelineCalculator()({
			sequences,
			overrideIdsToNodePaths,
		}).tracks,
		propStatuses: makeDurationPropStatuses([
			first.sequenceSubscriptionKey,
			second.sequenceSubscriptionKey,
		]),
		timelineDurationInFrames: 1000,
		getMediaDurationInSeconds: () => null,
	};

	expect(
		EditorInternals.getTimelineSequenceDurationDragTargets({
			...common,
			selectedSequenceMediaDurationDragLimits: null,
		}),
	).toBe(null);

	const targets =
		EditorInternals.getTimelineSequenceDurationDragTargets({
			...common,
			selectedSequenceMediaDurationDragLimits: new Map([
				[
					getEditorSequenceSelectionKey(second),
					{initialDuration: 15, maximumDuration: 18},
				],
			]),
		}) ?? [];
	const valuesAt = (deltaFrames: number) =>
		targets.map((target) =>
			getTimelineSequenceDurationDragValue({
				initialDuration: target.initialDuration,
				deltaFrames,
				maximumDuration: target.maximumDuration,
				minimumDuration: target.minimumDuration,
			}),
		);
	expect(valuesAt(10)).toEqual([45, 18]);
	expect(valuesAt(-10)).toEqual([30, 5]);
});

test('trims media like other layers if the application has no media limits', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const trim = trimEnd({
		dragged: nodePathInfo,
		selectedItems: [],
		sequences: [
			makeTimelineSequence({schema, type: 'video', duration: 40, from: 20}),
		],
		overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
		propStatuses: makeDurationPropStatuses([
			nodePathInfo.sequenceSubscriptionKey,
		]),
		compositionDurationInFrames: 100,
	});

	expect(changedValues(trim, 10)).toEqual([50]);
	expect(changedValues(trim, 100)).toEqual([80]);
	expect(canTrim(trim).getResult({delta: 100}).limitReasons).toEqual([
		'composition-edge',
	]);
});

test('uses the declared duration for negative from values, and changes nothing at delta 0', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const trim = canTrim(
		trimEnd({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [makeTimelineSequence({schema, duration: 36, from: -3})],
			overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
			propStatuses: makeDurationPropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
			compositionDurationInFrames: 1000,
		}),
	);

	expect(trim.initialValues.map(({value}) => value.value)).toEqual([36]);
	expect(trim.getResult({delta: 0})).toEqual({
		delta: 0,
		snapFrame: null,
		limitReasons: [],
		optimisticValues: trim.initialValues,
		propChanges: [],
	});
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
])('retains one visible frame: $name', (scenario) => {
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
	const {propChanges} = canTrim(
		trimEnd({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [parent, child],
			overrideIdsToNodePaths,
			propStatuses: makeDurationPropStatuses([nodePath]),
			compositionDurationInFrames: 600,
		}),
	).getResult({delta: -1000});

	expect(propChanges.map(({key, value}) => ({key, value}))).toEqual([
		{
			key: 'durationInFrames',
			value: scenario.expectedDurationInFrames,
		},
	]);

	const resizedTracks = calculate({
		sequences: [
			parent,
			{
				...child,
				duration: Number(propChanges[0].value) / child.sequencePlaybackRate,
			},
		],
		overrideIdsToNodePaths,
	}).tracks;
	expect(
		resizedTracks.find((track) => track.sequence.id === child.id)?.sequence
			.duration,
	).toBe(1);
});

test('clamps to the composition end', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const trim = trimEnd({
		dragged: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences: [makeTimelineSequence({schema, duration: 40, from: 30})],
		overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
		propStatuses: makeDurationPropStatuses([
			nodePathInfo.sequenceSubscriptionKey,
		]),
		compositionDurationInFrames: 180,
	});

	expect(changedValues(trim, 200)).toEqual([150]);
	expect(canTrim(trim).getResult({delta: 200})).toMatchObject({
		delta: 110,
		limitReasons: ['composition-edge'],
	});
});

test('trims interactive video layers', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const video = makeTimelineSequence({
		schema: Internals.baseSchema,
		type: 'video',
		duration: 78,
	});

	expect(isTimelineSequenceDurationDraggable(video)).toBe(true);
	const trim = canTrim(
		trimEnd({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [video],
			overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
			propStatuses: makeDurationPropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
			compositionDurationInFrames: 1000,
			mediaLimits: [
				[nodePathInfo, {initialDuration: 78, maximumDuration: 1000}],
			],
		}),
	);
	expect(trim.initialValues).toEqual([
		{
			nodePathInfo,
			effectIndex: null,
			key: 'durationInFrames',
			value: {type: 'static', value: 78},
		},
	]);
	expect(trim.getResult({delta: -1000}).limitReasons).toEqual([
		'minimum-duration',
	]);
	expect(trim.getResult({delta: 1000}).limitReasons).toEqual([
		'composition-edge',
	]);
	expect(trim.getResult({delta: 1}).propChanges).toEqual([
		{
			type: 'static',
			nodePathInfo,
			key: 'durationInFrames',
			value: 79,
			defaultValue: null,
			schema: Internals.baseSchema,
		},
	]);
});

test('edits durationInFrames in the child clock', () => {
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
	const trim = canTrim(
		trimEnd({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			overrideIdsToNodePaths: {override: nodePath},
			propStatuses,
			compositionDurationInFrames: 1000,
		}),
	);

	expect(
		EditorInternals.getTimelineSequenceDurationDragTargets({
			draggedNodePathInfo: nodePathInfo,
			draggedSequenceMediaDurationDragLimits: null,
			selectedSequenceMediaDurationDragLimits: null,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences,
			tracks: EditorInternals.createTimelineCalculator()({
				sequences,
				overrideIdsToNodePaths: {override: nodePath},
			}).tracks,
			propStatuses,
			timelineDurationInFrames: 1000,
			getMediaDurationInSeconds: () => null,
		})?.[0].endField,
	).toEqual({
		fieldKey: 'durationInFrames',
		trimBefore: 4,
		playbackRate: 2,
	});
	expect(trim.initialValues.map(({value}) => value.value)).toEqual([20]);
	expect(trim.getResult({delta: 2}).propChanges[0]).toMatchObject({
		key: 'durationInFrames',
		value: 24,
	});
	expect(trim.getResult({delta: 2}).delta).toBe(2);
});

test('does not write floating point noise into durationInFrames', () => {
	// durationInFrames={20} playbackRate={1.1}, dragged one frame longer:
	// (20 / 1.1 + 1) * 1.1 is 21.099999999999998 without normalization.
	expect(
		getTimelineSequenceEndFieldValue({
			endField: {
				fieldKey: 'durationInFrames',
				trimBefore: 0,
				playbackRate: 1.1,
			},
			durationInFrames: 20 / 1.1 + 1,
		}),
	).toBe(21.1);
});

test('uses the rate of a speed curve for durationInFrames', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const trim = canTrim(
		trimEnd({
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
			propStatuses: makeDurationPropStatuses([nodePath]),
			compositionDurationInFrames: 1000,
		}),
	);

	expect(trim.getResult({delta: 2}).propChanges[0].value).toBe(36);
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
	});
	const result = canTrim(
		trimEnd({
			dragged: nodePathInfo,
			selectedItems: [],
			sequences: [parent, child],
			overrideIdsToNodePaths: {child: nodePathInfo.sequenceSubscriptionKey},
			propStatuses: makeDurationPropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
			compositionDurationInFrames: 1000,
		}),
	).getResult({delta: 5});

	expect(result.delta).toBe(5);
	expect(result.propChanges.map(({value}) => value)).toEqual([50]);
	expect(structuredClone(result)).toEqual(result);
});

test('the initial duration of a layer that takes the length of its content is its visible length', () => {
	const schema = {} satisfies InteractivitySchema;
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const trim = canTrim(
		trimEnd({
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
			propStatuses: makeDurationPropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
			compositionDurationInFrames: 50,
		}),
	);

	expect(trim.initialValues.map(({value}) => value.value)).toEqual([25]);
	expect(changedValues(trim, -5)).toEqual([20]);
});

test('Looping layers cannot be trimmed', () => {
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
	expect(
		trimEnd({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [loopedVideo],
			overrideIdsToNodePaths: {override: nodePathInfo.sequenceSubscriptionKey},
			propStatuses: makeDurationPropStatuses([
				nodePathInfo.sequenceSubscriptionKey,
			]),
			compositionDurationInFrames: 1000,
			mediaLimits: [],
		}),
	).toEqual({canTrim: false, reason: 'looped', nodePathInfo});
});

test('clamps explicit audio and video to the end of the file', () => {
	for (const type of ['audio', 'video'] as const) {
		const nodePathInfo = makeNodePathInfo(['body', type], []);
		const nodePath = nodePathInfo.sequenceSubscriptionKey;
		const trim = trimEnd({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [
				makeTimelineSequence({
					schema: Internals.baseSchema,
					type,
					duration: 200,
					from: -192,
				}),
			],
			overrideIdsToNodePaths: {override: nodePath},
			propStatuses: makeDurationPropStatuses([nodePath]),
			compositionDurationInFrames: 1000,
			mediaLimits: [
				[nodePathInfo, {initialDuration: 200, maximumDuration: 225}],
			],
		});

		expect(values(trim, 10_000)).toEqual([225]);
		expect(changedValues(trim, 100)).toEqual([225]);
	}
});

test('an overlong explicit Video can be shortened without snapping', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const trim = trimEnd({
		dragged: nodePathInfo,
		selectedItems: [{type: 'sequence', nodePathInfo}],
		sequences: [
			makeTimelineSequence({
				schema: Internals.baseSchema,
				type: 'video',
				duration: 300,
				from: -192,
			}),
		],
		overrideIdsToNodePaths: {override: nodePath},
		propStatuses: makeDurationPropStatuses([nodePath]),
		compositionDurationInFrames: 1000,
		mediaLimits: [[nodePathInfo, {initialDuration: 300, maximumDuration: 225}]],
	});

	expect(values(trim, 10_000)).toEqual([300]);
	expect(changedValues(trim, 1)).toEqual([]);
	expect(canTrim(trim).getResult({delta: 1}).snapFrame).toBe(null);
	expect(changedValues(trim, -1)).toEqual([299]);
});

test('trims audio and video without an explicit duration', () => {
	for (const type of ['audio', 'video'] as const) {
		const nodePathInfo = makeNodePathInfo(['body', type], []);
		const media = makeTimelineSequence({
			schema: Internals.baseSchema,
			type,
			duration: Infinity,
		});
		const nodePath = nodePathInfo.sequenceSubscriptionKey;
		const trim = canTrim(
			trimEnd({
				dragged: nodePathInfo,
				selectedItems: [{type: 'sequence', nodePathInfo}],
				sequences: [media],
				overrideIdsToNodePaths: {override: nodePath},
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
				compositionDurationInFrames: 1000,
				mediaLimits: [
					[nodePathInfo, {initialDuration: 70, maximumDuration: 77}],
				],
			}),
		);

		expect(isTimelineSequenceDurationDraggable(media)).toBe(true);
		expect(trim.initialValues.map(({value}) => value.value)).toEqual([70]);
		expect(values(trim, 10_000)).toEqual([77]);
		expect(changedValues(trim, 10)).toEqual([77]);
		expect(trim.getResult({delta: -10}).propChanges).toEqual([
			{
				type: 'static',
				nodePathInfo,
				key: 'durationInFrames',
				value: 60,
				defaultValue: null,
				schema: Internals.baseSchema,
			},
		]);
	}
});

test('waits for the length of media without an explicit duration', () => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	expect(
		trimEnd({
			dragged: nodePathInfo,
			selectedItems: [{type: 'sequence', nodePathInfo}],
			sequences: [
				makeTimelineSequence({
					schema: Internals.baseSchema,
					type: 'video',
					duration: Infinity,
				}),
			],
			overrideIdsToNodePaths: {override: nodePath},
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
			compositionDurationInFrames: 1000,
			mediaLimits: [],
		}),
	).toEqual({
		canTrim: false,
		reason: 'unknown-media-duration',
		nodePathInfo,
	});
});

test('clamps each selected sequence to one frame', () => {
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

test('trims no layer if one selected layer has no durationInFrames prop', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const propStatuses = makeDurationPropStatuses([
		first.sequenceSubscriptionKey,
	]);
	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(second.sequenceSubscriptionKey)
	] = {
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		canUpdate: true,
		props: {},
		effects: [],
	};

	expect(
		trimEnd({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses,
			compositionDurationInFrames: 1000,
		}),
	).toEqual({canTrim: false, reason: 'no-duration-prop', nodePathInfo: second});
});

test('trims no layer if the duration of one selected layer is keyframed', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const propStatuses = makeDurationPropStatuses([
		first.sequenceSubscriptionKey,
		second.sequenceSubscriptionKey,
	]);
	propStatuses[
		Internals.makeSequencePropsSubscriptionKey(second.sequenceSubscriptionKey)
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

	expect(
		trimEnd({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses,
			compositionDurationInFrames: 1000,
		}),
	).toEqual({
		canTrim: false,
		reason: 'duration-not-static',
		nodePathInfo: second,
	});
});

test('trims no layer if the source of one selected layer is unknown', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);

	expect(
		trimEnd({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeDurationPropStatuses([first.sequenceSubscriptionKey]),
			compositionDurationInFrames: 1000,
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
		propStatuses: makeDurationPropStatuses([
			first.sequenceSubscriptionKey,
			second.sequenceSubscriptionKey,
		]),
		compositionDurationInFrames: 1000,
	};

	expect(
		trimEnd({
			...common,
			dragged: first,
			selectedItems: [...selectedItems, keyframe],
		}),
	).toEqual({canTrim: false, reason: 'mixed-selection', nodePathInfo: first});
	expect(
		canTrim(trimEnd({...common, dragged: first, selectedItems: [keyframe]}))
			.nodePathInfos,
	).toEqual([first]);
});

test('a layer that is not in the timeline cannot be trimmed', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, sequences, overrideIdsToNodePaths} = twoSequences(schema);
	const missing = makeNodePathInfo(['body', 7], []);

	expect(
		trimEnd({
			dragged: missing,
			selectedItems: [],
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeDurationPropStatuses([first.sequenceSubscriptionKey]),
			compositionDurationInFrames: 1000,
		}),
	).toEqual({
		canTrim: false,
		reason: 'not-linked-to-source',
		nodePathInfo: missing,
	});
});

test('ignores the selection if the dragged layer is not selected', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, overrideIdsToNodePaths} = twoSequences(schema);
	const third = makeNodePathInfo(['body', 2], []);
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

	expect(
		canTrim(
			trimEnd({
				dragged: first,
				selectedItems: [
					{type: 'sequence', nodePathInfo: second},
					{type: 'sequence', nodePathInfo: third},
				],
				sequences,
				overrideIdsToNodePaths: {
					...overrideIdsToNodePaths,
					third: third.sequenceSubscriptionKey,
				},
				propStatuses: makeDurationPropStatuses([
					first.sequenceSubscriptionKey,
					second.sequenceSubscriptionKey,
					third.sequenceSubscriptionKey,
				]),
				compositionDurationInFrames: 1000,
			}),
		).nodePathInfos,
	).toEqual([first]);
});

test('changes a source node once if two layers come from it', () => {
	const schema = {} satisfies InteractivitySchema;
	const first = {
		...makeNodePathInfo(['body', 0], []),
		numberOfSequencesWithThisNodePath: 2,
	};
	const second = {...first, index: 1};
	const sequences = [
		makeTimelineSequence({schema, id: 'a', overrideId: 'a', duration: 10}),
		makeTimelineSequence({
			schema,
			id: 'b',
			overrideId: 'b',
			duration: 10,
			from: 30,
		}),
	];
	const trim = canTrim(
		trimEnd({
			dragged: second,
			selectedItems: [
				{type: 'sequence', nodePathInfo: first},
				{type: 'sequence', nodePathInfo: second},
			],
			sequences,
			overrideIdsToNodePaths: {
				a: first.sequenceSubscriptionKey,
				b: first.sequenceSubscriptionKey,
			},
			propStatuses: makeDurationPropStatuses([first.sequenceSubscriptionKey]),
			compositionDurationInFrames: 1000,
		}),
	);

	expect(trim.nodePathInfos).toHaveLength(1);
	expect(trim.getResult({delta: 5}).propChanges).toHaveLength(1);
});

test('lists the reasons of all layers at a limit, minimum first', () => {
	const schema = {} satisfies InteractivitySchema;
	const {first, second, sequences, overrideIdsToNodePaths, selectedItems} =
		twoSequences(schema);
	const trim = canTrim(
		trimEnd({
			dragged: first,
			selectedItems,
			sequences,
			overrideIdsToNodePaths,
			propStatuses: makeDurationPropStatuses([
				first.sequenceSubscriptionKey,
				second.sequenceSubscriptionKey,
			]),
			compositionDurationInFrames: 45,
		}),
	);

	expect(trim.getResult({delta: 0}).limitReasons).toEqual([]);
	expect(trim.getResult({delta: 5}).limitReasons).toEqual(['composition-edge']);
	expect(trim.getResult({delta: 20}).limitReasons).toEqual([
		'composition-edge',
		'composition-edge',
	]);
	expect(trim.getResult({delta: -14}).limitReasons).toEqual([
		'minimum-duration',
	]);
	expect(trim.getResult({delta: -100}).limitReasons).toEqual([
		'minimum-duration',
		'minimum-duration',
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
	getTimelineLayerTrim({
		edge: 'end',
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
});

test.each([
	[
		'looped',
		{
			loopDisplay: {
				durationInFrames: 5,
				sourceDurationInFrames: 5,
				numberOfTimes: 2,
				startOffset: 0,
			},
		},
	],
	['track-container', {timelineTrack: {id: 'track', role: 'track'}}],
	['inside-series', {isInsideSeries: true}],
	['unsupported-layer-type', {type: 'inline-audio'}],
	['not-linked-to-source', {controls: null}],
] as const)('the reason %s matches canTrimEnd', (reason, overrides) => {
	const nodePathInfo = makeNodePathInfo(['body', 0], []);
	const props = {
		durationInFrames: {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 10,
		},
	} as const;
	const sequence = {
		...makeTimelineSequence({schema: {}}),
		...overrides,
	} as TSequence;
	expect(
		getTimelineLayerTrimEndReason({
			track: {sequence, nodePathInfo},
			propStatuses: props,
		}),
	).toBe(reason);
	expect(
		getEditorSequenceActions({
			track: {sequence, nodePathInfo},
			propStatuses: props,
		}).canTrimEnd,
	).toBe(false);
});
