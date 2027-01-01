import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropSource,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	getCanvasLayerMove,
	getCanvasLayerMoveChanges,
	getCanvasNudgeDelta,
	type EditorLayer,
	type CanvasLayerMoveReason,
	type EditorOptimisticValue,
} from '../index';

const key = 'style.translate';
const translateSchema = {
	[key]: {type: 'translate', default: '0px 0px'},
} satisfies InteractivitySchema;
const enumSchema = {
	layout: {
		type: 'enum',
		default: 'absolute-fill',
		variants: {'absolute-fill': translateSchema, none: {}},
	},
} as InteractivitySchema;

const getLayer = ({
	id = 'layer',
	nodeName = id,
	clockStart = 0,
	schema = translateSchema,
	runtimeValues = {},
	videoConfigValues = null,
	registered = true,
	parentPlaybackRate = null,
}: {
	id?: string;
	nodeName?: string;
	/** The frame of the composition at which the keyframes of the layer start. */
	clockStart?: number;
	schema?: InteractivitySchema;
	runtimeValues?: Record<string, unknown>;
	videoConfigValues?: SequencePropsSubscriptionKey['videoConfigValues'];
	registered?: boolean;
	parentPlaybackRate?: ((frame: number) => number) | null;
} = {}): EditorLayer => {
	const sequence = {
		controls: {
			schema,
			runtimeValues: {
				getSnapshot: () => runtimeValues,
				subscribe: () => () => undefined,
			},
			videoConfigValues,
			overrideId: id,
			supportsEffects: true,
			componentIdentity: null,
			componentName: '<Sequence>',
		},
		displayName: id,
		documentationLink: null,
		duration: 100,
		effects: [],
		effectRuntimeValues: null,
		from: 0,
		sequencePlaybackRate: 1,
		playbackRateCurve: null,
		frozenFrame: null,
		getStack: () => null,
		id,
		isInsideSeries: false,
		loopDisplay: undefined,
		parent: null,
		postmountDisplay: null,
		premountDisplay: null,
		marker: null,
		// As in an editor whose preview is in another document.
		refForOutline: null,
		showInTimeline: true,
		timelineOrder: null,
		trimBefore: null,
		type: 'sequence',
	} as unknown as TSequence;
	const nodePath: SequencePropsSubscriptionKey = {
		absolutePath: '/src/Comp.tsx',
		nodePath: ['body', nodeName],
		sequenceKeys: [key],
		effectKeys: [],
		videoConfigValues: null,
	};
	const parent =
		parentPlaybackRate === null
			? null
			: ({
					...sequence,
					id: 'parent',
					controls: null,
					playbackRateCurve: {rate: parentPlaybackRate, behavior: 'repeat'},
				} as TSequence);
	const layer = createTimelineCalculator()({
		sequences: parent
			? [parent, {...sequence, parent: parent.id} as TSequence]
			: [sequence],
		overrideIdsToNodePaths: registered ? {[id]: nodePath} : {},
	}).tracks.find((track) => track.sequence.id === id)!;
	return {...layer, keyframeDisplayOffset: clockStart};
};

const staticValue = (codeValue: unknown): CanUpdateSequencePropSource => ({
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue,
});

const keyframed = (
	keyframes: CanUpdateSequencePropStatusKeyframed['keyframes'],
	overrides: Partial<CanUpdateSequencePropStatusKeyframed> = {},
): CanUpdateSequencePropStatusKeyframed => ({
	status: 'keyframed',
	keyframeSyntax: 'expression',
	keyframeDisplayOffsetAdjustment: null,
	interpolationFunction: 'interpolate',
	keyframes,
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
	...overrides,
});

const animated = keyframed([
	{frame: 0, value: '0px 0px 15px'},
	{frame: 40, value: '100px 50px 15px'},
]);

const percentageKeyframes = keyframed([
	{frame: 0, value: '0% 0px'},
	{frame: 40, value: '50% 10px'},
]);

