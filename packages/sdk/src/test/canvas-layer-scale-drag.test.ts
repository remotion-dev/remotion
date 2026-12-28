import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropSource,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {getCanvasLayerScaleChanges} from '../canvas-layer-scale';
import {
	getCanvasLayerScale,
	getCanvasLayerScaleEdge,
	startCanvasLayerScaleDrag,
	type CanvasLayerScale,
	type CanvasLayerScaleReason,
	type EditorLayer,
	type EditorOptimisticValue,
	type EditorSequencePropChange,
} from '../index';

const key = 'style.scale';
const scaleSchema = {
	[key]: {type: 'scale', default: 1, max: 100},
} satisfies InteractivitySchema;

const getLayer = ({
	id = 'layer',
	name = 'Layer',
	clockStart = 0,
	schema = scaleSchema,
	registered = true,
}: {
	id?: string;
	/** The last part of the node path of the source node. */
	name?: string;
	/** The frame of the composition at which the keyframes of the layer start. */
	clockStart?: number;
	schema?: InteractivitySchema;
	registered?: boolean;
} = {}): EditorLayer => {
	const sequence = {
		controls: {
			schema,
			runtimeValues: {
				getSnapshot: () => ({}),
				subscribe: () => () => undefined,
			},
			videoConfigValues: null,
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
		refForOutline: null,
		showInTimeline: true,
		timelineOrder: null,
		trimBefore: null,
		type: 'sequence',
	} as unknown as TSequence;
	const nodePath: SequencePropsSubscriptionKey = {
		absolutePath: '/src/Comp.tsx',
		nodePath: ['body', name],
		sequenceKeys: [key],
		effectKeys: [],
		videoConfigValues: null,
	};
	const layer = createTimelineCalculator()({
		sequences: [sequence],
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
	outputType: 'scale',
	...overrides,
});

const getScale = ({
	layers = [getLayer()],
	frame = 0,
	status,
	optimistic = {},
	getLinked = null,
}: {
	layers?: EditorLayer[];
	frame?: number;
	status: CanUpdateSequencePropSource | null;
	optimistic?: Record<string, EditorOptimisticValue>;
	getLinked?: Parameters<typeof getCanvasLayerScale>[0]['getLinked'];
}) =>
	getCanvasLayerScale({
		layers,
		frame,
		getSequencePropStatuses: () => (status === null ? null : {[key]: status}),
		getOptimisticValues: () => optimistic,
		getLinked,
	});

const rightEdge = getCanvasLayerScaleEdge({
	points: [
		{x: 0, y: 0},
		{x: 100, y: 0},
		{x: 100, y: 50},
		{x: 0, y: 50},
	],
	edge: 'right',
})!;
const bottomEdge = getCanvasLayerScaleEdge({
	points: [
		{x: 0, y: 0},
		{x: 100, y: 0},
		{x: 100, y: 50},
		{x: 0, y: 50},
	],
	edge: 'bottom',
})!;

const getChanges = (
	scale: CanvasLayerScale,
	deltaX: number,
	edge = rightEdge,
) => getCanvasLayerScaleChanges({scale, edge, deltaX, deltaY: 0});

const getValues = ({changes}: ReturnType<typeof getChanges>) =>
	changes.map((change) => change.value);

test.each<{
	name: string;
	scale: CanvasLayerScale;
	reason: CanvasLayerScaleReason;
}>([
	{
		name: 'no registered source',
		scale: getScale({
			layers: [getLayer({registered: false})],
			status: staticValue('2 2'),
		}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'no controls',
		scale: getScale({
			layers: [
				{
					...getLayer(),
					sequence: {...getLayer().sequence, controls: null},
				},
			],
			status: staticValue('2 2'),
		}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'no scale in the schema',
		scale: getScale({
			layers: [
				getLayer({
					schema: {'style.translate': {type: 'translate', default: '0px 0px'}},
				}),
			],
			status: staticValue('2 2'),
		}),
		reason: 'no-scale-prop',
	},
	{
		name: 'the status is not known yet',
		scale: getScale({status: null}),
		reason: 'status-unknown',
	},
	{
		name: 'computed',
		scale: getScale({status: {status: 'computed'}}),
		reason: 'computed',
	},
	{
		name: 'keyframes of another function',
		scale: getScale({
			status: keyframed(
				[
					{frame: 0, value: 1},
					{frame: 30, value: 2},
				],
				{interpolationFunction: 'interpolateColors'},
			),
		}),
		reason: 'unsupported-keyframes',
	},
])('a layer cannot be scaled: $name', ({scale, reason}) => {
	expect(scale).toEqual({layers: [], reasons: [reason]});
});

test('a static scale starts from the source, or from the optimistic value that is shown', () => {
	const [fromSource] = getScale({status: staticValue('2 3')}).layers;
	expect([fromSource.startX, fromSource.startY, fromSource.startZ]).toEqual([
		2, 3, 1,
	]);
	expect(fromSource.target.linked).toBe(false);

	const [fromOptimistic] = getScale({
		status: staticValue('2 3'),
		optimistic: {
			[key]: {type: 'static', value: '4 4'},
		},
	}).layers;
	expect([fromOptimistic.startX, fromOptimistic.startY]).toEqual([4, 4]);
	expect(fromOptimistic.target.linked).toBe(true);
});

test('the axes are linked when x and y are equal, unless the application says otherwise', () => {
	const calls: boolean[] = [];
	expect(getScale({status: staticValue('2 2')}).layers[0].target.linked).toBe(
		true,
	);
	const {layers} = getScale({
		status: staticValue('2 2'),
		getLinked: ({defaultValue}) => {
			calls.push(defaultValue);
			return false;
		},
	});
	expect(calls).toEqual([true]);
	expect(layers[0].target.linked).toBe(false);
	expect(getValues(getChanges({layers, reasons: [null]}, 50))).toEqual(['3 2']);
});

test('a keyframed scale gets a keyframe at the frame of its own clock', () => {
	const scale = getScale({
		layers: [getLayer({clockStart: 10})],
		frame: 25,
		status: keyframed([
			{frame: 0, value: 1},
			{frame: 30, value: 2},
		]),
	});
	expect(scale.layers[0].sourceFrame).toBe(15);
	expect(scale.layers[0].startX).toBe(1.5);
	expect(structuredClone(scale)).toEqual(scale);
	expect(getChanges(structuredClone(scale), 100)).toEqual(
		getChanges(scale, 100),
	);

	const {changes, optimisticValues} = getChanges(scale, 100);
	expect(changes).toEqual([
		{
			type: 'keyframe',
			nodePathInfo: scale.layers[0].nodePathInfo,
			key,
			value: 3,
			schema: scaleSchema,
			frame: 15,
		},
	]);
	expect(optimisticValues[0].value.type).toBe('keyframed');
});

test('a static scale is written with the default of the schema, and shown before', () => {
	const scale = getScale({status: staticValue('2 3')});
	const {changes, optimisticValues} = getChanges(scale, 25);
	expect(changes).toEqual([
		{
			type: 'static',
			nodePathInfo: scale.layers[0].nodePathInfo,
			key,
			value: '2.5 3',
			schema: scaleSchema,
			defaultValue: 1,
		},
	]);
	expect(optimisticValues).toEqual([
		{
			nodePathInfo: scale.layers[0].nodePathInfo,
			key,
			effectIndex: null,
			value: {type: 'static', value: '2.5 3'},
		},
	]);
	expect(getValues(getChanges(scale, 25, bottomEdge))).toEqual([]);
	expect(
		getValues(
			getCanvasLayerScaleChanges({
				scale,
				edge: bottomEdge,
				deltaX: 0,
				deltaY: 25,
			}),
		),
	).toEqual(['2 4.5']);
});

test('a scale without a default in the schema is written without one', () => {
	const schema = {
		[key]: {type: 'scale', default: undefined, max: 100},
	} as InteractivitySchema;
	const scale = getScale({
		layers: [getLayer({schema})],
		status: staticValue(2),
	});
	expect(scale.layers[0].defaultValue).toBe(null);
	expect(getChanges(scale, 50).changes).toMatchObject([
		{type: 'static', value: 3, defaultValue: null},
	]);
});

test('nothing is written when the value stays as in the source', () => {
	expect(getChanges(getScale({status: staticValue('2 3')}), 0).changes).toEqual(
		[],
	);
	expect(
		getChanges(
			getScale({
				status: keyframed([
					{frame: 0, value: 1},
					{frame: 30, value: 2},
				]),
			}),
			0,
		).changes,
	).toEqual([]);
	const absent = getChanges(getScale({status: staticValue(undefined)}), 0);
	expect(absent.changes).toEqual([]);
	expect(absent.optimisticValues).toHaveLength(1);
	expect(
		getValues(getChanges(getScale({status: staticValue(undefined)}), 10)),
	).toEqual([1.1]);
});

test('an unlinked scale stays within the range of the schema', () => {
	const schema = {
		[key]: {type: 'scale', default: 1, min: 0.5, max: 3},
	} satisfies InteractivitySchema;
	const scale = getScale({
		layers: [getLayer({schema})],
		status: staticValue('2 1'),
	});
	expect(getValues(getChanges(scale, 200))).toEqual(['3 1']);
	expect(getValues(getChanges(scale, -90))).toEqual(['0.5 1']);
});

test('the factor of a scale does not go below 0.001', () => {
	expect(
		getValues(getChanges(getScale({status: staticValue('2 3')}), -1000)),
	).toEqual(['0.002 3']);
});

test('an edge of an outline without area has no geometry', () => {
	const point = {x: 10, y: 10};
	expect(
		getCanvasLayerScaleEdge({
			points: [point, point, point, point],
			edge: 'left',
		}),
	).toBe(null);
});

test('an edge of an outline in perspective goes from the middle of the opposite edge to its own middle', () => {
	const points = [
		{x: 0, y: 0},
		{x: 100, y: 20},
		{x: 100, y: 80},
		{x: 0, y: 100},
	] as const;
	expect(getCanvasLayerScaleEdge({points, edge: 'right'})).toEqual({
		axis: 'x',
		start: {x: 100, y: 20},
		end: {x: 100, y: 80},
		extent: 100,
		normal: {x: 1, y: 0},
	});
	expect(getCanvasLayerScaleEdge({points, edge: 'top'})).toEqual({
		axis: 'y',
		start: {x: 0, y: 0},
		end: {x: 100, y: 20},
		extent: 80,
		normal: {x: 0, y: -1},
	});
});

test('known bug #14700: a linked scale loses its ratio at the maximum', () => {
	const schema = {
		[key]: {type: 'scale', default: 1, max: 3},
	} satisfies InteractivitySchema;
	const scale = getScale({
		layers: [getLayer({schema})],
		status: staticValue('2 1'),
		getLinked: () => true,
	});
	expect(getValues(getChanges(scale, 100))).toEqual(['3 2']);
});

test('known bug: a keyframed scale with different x and y counts as linked', () => {
	const scale = getScale({
		status: keyframed([
			{frame: 0, value: '2 1'},
			{frame: 30, value: '3 1'},
		]),
	});
	expect(scale.layers[0].target.linked).toBe(true);
	expect(getValues(getChanges(scale, 50))).toEqual(['3 1.5']);
});

test('known bug: two instances of one source node are written twice', () => {
	const scale = getScale({
		layers: [getLayer({id: 'a'}), getLayer({id: 'b'})],
		status: staticValue('2 2'),
	});
	expect(scale.reasons).toEqual([null, null]);
	expect(getValues(getChanges(scale, 50))).toEqual([3, 3]);
});

test('known bug: a selected parent and its selected child are both scaled', () => {
	const parent = getLayer({id: 'parent'});
	const child = getLayer({id: 'child'});
	const scale = getScale({
		layers: [
			parent,
			{...child, sequence: {...child.sequence, parent: 'parent'}},
		],
		status: staticValue('2 2'),
	});
	expect(getValues(getChanges(scale, 50))).toEqual([3, 3]);
});

const getName = ({
	nodePathInfo,
}: Pick<EditorSequencePropChange, 'nodePathInfo'>) =>
	String(nodePathInfo.sequenceSubscriptionKey.nodePath.at(-1));

type DragOptions = Parameters<typeof startCanvasLayerScaleDrag>[0];

const press = ({
	event,
	...options
}: Partial<Omit<DragOptions, 'event'>> & {
	event?: Partial<DragOptions['event']>;
} = {}) => {
	const log: string[] = [];
	const pointerId = 7;
	const cancel = startCanvasLayerScaleDrag({
		event: {
			button: 0,
			pointerId,
			clientX: 500,
			clientY: 300,
			shiftKey: false,
			metaKey: false,
			ctrlKey: false,
			preventDefault: () => log.push('preventDefault'),
			stopPropagation: () => log.push('stopPropagation'),
			...event,
		},
		captureTarget: document.createElement('div'),
		edge: rightEdge,
		selected: true,
		containsSelection: false,
		onSelect: ({mode}) => log.push(`select ${mode}`),
		getScale: (layers) => {
			log.push(`scale ${layers}`);
			return getScale({status: staticValue('2 3')});
		},
		optimisticValues: {
			set: ({value, ...layer}) =>
				log.push(
					`set ${getName(layer)} ${value.type === 'static' ? value.value : value.type}`,
				),
			clear: (nodePathInfo) => log.push(`clear ${getName({nodePathInfo})}`),
		},
		onDragStart: () => log.push('start'),
		onDragEnd: ({changes, dragged}) =>
			log.push(
				`end ${dragged ? 'dragged' : 'clicked'}${changes.map((change) => ` ${change.value}`).join(',')}`,
			),
		...options,
	});
	const dispatch = (
		target: EventTarget,
		type: string,
		init: Partial<PointerEvent & KeyboardEvent> = {},
	) => {
		const dispatched = Object.assign(
			new Event(type, {bubbles: true, cancelable: true}),
			init,
		);
		target.dispatchEvent(dispatched);
		return dispatched;
	};

	const pointer = {pointerId};
	return {
		cancel,
		dispatch,
		read: () => log.splice(0),
		moveBy: (deltaX: number, deltaY: number) =>
			dispatch(window, 'pointermove', {
				...pointer,
				buttons: 1,
				clientX: 500 + deltaX,
				clientY: 300 + deltaY,
			}),
		release: () => dispatch(window, 'pointerup', {...pointer, buttons: 0}),
	};
};

const handled = ['preventDefault', 'stopPropagation'];

test.each<{
	name: string;
	options: Parameters<typeof press>[0];
	log: string[];
	drags: boolean;
}>([
	{
		name: 'a selected layer scales the selection',
		options: {},
		log: [...handled, 'scale selected'],
		drags: true,
	},
	{
		name: 'an unselected layer is selected and scales alone',
		options: {selected: false},
		log: [...handled, 'select replace', 'scale pressed'],
		drags: true,
	},
	{
		name: 'a layer that contains the selection scales alone and keeps it',
		options: {selected: false, containsSelection: true},
		log: [...handled, 'scale pressed'],
		drags: true,
	},
	{
		name: 'Shift selects a range',
		options: {event: {shiftKey: true}},
		log: [...handled, 'select range'],
		drags: false,
	},
	{
		name: 'Ctrl toggles',
		options: {selected: false, event: {ctrlKey: true}},
		log: [...handled, 'select toggle'],
		drags: false,
	},
	{
		name: 'the application refuses',
		options: {getScale: () => null},
		log: handled,
		drags: false,
	},
	{
		name: 'no layer can be scaled',
		options: {getScale: () => getScale({status: null})},
		log: handled,
		drags: false,
	},
	{
		name: 'another button',
		options: {event: {button: 2}},
		log: [],
		drags: false,
	},
])('press on an edge: $name', ({options, log, drags}) => {
	const {cancel, read} = press(options);
	expect(read()).toEqual(log);
	expect(cancel !== null).toBe(drags);
	cancel?.();
});

test('an edge scales after a threshold and reports the changes once', () => {
	const {moveBy, read, release} = press();
	read();
	moveBy(3, 0);
	expect(read()).toEqual([]);
	expect(moveBy(25, 0).defaultPrevented).toBe(true);
	expect(read()).toEqual(['start', 'set Layer 2.5 3']);
	release();
	expect(read()).toEqual(['end dragged 2.5 3']);
	moveBy(50, 0);
	release();
	expect(read()).toEqual([]);
});

test('a click on an edge reports no change', () => {
	const {read, release} = press();
	read();
	release();
	expect(read()).toEqual(['end clicked']);
});

test('Escape cancels a scale and clears its optimistic values', () => {
	const {dispatch, moveBy, read, release} = press();
	moveBy(25, 0);
	read();
	expect(dispatch(window, 'keydown', {key: 'Escape'}).defaultPrevented).toBe(
		true,
	);
	expect(read()).toEqual(['clear Layer', 'end dragged']);
	release();
	expect(read()).toEqual([]);
});

test('an edge dragged back to the start reports no change and clears the optimistic values', () => {
	const {moveBy, read, release} = press();
	moveBy(25, 0);
	moveBy(0, 0);
	read();
	release();
	expect(read()).toEqual(['clear Layer', 'end dragged']);
});

test('a selected layer whose scale rounds back to the source loses its optimistic value', () => {
	const statuses: Record<string, CanUpdateSequencePropSource> = {
		Big: staticValue(2),
		Tiny: staticValue(0.1),
	};
	const scale = getCanvasLayerScale({
		layers: [
			getLayer({id: 'big', name: 'Big'}),
			getLayer({id: 'tiny', name: 'Tiny'}),
		],
		frame: 0,
		getSequencePropStatuses: (nodePathInfo) => ({
			[key]: statuses[getName({nodePathInfo})],
		}),
		getOptimisticValues: () => ({}),
		getLinked: null,
	});
	const {moveBy, read, release} = press({getScale: () => scale});
	moveBy(25, 0);
	moveBy(0.4, 0);
	read();
	release();
	expect(read()).toEqual(['clear Tiny', 'end dragged 2.008']);
});
