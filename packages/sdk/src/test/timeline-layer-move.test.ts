import {expect, test} from 'bun:test';
import {lazy} from 'react';
import {
	Internals,
	type CanUpdateSequencePropSource,
	type CanUpdateSequencePropStatusKeyframed,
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
	getEditorSequenceActions,
	getTimelineLayerMove,
	type TimelineLayerMoveReason,
} from '../index';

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
			effectsSource: 'editable',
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

const makeKeyframes = (
	keyframes: CanUpdateSequencePropStatusKeyframed['keyframes'],
	keyframeDisplayOffsetAdjustment: number | null = null,
): CanUpdateSequencePropStatusKeyframed => ({
	status: 'keyframed',
	keyframeSyntax: 'expression',
	keyframeDisplayOffsetAdjustment,
	interpolationFunction: 'interpolate',
	keyframes,
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
});

const getMediaDurationInSeconds = () => null;

const Scene = () => null;
const scene = {
	id: 'scene',
	component: lazy(() => Promise.resolve({default: Scene})),
	componentFromProps: Scene,
	order: 0,
	durationInFrames: 100,
	fps: 30,
	width: 100,
	height: 100,
	folderName: null,
	parentFolderName: null,
	defaultProps: undefined,
	nonce: [[0, 0]] as [[number, number]],
	calculateMetadata: null,
	schema: null,
	stack: null,
};

type MoveInput = Parameters<typeof getTimelineLayerMove>[0];

const getMove = ({
	sequences,
	nodePaths,
	propStatuses,
	dragged,
	selected = [],
	compositionDurationInFrames = 600,
	sequenceNodePaths = nodePaths,
	compositions = [],
}: {
	readonly sequences: TSequence[];
	readonly nodePaths: Record<string, SequencePropsSubscriptionKey>;
	readonly propStatuses: PropStatuses;
	readonly dragged: SequenceNodePathInfo;
	readonly selected?: readonly SequenceNodePathInfo[];
	readonly compositionDurationInFrames?: number;
	readonly sequenceNodePaths?: MoveInput['sequenceNodePaths'];
	readonly compositions?: Parameters<
		ReturnType<typeof createTimelineCalculator>
	>[0]['compositions'];
}) =>
	getTimelineLayerMove({
		layers: createTimelineCalculator()({
			sequences,
			overrideIdsToNodePaths: nodePaths,
			compositions,
		}).tracks,
		sequences,
		sequenceNodePaths,
		draggedNodePathInfo: dragged,
		selectedItems: selected.map((nodePathInfo) => ({
			type: 'sequence',
			nodePathInfo,
		})),
		compositionDurationInFrames,
		getSourceStatus: ({nodePathInfo}) => {
			const status =
				propStatuses[
					Internals.makeSequencePropsSubscriptionKey(
						nodePathInfo.sequenceSubscriptionKey,
					)
				];
			return status?.canUpdate
				? {props: status.props, effects: status.effects, effectSchemas: null}
				: null;
		},
		getMediaDurationInSeconds,
	});

const getAllowedMove = (options: Parameters<typeof getMove>[0]) => {
	const move = getMove(options);
	if (!move.canMove) {
		throw new Error(`Expected a move, got ${move.reason}`);
	}

	return move;
};

const getSingleLayerMove = (
	from: number,
	compositionDurationInFrames = 600,
) => {
	const dragged = makeNodePathInfo(['body', 0], []);
	const nodePath = dragged.sequenceSubscriptionKey;
	return getAllowedMove({
		sequences: [makeTimelineSequence({schema: {}, from})],
		nodePaths: {override: nodePath},
		propStatuses: makeFromPropStatuses([nodePath]),
		dragged,
		compositionDurationInFrames,
	});
};