const getMove = ({
	layers = [getLayer()],
	frame = 0,
	status,
	optimistic = {},
}: {
	layers?: EditorLayer[];
	frame?: number;
	status: CanUpdateSequencePropSource | null;
	optimistic?: Record<string, EditorOptimisticValue>;
}) =>
	getCanvasLayerMove({
		layers,
		frame,
		getSequencePropStatuses: () => (status === null ? null : {[key]: status}),
		getOptimisticValues: () => optimistic,
	});

const refusals: {
	name: string;
	move: ReturnType<typeof getCanvasLayerMove>;
	reason: CanvasLayerMoveReason;
}[] = [
	{
		name: 'no registered source',
		move: getMove({
			layers: [getLayer({registered: false})],
			status: staticValue('1px 1px'),
		}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'no controls',
		move: getMove({
			layers: [
				{...getLayer(), sequence: {...getLayer().sequence, controls: null}},
			],
			status: staticValue('1px 1px'),
		}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'no translate field',
		move: getMove({
			layers: [getLayer({schema: {}})],
			status: staticValue('1px 1px'),
		}),
		reason: 'no-translate-prop',
	},
	{
		name: 'another field with the same key',
		move: getMove({
			layers: [getLayer({schema: {[key]: {type: 'string', default: ''}}})],
			status: staticValue('1px 1px'),
		}),
		reason: 'no-translate-prop',
	},
	{
		name: 'variant without a translate field',
		move: getMove({
			layers: [getLayer({schema: enumSchema, runtimeValues: {layout: 'none'}})],
			status: percentageKeyframes,
		}),
		reason: 'no-translate-prop',
	},
	{
		name: 'variant without a translate field that is only previewed',
		move: getMove({
			layers: [
				getLayer({
					schema: enumSchema,
					runtimeValues: {layout: 'absolute-fill'},
				}),
			],
			status: staticValue('1px 1px'),
			optimistic: {layout: {type: 'static', value: 'none'}},
		}),
		reason: 'no-translate-prop',
	},
	{
		name: 'the source of the layer is unknown',
		move: getMove({status: null}),
		reason: 'status-unknown',
	},
	{
		name: 'the status of the prop is missing',
		move: getCanvasLayerMove({
			layers: [getLayer({runtimeValues: {[key]: '1px 1px'}})],
			frame: 0,
			getSequencePropStatuses: () => ({opacity: staticValue(1)}),
			getOptimisticValues: null,
		}),
		reason: 'status-unknown',
	},
	{
		name: 'computed',
		move: getMove({status: {status: 'computed'}}),
		reason: 'computed',
	},
	{
		name: 'keyframes that depend on an unknown video config',
		move: getMove({
			status: {
				...animated,
				keyframes: [
					{
						frame: {
							type: 'video-config-value',
							identifier: 'fps',
							binding: {type: 'video-config', field: 'fps'},
						},
						value: '0px 0px',
					},
				],
			},
		}),
		reason: 'computed',
	},
	...(['interpolateColors', 'interpolatePaths'] as const).map(
		(interpolationFunction) => ({
			name: interpolationFunction,
			move: getMove({status: {...percentageKeyframes, interpolationFunction}}),
			reason: 'unsupported-keyframes' as const,
		}),
	),
	...['10% 0px', '0px 10%', '10em 0px', 'calc(1px + 1px) 0px', 5].map(
		(value) => ({
			name: String(value),
			move: getMove({status: staticValue(value)}),
			reason: 'not-in-pixels' as const,
		}),
	),
];

test.each(refusals)('getCanvasLayerMove() refuses: $name', ({move, reason}) => {
	expect(move).toEqual({layers: [], reasons: [reason]});
	expect(getCanvasLayerMoveChanges({move, deltaX: 5, deltaY: 5})).toEqual({
		changes: [],
		optimisticValues: [],
	});
});

const previewedKeyframes = keyframed([
	{frame: 0, value: '0px 0px'},
	{frame: 10, value: '100px 0px'},
]);

test.each([
	{
		name: 'static',
		move: getMove({status: staticValue('10px 20px 30px')}),
		start: [10, 20, 30],
	},
	{
		name: 'one value',
		move: getMove({status: staticValue('10px')}),
		start: [10, 0, null],
	},
	{
		name: 'not set, so the default of the schema applies',
		move: getMove({
			layers: [
				getLayer({schema: {[key]: {type: 'translate', default: '3px 4px'}}}),
			],
			status: staticValue(undefined),
		}),
		start: [3, 4, null],
	},
	{
		name: 'not set and no default',
		move: getMove({
			layers: [
				getLayer({schema: {[key]: {type: 'translate', default: undefined}}}),
			],
			status: staticValue(undefined),
		}),
		start: [0, 0, null],
	},
	{
		name: 'previewed value instead of the source',
		move: getMove({
			status: staticValue('10px 20px'),
			optimistic: {[key]: {type: 'static', value: '50px 60px'}},
		}),
		start: [50, 60, null],
	},
	{
		name: 'previewed keyframes instead of the source',
		move: getMove({
			frame: 5,
			status: staticValue('10px 20px'),
			optimistic: {[key]: {type: 'keyframed', status: previewedKeyframes}},
		}),
		start: [50, 0, null],
	},
	{
		name: 'the variant with the translate field',
		move: getMove({
			layers: [
				getLayer({
					schema: enumSchema,
					runtimeValues: {layout: 'absolute-fill'},
				}),
			],
			status: staticValue('1px 2px'),
		}),
		start: [1, 2, null],
	},
	{
		name: 'keyframes, on the clock of the layer',
		move: getMove({
			layers: [getLayer({clockStart: 30})],
			frame: 50,
			status: animated,
		}),
		start: [50, 25, 15],
	},
	{
		name: 'keyframes, on a clock outside of the layer',
		move: getMove({
			layers: [getLayer({clockStart: 30})],
			frame: 50,
			status: {...animated, keyframeDisplayOffsetAdjustment: -30},
		}),
		start: [125, 62.5, 15],
	},
	{
		name: 'keyframes that use the video config of the layer',
		move: getMove({
			layers: [
				getLayer({
					videoConfigValues: {
						width: 100,
						height: 100,
						fps: 40,
						durationInFrames: 100,
					},
				}),
			],
			frame: 20,
			status: {
				...animated,
				keyframes: [
					animated.keyframes[0],
					{
						frame: {
							type: 'video-config-value',
							identifier: 'fps',
							binding: {type: 'video-config', field: 'fps'},
						},
						value: '100px 50px 15px',
					},
				],
			},
		}),
		start: [50, 25, 15],
	},
	{
		name: 'runtime value without a resolver',
		move: getCanvasLayerMove({
			layers: [getLayer({runtimeValues: {[key]: '7px 8px'}})],
			frame: 0,
			getSequencePropStatuses: null,
			getOptimisticValues: null,
		}),
		start: [7, 8, null],
	},
	{
		name: 'previewed value without a resolver',
		move: getCanvasLayerMove({
			layers: [getLayer({runtimeValues: {[key]: '7px 8px'}})],
			frame: 0,
			getSequencePropStatuses: null,
			getOptimisticValues: () => ({[key]: {type: 'static', value: '9px 9px'}}),
		}),
		start: [9, 9, null],
	},
])('getCanvasLayerMove() starts from: $name', ({move, start}) => {
	expect(move.reasons).toEqual([null]);
	const [x, y, z] = start;
	expect(move.layers).toMatchObject([{x, y, z}]);
});

const getStaticChange = ({
	source,
	deltaX,
	deltaY,
	fieldDefault = '0px 0px',
}: {
	source: string | undefined;
	deltaX: number;
	deltaY: number;
	fieldDefault?: string | undefined;
}) =>
	getCanvasLayerMoveChanges({
		move: getMove({
			layers: [
				getLayer({
					schema: {[key]: {type: 'translate', default: fieldDefault}},
				}),
			],
			status: staticValue(source),
		}),
		deltaX,
		deltaY,
	});

test.each([
	{
		name: 'rounds to one decimal and keeps z',
		source: '10px 20px 30px',
		delta: [7.333333, -4.666667],
		value: '17.3px 15.3px 30px',
		changed: true,
	},
	{
		name: 'back to the start',
		source: '10px 20px',
		delta: [0, 0],
		value: '10px 20px',
		changed: false,
	},
	{
		name: 'the same position, written differently',
		source: '10px',
		delta: [0, 0],
		value: '10px 0px',
		changed: true,
	},
	{
		name: 'to the default that the source sets',
		source: '1px 0px',
		delta: [-1, 0],
		value: '0px 0px',
		changed: true,
	},
	{
		name: 'to the default that the source does not set',
		source: undefined,
		delta: [0, 0],
		value: '0px 0px',
		changed: false,
	},
	{
		name: 'away from a value that is not set',
		source: undefined,
		delta: [-0.04, 1],
		value: '0px 1px',
		changed: true,
	},
])(
	'getCanvasLayerMoveChanges() for a static value: $name',
	({source, delta: [deltaX, deltaY], value, changed}) => {
		const {nodePathInfo} = getLayer();
		expect(getStaticChange({source, deltaX, deltaY})).toEqual({
			changes: changed
				? [
						{
							type: 'static',
							nodePathInfo: nodePathInfo!,
							key,
							value,
							schema: translateSchema,
							defaultValue: '0px 0px',
						},
					]
				: [],
			optimisticValues: [
				{
					nodePathInfo: nodePathInfo!,
					effectIndex: null,
					key,
					value: {type: 'static', value},
				},
			],
		});
	},
);

test('a schema without a default reports null as the default value', () => {
	const move = getMove({
		layers: [
			getLayer({schema: {[key]: {type: 'translate', default: undefined}}}),
		],
		status: staticValue(undefined),
	});
	expect(
		getCanvasLayerMoveChanges({move, deltaX: 0, deltaY: 0}).changes,
	).toMatchObject([{type: 'static', value: '0px 0px', defaultValue: null}]);
});

test('an animated position gets a keyframe on the clock of its interpolation', () => {
	const move = getMove({
		layers: [getLayer({clockStart: 30})],
		frame: 50,
		status: animated,
	});
	const {nodePathInfo} = getLayer({clockStart: 30});
	const {changes, optimisticValues} = getCanvasLayerMoveChanges({
		move,
		deltaX: 7,
		deltaY: -4,
	});
	expect(changes).toEqual([
		{
			type: 'keyframe',
			nodePathInfo: nodePathInfo!,
			key,
			value: '57px 21px 15px',
			schema: translateSchema,
			frame: 20,
		},
	]);
	expect(optimisticValues).toMatchObject([
		{
			nodePathInfo: nodePathInfo!,
			effectIndex: null,
			key,
			value: {
				type: 'keyframed',
				status: {
					keyframes: [
						{frame: 0, value: '0px 0px 15px'},
						{frame: 20, value: '57px 21px 15px'},
						{frame: 40, value: '100px 50px 15px'},
					],
				},
			},
		},
	]);
	expect(
		getCanvasLayerMoveChanges({move, deltaX: 0, deltaY: 0}).changes,
	).toEqual([]);
});

test('an animated position inside a parent with a playbackRate callback gets a keyframe on the parent clock', () => {
	const layer = getLayer({parentPlaybackRate: (f) => (f < 20 ? 1 : 2)});
	// Composition frame 30 is frame 40 of the child.
	const move = getMove({
		layers: [layer],
		frame: 30,
		status: keyframed(
			[
				{frame: 0, value: '0px 0px'},
				{frame: 10, value: '100px 0px'},
				{frame: 30, value: '300px 0px'},
			],
			{easing: [{type: 'linear'}, {type: 'linear'}]},
		),
	});
	expect(
		getCanvasLayerMoveChanges({move, deltaX: 100, deltaY: 0}).changes,
	).toEqual([
		{
			type: 'keyframe',
			nodePathInfo: layer.nodePathInfo!,
			key,
			value: '500px 0px',
			schema: translateSchema,
			frame: 40,
		},
	]);
	expect(structuredClone(move)).toEqual(move);
});

test('several layers move by the same distance, and each source node once', () => {
	const statuses: Record<string, CanUpdateSequencePropSource> = {
		first: staticValue('10px 20px 30px'),
		repeated: animated,
		percentage: staticValue('10% 0px'),
		last: staticValue('-5px 3px'),
	};
	const layers = [
		getLayer({id: 'first'}),
		getLayer({id: 'unlinked', registered: false}),
		getLayer({id: 'repeated-1', nodeName: 'repeated', clockStart: 10}),
		getLayer({id: 'percentage-1', nodeName: 'percentage'}),
		getLayer({id: 'repeated-2', nodeName: 'repeated', clockStart: 20}),
		getLayer({id: 'percentage-2', nodeName: 'percentage'}),
		getLayer({id: 'last'}),
	];
	const move = getCanvasLayerMove({
		layers,
		frame: 30,
		getSequencePropStatuses: ({sequenceSubscriptionKey}) => ({
			[key]: statuses[String(sequenceSubscriptionKey.nodePath.at(-1))],
		}),
		getOptimisticValues: null,
	});

	expect(move.reasons).toEqual([
		null,
		'not-linked-to-source',
		null,
		'not-in-pixels',
		null,
		'not-in-pixels',
		null,
	]);
	const {changes, optimisticValues} = getCanvasLayerMoveChanges({
		move,
		deltaX: 7.333333,
		deltaY: -4.666667,
	});
	expect(
		changes.map((change) => [
			change.nodePathInfo.sequenceSubscriptionKey.nodePath.at(-1),
			change.value,
			change.type === 'keyframe' ? change.frame : null,
		]),
	).toEqual([
		['first', '17.3px 15.3px 30px', null],
		// The first instance in the list decides about the frame.
		['repeated', '57.3px 20.3px 15px', 20],
		['last', '2.3px -1.7px', null],
	]);
	expect(optimisticValues).toHaveLength(3);
});

test('a move and its result can be sent to another document', () => {
	for (const status of [staticValue('10px 20px'), animated]) {
		const layer = getLayer({clockStart: 30});
		const move = getMove({layers: [layer], frame: 50, status});
		const result = getCanvasLayerMoveChanges({
			move,
			deltaX: 3,
			deltaY: 4,
		});
		expect(result.changes).toHaveLength(1);
		const sentMove = structuredClone(move);
		expect(sentMove).toEqual(move);
		expect(
			structuredClone(
				getCanvasLayerMoveChanges({move: sentMove, deltaX: 3, deltaY: 4}),
			),
		).toEqual(result);
	}
});

test.each([
	{name: 'ArrowLeft', small: [-1, 0], large: [-10, 0]},
	{name: 'ArrowRight', small: [1, 0], large: [10, 0]},
	{name: 'ArrowUp', small: [0, -1], large: [0, -10]},
	{name: 'ArrowDown', small: [0, 1], large: [0, 10]},
	{name: 'Enter', small: null, large: null},
])('getCanvasNudgeDelta(): $name', ({name, small, large}) => {
	for (const {shiftKey, delta} of [
		{shiftKey: false, delta: small},
		{shiftKey: true, delta: large},
	]) {
		expect(getCanvasNudgeDelta({key: name, shiftKey})).toEqual(
			delta === null ? null : {deltaX: delta[0], deltaY: delta[1]},
		);
	}
});

test('arrow keys add up to one change', () => {
	const move = getMove({status: staticValue('10px 20px')});
	let deltaX = 0;
	let deltaY = 0;
	for (const press of [
		{key: 'ArrowRight', shiftKey: false},
		{key: 'ArrowRight', shiftKey: false},
		{key: 'ArrowDown', shiftKey: true},
	]) {
		const delta = getCanvasNudgeDelta(press)!;
		deltaX += delta.deltaX;
		deltaY += delta.deltaY;
	}

	expect(
		getCanvasLayerMoveChanges({move, deltaX, deltaY}).changes,
	).toMatchObject([{value: '12px 30px'}]);
});
