import {expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropSource,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {startCanvasLayerRotationSurfaceDrag} from '../canvas-layer-rotation';
import {
	getCanvasLayerRotation,
	getCanvasLayerRotationPivot,
	startCanvasLayerRotationDrag,
	type CanvasLayerRotation,
	type CanvasLayerRotationReason,
	type EditorLayer,
	type EditorOptimisticValue,
	type EditorSequencePropChange,
} from '../index';
import {serializeRotationFromEuler} from '../rotation-value';

const key = 'style.rotate';
const rotationSchema = {
	[key]: {type: 'rotation-css', default: '0deg', step: 0.1},
	'style.transformOrigin': {type: 'transform-origin', default: '50% 50%'},
	'style.translate': {type: 'translate', default: '0px 0px'},
	'style.scale': {type: 'scale', default: 1},
} satisfies InteractivitySchema;

const getLayer = ({
	id = 'layer',
	name = 'Layer',
	clockStart = 0,
	schema = rotationSchema,
	registered = true,
	runtimeValues = {},
}: {
	id?: string;
	name?: string;
	clockStart?: number;
	schema?: InteractivitySchema;
	registered?: boolean;
	runtimeValues?: Record<string, unknown>;
} = {}): EditorLayer => {
	const sequence = {
		controls: {
			schema,
			runtimeValues: {
				getSnapshot: () => runtimeValues,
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
	outputType: null,
	...overrides,
});

const getName = ({
	nodePathInfo,
}: Pick<EditorSequencePropChange, 'nodePathInfo'>) =>
	String(nodePathInfo.sequenceSubscriptionKey.nodePath.at(-1));

const getRotation = ({
	layers = [getLayer()],
	frame = 0,
	statuses,
	optimistic = {},
	getTransform3DMode = null,
}: {
	layers?: EditorLayer[];
	frame?: number;
	statuses:
		| Record<string, CanUpdateSequencePropSource>
		| null
		| ((name: string) => Record<string, CanUpdateSequencePropSource> | null);
	optimistic?: Record<string, EditorOptimisticValue>;
	getTransform3DMode?: Parameters<
		typeof getCanvasLayerRotation
	>[0]['getTransform3DMode'];
}) =>
	getCanvasLayerRotation({
		layers,
		frame,
		getSequencePropStatuses: (nodePathInfo) =>
			typeof statuses === 'function'
				? statuses(getName({nodePathInfo}))
				: statuses,
		getOptimisticValues: () => optimistic,
		getTransform3DMode,
	});

test.each<{
	name: string;
	rotation: CanvasLayerRotation;
	reason: CanvasLayerRotationReason;
}>([
	{
		name: 'no registered source',
		rotation: getRotation({
			layers: [getLayer({registered: false})],
			statuses: {[key]: staticValue('10deg')},
		}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'no controls',
		rotation: getRotation({
			layers: [
				{...getLayer(), sequence: {...getLayer().sequence, controls: null}},
			],
			statuses: {[key]: staticValue('10deg')},
		}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'no rotation in the schema, also before the status is known',
		rotation: getRotation({
			layers: [
				getLayer({
					schema: {'style.translate': {type: 'translate', default: '0px 0px'}},
				}),
			],
			statuses: null,
		}),
		reason: 'no-rotate-prop',
	},
	{
		name: 'the statuses are not known yet',
		rotation: getRotation({statuses: null}),
		reason: 'status-unknown',
	},
	{
		name: 'the status of the rotation is not known yet',
		rotation: getRotation({statuses: {}}),
		reason: 'status-unknown',
	},
	{
		name: 'computed',
		rotation: getRotation({statuses: {[key]: {status: 'computed'}}}),
		reason: 'computed',
	},
	{
		name: 'keyframes of another function',
		rotation: getRotation({
			statuses: {
				[key]: keyframed(
					[
						{frame: 0, value: '0deg'},
						{frame: 30, value: '90deg'},
					],
					{interpolationFunction: 'interpolateColors'},
				),
			},
		}),
		reason: 'unsupported-keyframes',
	},
])('a layer cannot be rotated: $name', ({rotation, reason}) => {
	expect(rotation).toEqual({layers: [], reasons: [reason]});
});

test('a static rotation starts from the source, or from the optimistic value that is shown', () => {
	const [fromSource] = getRotation({
		statuses: {[key]: staticValue('0.5turn')},
	}).layers;
	expect(fromSource.startValue).toBe('0.5turn');
	expect(fromSource.startDegrees).toBe(180);

	const [fromOptimistic] = getRotation({
		statuses: {[key]: staticValue('10deg')},
		optimistic: {[key]: {type: 'static', value: '30deg'}},
	}).layers;
	expect(fromOptimistic.startDegrees).toBe(30);

	const withoutDefault = {
		[key]: {type: 'rotation-css'},
	} as unknown as InteractivitySchema;
	const [absent] = getRotation({
		layers: [getLayer({schema: withoutDefault})],
		statuses: {[key]: staticValue(undefined)},
	}).layers;
	expect(absent.startValue).toBe('0deg');
	expect(absent.defaultValue).toBe(null);
});

test('a layer rotates around its transform origin, unless the origin is computed', () => {
	const origin = (status: CanUpdateSequencePropSource | undefined) =>
		getRotation({
			frame: 5,
			statuses: {
				[key]: staticValue('0deg'),
				...(status === undefined ? {} : {'style.transformOrigin': status}),
			},
		}).layers[0].transformOrigin;
	expect(origin(staticValue('0% 100%'))).toBe('0% 100%');
	expect(origin(staticValue(undefined))).toBe('50% 50%');
	expect(origin(undefined)).toBe('50% 50%');
	expect(origin({status: 'computed'})).toBe('50% 50%');
	expect(
		origin(
			keyframed([
				{frame: 0, value: '0% 0%'},
				{frame: 10, value: '100% 0%'},
			]),
		),
	).toBe('50% 0%');
});

test('a layer rotates in 3D if the application says so or if its transform has a 3D value', () => {
	const is3D = ({
		statuses,
		runtimeValues = {},
		manual = false,
	}: {
		statuses: Record<string, CanUpdateSequencePropSource>;
		runtimeValues?: Record<string, unknown>;
		manual?: boolean;
	}) =>
		getRotation({
			layers: [getLayer({runtimeValues})],
			statuses: {[key]: staticValue('10deg'), ...statuses},
			getTransform3DMode: () => manual,
		}).layers[0].transform3DMode;

	expect(is3D({statuses: {}})).toBe(false);
	expect(is3D({statuses: {}, manual: true})).toBe(true);
	expect(is3D({statuses: {[key]: staticValue('x 20deg')}})).toBe(true);
	expect(is3D({statuses: {[key]: staticValue('z 20deg')}})).toBe(false);
	expect(is3D({statuses: {'style.scale': staticValue('1 1 2')}})).toBe(true);
	expect(is3D({statuses: {'style.scale': staticValue('2 2')}})).toBe(false);
	expect(
		is3D({statuses: {'style.translate': staticValue('0px 0px 10px')}}),
	).toBe(true);
	expect(is3D({statuses: {'style.translate': staticValue('10px 0px')}})).toBe(
		false,
	);
	expect(
		is3D({statuses: {'style.transformOrigin': staticValue('50% 50% 10px')}}),
	).toBe(true);
	expect(
		is3D({
			statuses: {
				'style.scale': keyframed([
					{frame: 0, value: 1},
					{frame: 10, value: '1 1 2'},
				]),
			},
		}),
	).toBe(true);
	expect(
		is3D({
			statuses: {'style.translate': {status: 'computed'}},
			runtimeValues: {'style.translate': '0px 0px 5px'},
		}),
	).toBe(true);
	expect(
		is3D({
			statuses: {},
			runtimeValues: {'style.translate': '0px 0px 5px'},
		}),
	).toBe(true);
});

test('a keyframed rotation starts at the frame of its own clock, and survives structuredClone()', () => {
	const rotation = getRotation({
		layers: [getLayer({clockStart: 10})],
		frame: 25,
		statuses: {
			[key]: keyframed([
				{frame: 0, value: '0deg'},
				{frame: 30, value: '30deg'},
			]),
		},
	});
	expect(rotation.layers[0].sourceFrame).toBe(15);
	expect(rotation.layers[0].startDegrees).toBe(15);
	expect(structuredClone(rotation)).toEqual(rotation);
});

test('the pivot falls back to the center of the outline', () => {
	const points = [
		{x: 0, y: 0},
		{x: 100, y: 0},
		{x: 100, y: 50},
		{x: 0, y: 50},
	] as const;
	expect(
		getCanvasLayerRotationPivot({
			points,
			dimensions: {width: 100, height: 50},
			transformOrigin: '0% 100%',
		}),
	).toEqual({x: 0, y: 50});
	expect(
		getCanvasLayerRotationPivot({
			points,
			dimensions: {width: 100, height: 50},
			transformOrigin: 'not an origin',
		}),
	).toEqual({x: 50, y: 25});
	expect(
		getCanvasLayerRotationPivot({
			points,
			dimensions: {width: 0, height: 50},
			transformOrigin: '10px 10px',
		}),
	).toEqual({x: 50, y: 25});
});

type DragOptions = Parameters<typeof startCanvasLayerRotationDrag>[0];

const pivot = {x: 500, y: 200};
const pointAt = (degrees: number) => ({
	clientX: pivot.x + 100 * Math.cos((degrees * Math.PI) / 180),
	clientY: pivot.y + 100 * Math.sin((degrees * Math.PI) / 180),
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

const pointerId = 7;
const pointer = {
	moveTo: (degrees: number, init: Partial<PointerEvent> = {}) =>
		dispatch(window, 'pointermove', {
			pointerId,
			buttons: 1,
			...pointAt(degrees),
			...init,
		}),
	release: () => dispatch(window, 'pointerup', {pointerId, buttons: 0}),
};

const formatChange = (change: EditorSequencePropChange) =>
	` ${getName(change)}=${change.value}${change.type === 'keyframe' ? `@${change.frame}` : ''}`;

const press = ({
	event,
	...options
}: Partial<Omit<DragOptions, 'event'>> & {
	event?: Partial<DragOptions['event']>;
} = {}) => {
	const log: string[] = [];
	const cancel = startCanvasLayerRotationDrag({
		event: {
			button: 0,
			pointerId,
			...pointAt(0),
			shiftKey: false,
			metaKey: false,
			ctrlKey: false,
			preventDefault: () => log.push('preventDefault'),
			stopPropagation: () => log.push('stopPropagation'),
			...event,
		},
		captureTarget: document.createElement('div'),
		pivot,
		selected: true,
		containsSelection: false,
		onSelect: ({mode}) => log.push(`select ${mode}`),
		getRotation: (layers) => {
			log.push(`rotation ${layers}`);
			return getRotation({statuses: {[key]: staticValue('10deg')}});
		},
		snapping: true,
		optimisticValues: {
			set: ({value, ...layer}) =>
				log.push(
					`set ${getName(layer)} ${value.type === 'static' ? value.value : value.type}`,
				),
			clear: (nodePathInfo) => log.push(`clear ${getName({nodePathInfo})}`),
		},
		onDragStart: () => log.push('start'),
		onRotationChange: (degrees) => log.push(`rotate ${Math.round(degrees)}`),
		onDragEnd: ({changes, dragged}) =>
			log.push(
				`end ${dragged ? 'dragged' : 'clicked'}${changes.map(formatChange).join(',')}`,
			),
		...options,
	});
	return {cancel, read: () => log.splice(0)};
};

const handled = ['preventDefault', 'stopPropagation'];

test.each<{
	name: string;
	options: Parameters<typeof press>[0];
	log: string[];
	drags: boolean;
}>([
	{
		name: 'a selected layer rotates the selection',
		options: {},
		log: [...handled, 'rotation selected'],
		drags: true,
	},
	{
		name: 'an unselected layer is selected and rotates alone',
		options: {selected: false},
		log: [...handled, 'select replace', 'rotation pressed'],
		drags: true,
	},
	{
		name: 'Shift does not select a range, it snaps',
		options: {selected: false, event: {shiftKey: true}},
		log: [...handled, 'select replace', 'rotation pressed'],
		drags: true,
	},
	{
		name: 'a layer that contains the selection rotates alone and keeps it',
		options: {selected: false, containsSelection: true},
		log: [...handled, 'rotation pressed'],
		drags: true,
	},
	{
		name: 'Ctrl toggles a selected layer',
		options: {event: {ctrlKey: true}},
		log: [...handled, 'select toggle'],
		drags: false,
	},
	{
		name: 'Cmd toggles a layer that contains the selection',
		options: {
			selected: false,
			containsSelection: true,
			event: {metaKey: true},
		},
		log: [...handled, 'select toggle'],
		drags: false,
	},
	{
		name: 'the application refuses',
		options: {getRotation: () => null},
		log: handled,
		drags: false,
	},
	{
		name: 'no layer can be rotated',
		options: {getRotation: () => getRotation({statuses: null})},
		log: handled,
		drags: false,
	},
	{
		name: 'another button',
		options: {event: {button: 2}},
		log: [],
		drags: false,
	},
])('press on a corner: $name', ({options, log, drags}) => {
	const {cancel, read} = press(options);
	expect(read()).toEqual(log);
	expect(cancel !== null).toBe(drags);
	cancel?.();
});

test('a corner rotates around the pivot after a threshold and reports the changes once', () => {
	const {read} = press();
	read();
	pointer.moveTo(1);
	expect(read()).toEqual([]);
	expect(pointer.moveTo(45).defaultPrevented).toBe(true);
	expect(read()).toEqual(['start', 'rotate 45', 'set Layer 55deg']);
	pointer.moveTo(200);
	expect(read()).toEqual(['rotate 200', 'set Layer 210deg']);
	pointer.release();
	expect(read()).toEqual(['end dragged Layer=210deg']);
	pointer.moveTo(10);
	pointer.release();
	expect(read()).toEqual([]);
});

test('a click on a corner reports no change', () => {
	const {read} = press();
	read();
	pointer.release();
	expect(read()).toEqual(['end clicked']);
});

test('Shift snaps the rotation to 15 degrees of the first layer, also while the pointer rests', () => {
	const {read} = press({event: {shiftKey: true}});
	read();
	pointer.moveTo(40, {shiftKey: true});
	expect(read()).toEqual(['start', 'rotate 35', 'set Layer 45deg']);
	pointer.moveTo(40, {shiftKey: false});
	expect(read()).toEqual(['rotate 40', 'set Layer 50deg']);
	dispatch(window, 'keydown', {key: 'Shift'});
	expect(read()).toEqual(['rotate 35', 'set Layer 45deg']);
	dispatch(window, 'keydown', {key: 'Shift'});
	dispatch(window, 'keydown', {key: 'a'});
	expect(read()).toEqual([]);
	dispatch(window, 'keyup', {key: 'Shift'});
	expect(read()).toEqual(['rotate 40', 'set Layer 50deg']);
	pointer.release();
	expect(read()).toEqual(['end dragged Layer=50deg']);
	dispatch(window, 'keydown', {key: 'Shift'});
	expect(read()).toEqual([]);
});

test('Shift does not snap when snapping is off', () => {
	const {read} = press({snapping: false});
	read();
	pointer.moveTo(40, {shiftKey: true});
	expect(read()).toEqual(['start', 'rotate 40', 'set Layer 50deg']);
	pointer.release();
	read();
});

test('Escape cancels a rotation and clears its optimistic values', () => {
	const {read} = press();
	pointer.moveTo(45);
	read();
	expect(dispatch(window, 'keydown', {key: 'Escape'}).defaultPrevented).toBe(
		true,
	);
	expect(read()).toEqual(['clear Layer', 'end dragged']);
	pointer.release();
	expect(read()).toEqual([]);
});

test('a rotation is rounded to the decimals of the step of the schema, or to 1', () => {
	const rotateTo = (schema: InteractivitySchema) => {
		const {read} = press({
			getRotation: () =>
				getRotation({
					layers: [getLayer({schema})],
					statuses: {[key]: staticValue('0deg')},
				}),
		});
		pointer.moveTo(12.3456);
		pointer.release();
		return read().at(-1);
	};

	expect(rotateTo({[key]: {type: 'rotation-css', default: '0deg'}})).toBe(
		'end dragged Layer=12.3deg',
	);
	expect(
		rotateTo({[key]: {type: 'rotation-css', default: '0deg', step: 0.01}}),
	).toBe('end dragged Layer=12.35deg');
});

test('a static rotation is written with the default of the schema as it is', () => {
	const rotation = getRotation({statuses: {[key]: staticValue('10deg')}});
	let changes: readonly EditorSequencePropChange[] = [];
	press({
		getRotation: () => rotation,
		onDragEnd: (end) => {
			changes = end.changes;
		},
	});
	pointer.moveTo(45);
	pointer.release();
	expect(changes).toEqual([
		{
			type: 'static',
			nodePathInfo: rotation.layers[0].nodePathInfo,
			key,
			value: '55deg',
			schema: rotationSchema,
			defaultValue: '0deg',
		},
	]);
});

test('a keyframed rotation gets a keyframe at the frame of its own clock', () => {
	const {read} = press({
		getRotation: () =>
			getRotation({
				layers: [getLayer({clockStart: 10})],
				frame: 25,
				statuses: {
					[key]: keyframed([
						{frame: 0, value: '0deg'},
						{frame: 30, value: '30deg'},
					]),
				},
			}),
	});
	read();
	pointer.moveTo(45);
	expect(read()).toEqual(['start', 'rotate 45', 'set Layer keyframed']);
	pointer.release();
	expect(read()).toEqual(['end dragged Layer=60deg@15']);
});

test('nothing is written when a rotation returns to the source or to the default that is not in the code', () => {
	const returnTo = (status: CanUpdateSequencePropSource) => {
		const {read} = press({
			getRotation: () => getRotation({statuses: {[key]: status}}),
		});
		pointer.moveTo(45);
		pointer.moveTo(0);
		pointer.release();
		return read().slice(-2);
	};

	expect(returnTo(staticValue('10deg'))).toEqual([
		'clear Layer',
		'end dragged',
	]);
	expect(returnTo(staticValue(undefined))).toEqual([
		'clear Layer',
		'end dragged',
	]);
	expect(returnTo(staticValue('0deg'))).toEqual(['clear Layer', 'end dragged']);
	expect(
		returnTo(
			keyframed([
				{frame: 0, value: '0deg'},
				{frame: 30, value: '30deg'},
			]),
		),
	).toEqual(['clear Layer', 'end dragged']);
});

test('a selected layer whose rotation rounds back to the source loses its optimistic value, the other one is written', () => {
	const rotation = getRotation({
		layers: [
			getLayer({id: 'still', name: 'Still'}),
			getLayer({id: 'tilt', name: 'Tilt'}),
		],
		statuses: (name) => ({
			[key]: staticValue(name === 'Still' ? '10deg' : 'x 20deg'),
		}),
	});
	expect(rotation.layers.map((layer) => layer.transform3DMode)).toEqual([
		false,
		true,
	]);
	const {read} = press({getRotation: () => rotation});
	pointer.moveTo(10);
	pointer.moveTo(0.01);
	read();
	pointer.release();
	const [clear, end] = read();
	expect(clear).toBe('clear Still');
	expect(end).toMatch(/^end dragged Tilt=\S+ \S+ \S+ \S+deg$/);
});

test('the rotation surface turns a 2D layer around the pivot and tilts a 3D layer by half a degree per pixel', () => {
	const surface = (manual: boolean) => {
		const values: string[] = [];
		let changes: readonly EditorSequencePropChange[] = [];
		startCanvasLayerRotationSurfaceDrag({
			event: {button: 0, pointerId, ...pointAt(0), shiftKey: false},
			captureTarget: document.createElement('div'),
			pivot,
			rotation: getRotation({
				statuses: {[key]: staticValue('0deg')},
				getTransform3DMode: () => manual,
			}),
			snapping: true,
			optimisticValues: {
				set: ({value}) =>
					values.push(value.type === 'static' ? String(value.value) : ''),
				clear: () => undefined,
			},
			onDragStart: null,
			onDragEnd: (end) => {
				changes = end.changes;
			},
		});
		pointer.moveTo(90);
		pointer.release();
		return {values, changes: changes.map((change) => change.value)};
	};

	expect(surface(false)).toEqual({values: ['90deg'], changes: ['90deg']});
	const tilted = serializeRotationFromEuler({
		rotation: [-50, -50, 0],
		decimalPlaces: 6,
	});
	expect(surface(true)).toEqual({values: [tilted], changes: [tilted]});
});

test('known bug: a rotation in another unit is written in degrees, also when it returns to the start', () => {
	const {read} = press({
		getRotation: () => getRotation({statuses: {[key]: staticValue('0.5turn')}}),
	});
	pointer.moveTo(45);
	pointer.moveTo(0);
	pointer.release();
	expect(read().at(-1)).toBe('end dragged Layer=180deg');
});

test('known bug #14701: a transform origin without units is read as the center', () => {
	expect(
		getCanvasLayerRotationPivot({
			points: [
				{x: 0, y: 0},
				{x: 100, y: 0},
				{x: 100, y: 50},
				{x: 0, y: 50},
			],
			dimensions: {width: 100, height: 50},
			transformOrigin: '0 0',
		}),
	).toEqual({x: 50, y: 25});
});

test('known bug: a computed transform origin is read as the center', () => {
	expect(
		getRotation({
			statuses: {
				[key]: staticValue('0deg'),
				'style.transformOrigin': {status: 'computed'},
			},
			layers: [getLayer({runtimeValues: {'style.transformOrigin': '0% 0%'}})],
		}).layers[0].transformOrigin,
	).toBe('50% 50%');
});

test('known bug #14748: a selected parent and its selected child are both rotated', () => {
	const parent = getLayer({id: 'parent', name: 'Parent'});
	const child = getLayer({id: 'child', name: 'Child'});
	const rotation = getRotation({
		layers: [
			parent,
			{...child, sequence: {...child.sequence, parent: 'parent'}},
		],
		statuses: {[key]: staticValue('10deg')},
	});
	const {read} = press({getRotation: () => rotation});
	pointer.moveTo(45);
	pointer.release();
	expect(read().at(-1)).toBe('end dragged Parent=55deg, Child=55deg');
});