test('applies the same delta to selected layers, inside the limits of all of them', () => {
	const first = makeNodePathInfo(['body', 0], []);
	const second = makeNodePathInfo(['body', 1], []);
	const move = getAllowedMove({
		dragged: first,
		selected: [first, second],
		sequences: [
			makeTimelineSequence({
				schema: {},
				id: 'first',
				overrideId: 'first',
				duration: 40,
			}),
			makeTimelineSequence({
				schema: {},
				id: 'second',
				overrideId: 'second',
				duration: 15,
				from: 10,
				type: 'audio',
			}),
		],
		nodePaths: {
			first: first.sequenceSubscriptionKey,
			second: second.sequenceSubscriptionKey,
		},
		propStatuses: makeFromPropStatuses([
			first.sequenceSubscriptionKey,
			second.sequenceSubscriptionKey,
		]),
		compositionDurationInFrames: 90,
	});

	expect(
		move
			.getResult({delta: 0, snapping: null})
			.optimisticValues.map(({value}) => value),
	).toEqual([
		{type: 'static', value: 0},
		{type: 'static', value: 10},
	]);

	for (const [delta, expected] of [
		[-100, 0],
		[100, 79],
	]) {
		expect(move.getResult({delta, snapping: {pixelsPerFrame: 10}}).delta).toBe(
			expected,
		);
	}

	const result = move.getResult({delta: 12, snapping: null});
	expect(result.propChanges.map(({value}) => value)).toEqual([12, 22]);
	expect(result.optimisticValues.map(({value}) => value)).toEqual([
		{type: 'static', value: 12},
		{type: 'static', value: 22},
	]);
});

test('a layer that is not selected moves alone', () => {
	const dragged = makeNodePathInfo(['body', 0], []);
	const selected = makeNodePathInfo(['body', 1], []);
	const nodePaths = {
		dragged: dragged.sequenceSubscriptionKey,
		selected: selected.sequenceSubscriptionKey,
	};
	const {nodePathInfos} = getAllowedMove({
		dragged,
		selected: [selected],
		sequences: ['dragged', 'selected'].map((id) =>
			makeTimelineSequence({schema: {}, id, overrideId: id}),
		),
		nodePaths,
		propStatuses: makeFromPropStatuses(Object.values(nodePaths)),
	});
	expect(nodePathInfos).toEqual([dragged]);
});

test('only moves selected layers without selected ancestors', () => {
	const parent = makeNodePathInfo(['body', 0], []);
	const child = makeNodePathInfo(['body', 0, 'children', 0], []);
	const video = makeNodePathInfo(['body', 1], []);
	const nodePaths = {
		parent: parent.sequenceSubscriptionKey,
		child: child.sequenceSubscriptionKey,
		video: video.sequenceSubscriptionKey,
	};
	const move = getAllowedMove({
		dragged: parent,
		selected: [parent, child, video],
		sequences: [
			makeTimelineSequence({
				schema: {},
				id: 'parent',
				overrideId: 'parent',
				from: 10,
			}),
			makeTimelineSequence({
				schema: {},
				id: 'child',
				overrideId: 'child',
				parentId: 'parent',
				from: 5,
			}),
			makeTimelineSequence({
				schema: {},
				id: 'video',
				overrideId: 'video',
				from: 20,
				type: 'video',
			}),
		],
		nodePaths,
		propStatuses: makeFromPropStatuses(Object.values(nodePaths)),
	});

	expect(move.nodePathInfos).toEqual([parent, video]);
	expect(
		move
			.getResult({delta: -4, snapping: null})
			.propChanges.map(({value}) => value),
	).toEqual([6, 16]);
});

test('writes a source node once if it is mounted twice', () => {
	const nodePath = makeNodePathInfo(['body', 0], []).sequenceSubscriptionKey;
	const propStatuses = makeFromPropStatuses([nodePath]);
	const status =
		propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
	if (!status.canUpdate) throw new Error('Expected an editable layer');
	status.props.opacity = makeKeyframes([{frame: 10, value: 0}]);
	const [first, second] = [0, 1].map((index) => ({
		...makeNodePathInfo(['body', 0], []),
		index,
		numberOfSequencesWithThisNodePath: 2,
	}));
	const move = getAllowedMove({
		dragged: second,
		selected: [first, second],
		sequences: ['first', 'second'].map((id) =>
			makeTimelineSequence({schema: {}, id, overrideId: id, from: 10}),
		),
		nodePaths: {first: nodePath, second: nodePath},
		propStatuses,
	});
	expect(move.nodePathInfos).toEqual([first]);
	const result = move.getResult({delta: 5, snapping: null});
	expect(result.propChanges).toHaveLength(1);
	expect(result.keyframeChanges.map(({operation}) => operation.moves)).toEqual([
		[{fromFrame: 10, toFrame: 15}],
	]);
});

test('moves all keyframes of a layer by the same delta', () => {
	const dragged = makeNodePathInfo(['body', 0], []);
	const nodePath = dragged.sequenceSubscriptionKey;
	const propStatuses = makeFromPropStatuses([nodePath]);
	const status =
		propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
	if (!status.canUpdate) throw new Error('Expected an editable layer');
	status.props['style.translate'] = makeKeyframes([
		{frame: 0, value: '0px 0px'},
		{frame: 40, value: '100px 50px'},
	]);
	status.props.opacity = makeKeyframes([
		{frame: 10, value: 0},
		{frame: 20, value: 1},
	]);
	const schema = {
		'style.translate': {type: 'translate', default: '0px 0px'},
		opacity: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const result = getAllowedMove({
		dragged,
		selected: [dragged],
		sequences: [makeTimelineSequence({schema, duration: 40})],
		nodePaths: {override: nodePath},
		propStatuses,
	}).getResult({delta: 12, snapping: null});

	expect(result.keyframeChanges).toEqual([
		{
			nodePathInfo: dragged,
			effectIndex: null,
			key: 'style.translate',
			schema,
			operation: {
				type: 'move',
				moves: [
					{fromFrame: 0, toFrame: 12},
					{fromFrame: 40, toFrame: 52},
				],
			},
			keyframeDisplayOffsetAdjustmentDelta: null,
		},
		{
			nodePathInfo: dragged,
			effectIndex: null,
			key: 'opacity',
			schema,
			operation: {
				type: 'move',
				moves: [
					{fromFrame: 10, toFrame: 22},
					{fromFrame: 20, toFrame: 32},
				],
			},
			keyframeDisplayOffsetAdjustmentDelta: null,
		},
	]);
	expect(result.optimisticValues[2]).toEqual({
		nodePathInfo: dragged,
		effectIndex: null,
		key: 'opacity',
		value: {
			type: 'keyframed',
			status: makeKeyframes([
				{frame: 22, value: 0},
				{frame: 32, value: 1},
			]),
		},
	});
	expect(structuredClone(result)).toEqual(result);
});

test.each([
	{
		name: 'with a row in the timeline',
		hidden: false,
		passNodePaths: true,
		outerClockAdjustment: -20,
	},
	{
		name: 'in a parent that starts at frame 0',
		hidden: false,
		passNodePaths: true,
		outerClockAdjustment: 0,
	},
	{
		name: 'without the map of node paths',
		hidden: false,
		passNodePaths: false,
		outerClockAdjustment: -20,
	},
	{
		name: 'without a row in the timeline',
		hidden: true,
		passNodePaths: true,
		outerClockAdjustment: -20,
	},
])(
	'moves only keyframes of nested layers that use an outer clock: $name',
	({hidden, passNodePaths, outerClockAdjustment}) => {
		const parent = makeNodePathInfo(['body', 0], []);
		const outerClock = makeNodePathInfo(['body', 0, 'children', 0], []);
		const innerClock = makeNodePathInfo(['body', 1], []);
		const propStatuses = makeFromPropStatuses([parent.sequenceSubscriptionKey]);
		const keyframes = [
			{frame: 0, value: '#0b84f3'},
			{frame: 100, value: '#f43b00'},
		];
		for (const [{sequenceSubscriptionKey}, adjustment] of [
			[outerClock, outerClockAdjustment],
			[innerClock, null],
		] as const) {
			propStatuses[
				Internals.makeSequencePropsSubscriptionKey(sequenceSubscriptionKey)
			] = {
				durationDependentKeyframes: null,
				effectsSource: 'editable',
				canUpdate: true,
				props: {color: makeKeyframes(keyframes, adjustment)},
				effects: [],
			};
		}

		const nested = {
			schema: {color: {type: 'color', default: '#000000'}},
			parentId: 'parent',
		} as const;
		const nodePaths = {
			parent: parent.sequenceSubscriptionKey,
			'outer-clock': outerClock.sequenceSubscriptionKey,
			'inner-clock': innerClock.sequenceSubscriptionKey,
		};
		const result = getAllowedMove({
			dragged: parent,
			selected: [parent],
			sequences: [
				{
					...makeTimelineSequence({
						schema: {},
						id: 'parent',
						overrideId: 'parent',
					}),
					singleChildComponent: Scene,
				},
				makeTimelineSequence({
					...nested,
					id: 'outer-clock',
					overrideId: 'outer-clock',
				}),
				makeTimelineSequence({
					...nested,
					id: 'inner-clock',
					overrideId: 'inner-clock',
				}),
			],
			nodePaths,
			sequenceNodePaths: passNodePaths ? nodePaths : null,
			// The timeline has no rows for the layers inside a connected composition.
			compositions: hidden ? [scene] : [],
			propStatuses,
		}).getResult({delta: 10, snapping: null});

		expect(result.keyframeChanges).toEqual([
			{
				nodePathInfo: outerClock,
				effectIndex: null,
				key: 'color',
				schema: nested.schema,
				operation: {
					type: 'move',
					moves: [
						{fromFrame: 0, toFrame: 10},
						{fromFrame: 100, toFrame: 110},
					],
				},
				keyframeDisplayOffsetAdjustmentDelta: -10,
			},
		]);
		expect(result.optimisticValues[1]).toEqual({
			nodePathInfo: outerClock,
			effectIndex: null,
			key: 'color',
			value: {
				type: 'keyframed',
				status: makeKeyframes(
					keyframes.map(({frame, value}) => ({
						frame: frame + outerClockAdjustment,
						value,
					})),
				),
			},
		});
	},
);

test('asks for the source of the moved layer and of the layers nested in it', () => {
	const parent = makeNodePathInfo(['body', 0], []);
	const child = makeNodePathInfo(['body', 0, 'children', 0], []);
	const sequences = [
		makeTimelineSequence({
			schema: Internals.sequenceSchema,
			id: 'parent',
			overrideId: 'parent',
		}),
		makeTimelineSequence({
			schema: {
				mode: {
					type: 'enum',
					default: 'a',
					variants: {a: {}, b: {size: {type: 'hidden'}}},
				},
			},
			id: 'child',
			overrideId: 'child',
			parentId: 'parent',
		}),
	];
	const requests: Parameters<MoveInput['getSourceStatus']>[0][] = [];
	getTimelineLayerMove({
		layers: createTimelineCalculator()({
			sequences,
			overrideIdsToNodePaths: {
				parent: parent.sequenceSubscriptionKey,
				child: child.sequenceSubscriptionKey,
			},
		}).tracks,
		sequences,
		sequenceNodePaths: null,
		draggedNodePathInfo: parent,
		selectedItems: [],
		compositionDurationInFrames: 600,
		getSourceStatus: (request) => {
			requests.push(request);
			return {
				props: {
					from: {
						status: 'static',
						codeValue: 0,
						keyframeDisplayOffsetAdjustment: null,
					},
				},
				effects: [],
				effectSchemas: null,
			};
		},
		getMediaDurationInSeconds,
	});
	expect(requests).toEqual([
		{
			nodePathInfo: parent,
			sequence: sequences[0],
			keys: expect.arrayContaining(['from', 'style.opacity']),
			isNested: false,
		},
		{
			nodePathInfo: child,
			sequence: sequences[1],
			keys: ['mode', 'size'],
			isNested: true,
		},
	]);
});

test('moves the keyframes of effects by the same delta', () => {
	const dragged = makeNodePathInfo(['body', 0], [], true, [['0', 'intensity']]);
	const nodePath = dragged.sequenceSubscriptionKey;
	const propStatuses = makeFromPropStatuses([nodePath]);
	const status =
		propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
	if (!status.canUpdate) throw new Error('Expected an editable layer');
	status.effects.push({
		canUpdate: true,
		callee: 'halftone',
		importPath: '@remotion/effects/halftone',
		hasUnlistedParams: false,
		effectIndex: 0,
		props: {
			intensity: makeKeyframes([
				{frame: 5, value: 10},
				{frame: 25, value: 20},
			]),
		},
	});
	const schema = {
		intensity: {type: 'number', default: 0, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const result = getAllowedMove({
		dragged,
		sequences: [
			makeTimelineSequence({schema: {}, effects: [{schema}], from: 7}),
		],
		nodePaths: {override: nodePath},
		propStatuses,
	}).getResult({delta: -7, snapping: null});

	expect(result.keyframeChanges).toEqual([]);
	expect(result.effectKeyframeChanges).toEqual([
		{
			nodePathInfo: dragged,
			effectIndex: 0,
			key: 'intensity',
			schema,
			operation: {
				type: 'move',
				moves: [
					{fromFrame: 5, toFrame: -2},
					{fromFrame: 25, toFrame: 18},
				],
			},
			keyframeDisplayOffsetAdjustmentDelta: null,
		},
	]);
	expect(result.effectOptimisticValues).toEqual([
		{
			nodePathInfo: dragged,
			effectIndex: 0,
			key: 'intensity',
			value: {
				type: 'keyframed',
				status: makeKeyframes([
					{frame: -2, value: 10},
					{frame: 18, value: 20},
				]),
			},
		},
	]);
	expect(structuredClone(result)).toEqual(result);
});

test.each([
	{from: -10, delta: 4, expected: -6},
	{from: 4, delta: -10, expected: 0},
])('moves a layer from $from by $delta to $expected', (scenario) => {
	expect(
		getSingleLayerMove(scenario.from)
			.getResult({delta: scenario.delta, snapping: null})
			.propChanges.map(({value}) => value),
	).toEqual([scenario.expected]);
});

test.each([
	{delta: -6, snaps: true, expected: -8, snapFrame: 0},
	{delta: -6, snaps: false, expected: -6, snapFrame: null},
	{delta: -5, snaps: true, expected: -5, snapFrame: null},
	{delta: -8, snaps: false, expected: -8, snapFrame: null},
])('snaps to frame 0 within 10 pixels: %j', (scenario) => {
	expect(
		getSingleLayerMove(8, 90).getResult({
			delta: scenario.delta,
			snapping: scenario.snaps ? {pixelsPerFrame: 5} : null,
		}),
	).toMatchObject({delta: scenario.expected, snapFrame: scenario.snapFrame});
});

test.each([[[-3, -5]], [[-5, -3]]])(
	'snaps the layer that is closest to frame 0: %j',
	(starts) => {
		const infos = starts.map((_, index) =>
			makeNodePathInfo(['body', index], []),
		);
		const nodePaths = Object.fromEntries(
			infos.map((info, index) => [String(index), info.sequenceSubscriptionKey]),
		);
		expect(
			getAllowedMove({
				dragged: infos[0],
				selected: infos,
				sequences: starts.map((from, index) =>
					makeTimelineSequence({
						schema: {},
						id: String(index),
						overrideId: String(index),
						from,
					}),
				),
				nodePaths,
				propStatuses: makeFromPropStatuses(Object.values(nodePaths)),
			}).getResult({delta: 5, snapping: {pixelsPerFrame: 5}}),
		).toMatchObject({delta: 5, snapFrame: 0});
	},
);

test('moves a nested layer relative to its parent', () => {
	const child = makeNodePathInfo(['body', 1], []);
	const move = getAllowedMove({
		dragged: child,
		selected: [child],
		sequences: [
			makeTimelineSequence({
				schema: {},
				id: 'parent',
				overrideId: 'parent',
				from: 50,
			}),
			makeTimelineSequence({
				schema: {},
				id: 'child',
				overrideId: 'child',
				duration: 20,
				from: 10,
				parentId: 'parent',
			}),
		],
		nodePaths: {child: child.sequenceSubscriptionKey},
		propStatuses: makeFromPropStatuses([child.sequenceSubscriptionKey]),
	});
	expect(
		move
			.getResult({delta: 5, snapping: null})
			.propChanges.map(({value}) => value),
	).toEqual([15]);
});

test.each<{
	reason: TimelineLayerMoveReason;
	sequence?: Partial<TSequence>;
	status?: 'missing' | 'no-from' | 'keyframed' | 'computed';
	selectedType?: 'keyframe';
	nodePath?: SequenceNodePath;
}>([
	{reason: 'mixed-selection', selectedType: 'keyframe'},
	{reason: 'not-linked-to-source', nodePath: ['body', 7]},
	{reason: 'inside-series', sequence: {isInsideSeries: true}},
	{
		reason: 'track-container',
		sequence: {
			timelineTrack: {
				id: 'second',
				role: 'track',
				name: 'Track',
				seriesOffset: null,
			},
		},
	},
	{reason: 'source-unknown', status: 'missing'},
	{reason: 'no-from-prop', status: 'no-from'},
	{reason: 'from-not-static', status: 'keyframed'},
	{reason: 'from-not-static', status: 'computed'},
])(
	'moves no layer if one of them cannot move: %j',
	({reason, sequence, status, selectedType, nodePath}) => {
		const first = makeNodePathInfo(['body', 0], []);
		const second = makeNodePathInfo(nodePath ?? ['body', 1], []);
		const nodePaths = {
			first: first.sequenceSubscriptionKey,
			second: makeNodePathInfo(['body', 1], []).sequenceSubscriptionKey,
		};
		const sequences = [
			makeTimelineSequence({schema: {}, id: 'first', overrideId: 'first'}),
			{
				...makeTimelineSequence({
					schema: {},
					id: 'second',
					overrideId: 'second',
				}),
				...sequence,
			} as TSequence,
		];
		const {tracks} = createTimelineCalculator()({
			sequences,
			overrideIdsToNodePaths: nodePaths,
		});
		const from = {
			static: {
				status: 'static' as const,
				codeValue: 0,
				keyframeDisplayOffsetAdjustment: null,
			},
			keyframed: makeKeyframes([{frame: 0, value: 0}]),
			computed: {status: 'computed' as const, codeValue: undefined},
		};
		const getProps = (
			id: string,
		): Record<string, CanUpdateSequencePropSource> =>
			id === 'second' && status === 'no-from'
				? {}
				: {
						from: from[
							id === 'second' &&
							(status === 'keyframed' || status === 'computed')
								? status
								: 'static'
						],
					};
		expect(
			getTimelineLayerMove({
				layers: tracks,
				sequences,
				sequenceNodePaths: nodePaths,
				draggedNodePathInfo: first,
				selectedItems: [
					{type: 'sequence', nodePathInfo: first},
					selectedType
						? {type: selectedType, nodePathInfo: second, frame: 0}
						: {type: 'sequence', nodePathInfo: second},
				],
				compositionDurationInFrames: 600,
				getSourceStatus: ({sequence: {id}}) =>
					id === 'second' && status === 'missing'
						? null
						: {props: getProps(id), effects: [], effectSchemas: null},
				getMediaDurationInSeconds,
			}),
		).toEqual({
			canMove: false,
			reason,
			nodePathInfo: selectedType ? first : second,
		});

		if (!selectedType && !nodePath) {
			expect(
				getEditorSequenceActions({
					track: tracks.find((track) => track.sequence.id === 'second')!,
					propStatuses: status === 'missing' ? null : getProps('second'),
				}).canMove,
			).toBe(false);
		}
	},
);

test('removes the prop at its default value', () => {
	expect(
		getSingleLayerMove(5).getResult({delta: -5, snapping: null}).propChanges,
	).toEqual([
		{
			type: 'static',
			nodePathInfo: makeNodePathInfo(['body', 0], []),
			key: 'from',
			value: 0,
			defaultValue: 0,
			schema: NoReactInternals.sequenceSchema,
		},
	]);
});

test('a delta of 0 previews the current values and changes nothing', () => {
	expect(getSingleLayerMove(5).getResult({delta: 0, snapping: null})).toEqual({
		delta: 0,
		snapFrame: null,
		optimisticValues: [
			{
				nodePathInfo: makeNodePathInfo(['body', 0], []),
				effectIndex: null,
				key: 'from',
				value: {type: 'static', value: 5},
			},
		],
		effectOptimisticValues: [],
		propChanges: [],
		keyframeChanges: [],
		effectKeyframeChanges: [],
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
	const {propChanges} = getAllowedMove({
		dragged: nodePathInfo,
		sequences,
		nodePaths: overrideIdsToNodePaths,
		propStatuses,
	}).getResult({delta: scenario.deltaFrames, snapping: null});
	expect(propChanges.map(({value}) => value)).toEqual([scenario.expectedFrom]);
	const movedTracks = calculate({
		sequences: [parent, {...child, from: Number(propChanges[0].value)}],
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

		const move = getAllowedMove({
			dragged: nodePathInfo,
			sequences,
			nodePaths: overrideIdsToNodePaths,
			propStatuses,
		});
		for (const [requestedDelta, expectedFrom] of [
			[-1000, 80],
			[1000, media ? 126 : 120],
		]) {
			const {propChanges} = move.getResult({
				delta: requestedDelta,
				snapping: null,
			});
			expect(propChanges.map(({value}) => value)).toEqual([expectedFrom]);
			const movedTracks = calculate({
				sequences: [
					parent,
					previous,
					{...child, from: Number(propChanges[0].value)},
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
