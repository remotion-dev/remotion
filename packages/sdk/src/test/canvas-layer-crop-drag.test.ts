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
	getCanvasLayerCrop,
	getCanvasSelectionHandleMode,
	startCanvasLayerCropDrag,
	type CanvasLayerCrop,
	type CanvasLayerCropReason,
	type EditorLayer,
	type EditorOptimisticValue,
	type EditorSelectionItem,
	type EditorSequencePropChange,
	type SequenceNodePathInfo,
} from '../index';
import {getEditorSequenceSelectionKey} from '../selection';

const numberField = {
	type: 'number',
	default: 0,
	hiddenFromList: false,
	keyframable: true,
} as const;
const cropSchema = {
	cropLeft: numberField,
	cropRight: numberField,
	cropTop: numberField,
	cropBottom: numberField,
	'style.transformOrigin': {type: 'transform-origin', default: '50% 50%'},
	'style.rotate': {type: 'rotation-css', default: '0deg', step: 0.1},
} satisfies InteractivitySchema;

const getLayer = ({
	clockStart = 0,
	schema = cropSchema,
	registered = true,
	runtimeValues = {},
}: {
	clockStart?: number;
	schema?: InteractivitySchema;
	registered?: boolean;
	runtimeValues?: Record<string, unknown>;
} = {}): EditorLayer => {
	const id = 'layer';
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
		nodePath: ['body', 'Layer'],
		sequenceKeys: ['cropLeft'],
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

const staticCrop = {
	cropLeft: staticValue(0.1),
	cropRight: staticValue(0.2),
	cropTop: staticValue(undefined),
	cropBottom: staticValue(0),
	'style.transformOrigin': staticValue(undefined),
};

const getCrop = ({
	layer = getLayer(),
	frame = 0,
	keyframeFrame = null,
	statuses = staticCrop,
	optimistic = {},
}: {
	layer?: EditorLayer;
	frame?: number;
	keyframeFrame?: number | null;
	statuses?: Record<string, CanUpdateSequencePropSource> | null;
	optimistic?: Record<string, EditorOptimisticValue>;
} = {}) =>
	getCanvasLayerCrop({
		layer,
		frame,
		keyframeFrame,
		getSequencePropStatuses: () => statuses,
		getOptimisticValues: () => optimistic,
	});

test.each<{
	name: string;
	crop: CanvasLayerCrop;
	reason: CanvasLayerCropReason;
}>([
	{
		name: 'no registered source',
		crop: getCrop({layer: getLayer({registered: false})}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'no controls',
		crop: getCrop({
			layer: {
				...getLayer(),
				sequence: {...getLayer().sequence, controls: null},
			},
		}),
		reason: 'not-linked-to-source',
	},
	{
		name: 'a crop prop missing from the schema, also before the status is known',
		crop: getCrop({
			layer: getLayer({
				schema: {
					cropLeft: numberField,
					cropRight: numberField,
					cropTop: numberField,
				},
			}),
			statuses: null,
		}),
		reason: 'no-crop-prop',
	},
	{
		name: 'the statuses are not known yet',
		crop: getCrop({statuses: null}),
		reason: 'status-unknown',
	},
	{
		name: 'the status of one crop prop is not known yet',
		crop: getCrop({
			statuses: Object.fromEntries(
				Object.entries(staticCrop).filter(([key]) => key !== 'cropBottom'),
			),
		}),
		reason: 'status-unknown',
	},
	{
		name: 'computed',
		crop: getCrop({statuses: {...staticCrop, cropTop: {status: 'computed'}}}),
		reason: 'computed',
	},
	{
		name: 'keyframes that are not interpolate()',
		crop: getCrop({
			statuses: {
				...staticCrop,
				cropLeft: keyframed(
					[
						{frame: 0, value: 0},
						{frame: 30, value: 0.3},
					],
					{interpolationFunction: 'interpolateColors'},
				),
			},
		}),
		reason: 'unsupported-keyframes',
	},
])('the crop cannot be dragged: $name', ({crop, reason}) => {
	expect(crop.reason).toBe(reason);
	expect(crop.start).toBe(null);
});

test('the crop is read from the source, the schema default, optimistic values and runtime values', () => {
	expect(getCrop().crop).toEqual({left: 0.1, right: 0.2, top: 0, bottom: 0});
	expect(
		getCrop({
			optimistic: {cropTop: {type: 'static', value: 0.3}},
		}).crop,
	).toEqual({left: 0.1, right: 0.2, top: 0.3, bottom: 0});
	expect(
		getCrop({
			layer: getLayer({runtimeValues: {cropTop: 0.4, cropRight: Infinity}}),
			statuses: {
				...staticCrop,
				cropTop: {status: 'computed'},
				cropRight: {status: 'computed'},
			},
		}).crop,
	).toEqual({left: 0.1, right: 0, top: 0.4, bottom: 0});
	expect(
		getCrop({
			statuses: {
				...staticCrop,
				cropLeft: staticValue(0.7),
				cropRight: staticValue(0.6),
			},
		}).crop,
	).toEqual({left: 0.5, right: 0.5, top: 0, bottom: 0});
	expect(getCrop({layer: getLayer({registered: false})}).crop).toEqual({
		left: 0,
		right: 0,
		top: 0,
		bottom: 0,
	});
});

test('a keyframed crop is read on the clock of the layer and keyframed at keyframeFrame', () => {
	const statuses = {
		...staticCrop,
		cropLeft: keyframed([
			{frame: 0, value: 0},
			{frame: 30, value: 0.3},
		]),
	};
	const crop = getCrop({
		layer: getLayer({clockStart: 10}),
		frame: 25,
		statuses,
	});
	expect(crop.crop.left).toBeCloseTo(0.15, 10);
	expect(crop.start?.sourceFrame).toEqual({
		displayFrame: 25,
		keyframeDisplayOffset: 10,
		keyframePlaybackRate: 1,
	});
	expect(
		getCrop({
			layer: getLayer({clockStart: 10}),
			frame: 25,
			keyframeFrame: 12,
			statuses,
		}).start?.sourceFrame,
	).toEqual({
		displayFrame: 12,
		keyframeDisplayOffset: 10,
		keyframePlaybackRate: 1,
	});
	expect(structuredClone(crop)).toEqual(crop);
});

test('the transform origin of the start', () => {
	expect(getCrop().start?.transformOrigin).toEqual({
		defaultValue: '50% 50%',
		propStatus: {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: undefined,
		},
		value: '50% 50%',
	});
	expect(
		getCrop({
			optimistic: {'style.transformOrigin': {type: 'static', value: '0% 0%'}},
		}).start?.transformOrigin?.value,
	).toBe('0% 0%');
	expect(
		getCrop({
			statuses: Object.fromEntries(
				Object.entries(staticCrop).filter(
					([key]) => key !== 'style.transformOrigin',
				),
			),
		}).start?.transformOrigin,
	).toBe(null);
	expect(
		getCrop({
			layer: getLayer({
				schema: {
					cropLeft: numberField,
					cropRight: numberField,
					cropTop: numberField,
					cropBottom: numberField,
				},
			}),
		}).start?.transformOrigin,
	).toBe(null);
});

type DragOptions = Parameters<typeof startCanvasLayerCropDrag>[0];

// A 200 x 100 outline whose top left corner is at (110, 70) in client pixels.
const points = [
	{x: 100, y: 50},
	{x: 300, y: 50},
	{x: 300, y: 150},
	{x: 100, y: 150},
] as const;
const pointsOrigin = {x: 10, y: 20};
const clientAt = (u: number, v: number) => ({
	clientX: 110 + 200 * u,
	clientY: 70 + 100 * v,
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
	moveTo: (u: number, v: number) =>
		dispatch(window, 'pointermove', {pointerId, buttons: 1, ...clientAt(u, v)}),
	release: () => dispatch(window, 'pointerup', {pointerId, buttons: 0}),
};

const formatChange = (change: EditorSequencePropChange) =>
	` ${change.key}=${change.value}${change.type === 'keyframe' ? `@${change.frame}` : ` (default ${JSON.stringify(change.defaultValue)})`}`;

const press = ({
	event,
	at = [0.1, 0.5],
	...options
}: Partial<Omit<DragOptions, 'event'>> & {
	event?: Partial<DragOptions['event']>;
	at?: [number, number];
} = {}) => {
	const log: string[] = [];
	const cancel = startCanvasLayerCropDrag({
		event: {
			button: 0,
			pointerId,
			...clientAt(...at),
			preventDefault: () => log.push('preventDefault'),
			stopPropagation: () => log.push('stopPropagation'),
			...event,
		},
		captureTarget: document.createElement('div'),
		handle: 'left',
		points,
		dimensions: {width: 200, height: 100},
		pointsOrigin,
		getCrop: () => {
			log.push('crop');
			return getCrop();
		},
		optimisticValues: {
			set: ({key, value}) =>
				log.push(
					`set ${key} ${value.type === 'static' ? value.value : value.type}`,
				),
			clear: () => log.push('clear'),
		},
		onDragStart: () => log.push('start'),
		onDragEnd: ({changes, dragged}) =>
			log.push(
				`end ${dragged ? 'dragged' : 'clicked'}${changes.map(formatChange).join(',')}`,
			),
		...options,
	});
	return {cancel, read: () => log.splice(0)};
};

test('a press with another button, or a crop that cannot be dragged, starts no drag', () => {
	const other = press({event: {button: 2}});
	expect(other.cancel).toBe(null);
	expect(other.read()).toEqual([]);

	const committed = press({getCrop: () => null});
	expect(committed.cancel).toBe(null);
	expect(committed.read()).toEqual(['preventDefault', 'stopPropagation']);

	const computed = press({
		getCrop: () =>
			getCrop({statuses: {...staticCrop, cropTop: {status: 'computed'}}}),
	});
	expect(computed.cancel).toBe(null);
});

test('the first move crops, the transform origin follows the center of the crop, and the release reports the changes', () => {
	const {cancel, read} = press();
	expect(cancel).not.toBe(null);
	expect(read()).toEqual(['preventDefault', 'stopPropagation', 'crop']);

	pointer.moveTo(0.105, 0.5);
	expect(read()).toEqual([
		'start',
		'set cropLeft 0.105',
		'set style.transformOrigin 45.25% 50%',
	]);
	pointer.moveTo(0.3, 0.9);
	expect(read()).toEqual([
		'set cropLeft 0.3',
		'set style.transformOrigin 55% 50%',
	]);
	pointer.release();
	expect(read()).toEqual([
		'end dragged cropLeft=0.3 (default 0), style.transformOrigin=55% 50% (default "50% 50%")',
	]);
});

test('a corner changes two sides, and a side keeps one pixel visible', () => {
	const {read} = press({handle: 'bottom-right', at: [0.8, 1]});
	read();
	pointer.moveTo(0.05, 0.995);
	expect(read()).toEqual([
		'start',
		'set cropRight 0.895',
		'set cropBottom 0.005',
		'set style.transformOrigin 10.25% 49.75%',
	]);
	pointer.release();
	read();

	const noDimensions = press({dimensions: null});
	noDimensions.read();
	pointer.moveTo(1, 0.5);
	expect(noDimensions.read()).toEqual(['start', 'set cropLeft 0.799']);
	pointer.release();
	expect(noDimensions.read()).toEqual([
		'end dragged cropLeft=0.799 (default 0)',
	]);
});

test('a click writes nothing, and a cancelled drag clears the optimistic values', () => {
	const click = press();
	click.read();
	pointer.release();
	expect(click.read()).toEqual(['end clicked']);

	const cancelled = press();
	cancelled.read();
	pointer.moveTo(0.3, 0.5);
	cancelled.read();
	expect(dispatch(window, 'keydown', {key: 'Escape'}).defaultPrevented).toBe(
		true,
	);
	expect(cancelled.read()).toEqual(['clear', 'end dragged']);
	pointer.moveTo(0.5, 0.5);
	pointer.release();
	expect(cancelled.read()).toEqual([]);
});

test('a keyframed crop gets a keyframe on the clock of the layer, and an unchanged side writes nothing', () => {
	const statuses = {
		...staticCrop,
		cropLeft: keyframed([
			{frame: 0, value: 0},
			{frame: 30, value: 0.3},
		]),
		'style.transformOrigin': staticValue('0% 0%'),
	};
	const {read} = press({
		getCrop: () =>
			getCrop({layer: getLayer({clockStart: 10}), frame: 25, statuses}),
		at: [0.15, 0.5],
	});
	read();
	pointer.moveTo(0.25, 0.5);
	expect(read()).toEqual(['start', 'set cropLeft keyframed']);
	pointer.release();
	expect(read()).toEqual(['end dragged cropLeft=0.25@15']);
});

test('returning to the start writes nothing and clears the optimistic values', () => {
	const {read} = press();
	read();
	pointer.moveTo(0.3, 0.5);
	pointer.moveTo(0.1, 0.5);
	expect(read()).toEqual([
		'start',
		'set cropLeft 0.3',
		'set style.transformOrigin 55% 50%',
		'set style.transformOrigin 45% 50%',
	]);
	pointer.release();
	expect(read()).toEqual(['clear', 'end dragged']);
});

test('known issue B3: a side that returns to its start keeps its last optimistic value while the pointer is held', () => {
	const {read} = press({handle: 'top-left', at: [0.1, 0]});
	read();
	pointer.moveTo(0.3, 0.2);
	pointer.moveTo(0.3, 0);
	expect(read()).toEqual([
		'start',
		'set cropLeft 0.3',
		'set cropTop 0.2',
		'set style.transformOrigin 55% 60%',
		'set cropLeft 0.3',
		'set style.transformOrigin 55% 50%',
	]);
	pointer.release();
	expect(read()).toEqual([
		'end dragged cropLeft=0.3 (default 0), style.transformOrigin=55% 50% (default "50% 50%")',
	]);
});

test('known issue B1: the crop is read at frame and keyframed at keyframeFrame', () => {
	const {read} = press({
		getCrop: () =>
			getCrop({
				frame: 15,
				keyframeFrame: 0,
				statuses: {
					...staticCrop,
					cropLeft: keyframed([
						{frame: 0, value: 0},
						{frame: 30, value: 0.3},
					]),
				},
			}),
		at: [0.15, 0.5],
	});
	read();
	pointer.moveTo(0.2, 0.5);
	pointer.release();
	expect(read().at(-1)).toBe('end dragged cropLeft=0.2@0');
});

test('known issue B2: every crop side uses the clock of the first keyframed prop of the layer', () => {
	const crop = getCrop({
		frame: 25,
		statuses: {
			'style.rotate': keyframed(
				[
					{frame: 0, value: '0deg'},
					{frame: 30, value: '30deg'},
				],
				{keyframeDisplayOffsetAdjustment: 10},
			),
			...staticCrop,
			cropLeft: keyframed([
				{frame: 0, value: 0},
				{frame: 30, value: 0.3},
			]),
		},
	});
	expect(crop.crop.left).toBeCloseTo(0.25, 10);
	expect(crop.start?.sourceFrame).toEqual({
		displayFrame: 25,
		keyframeDisplayOffset: 10,
		keyframePlaybackRate: 1,
	});
	const {read} = press({getCrop: () => crop, at: [0.25, 0.5]});
	read();
	pointer.moveTo(0.3, 0.5);
	pointer.release();
	// The keyframe of cropLeft belongs at 25, the frame of its own clock.
	expect(read().at(-1)).toBe(
		'end dragged cropLeft=0.3@15, style.transformOrigin=55% 50% (default "50% 50%")',
	);
});

test('known issue C-limit:a side dragged past the opposite one is not rounded', () => {
	const {read} = press({
		dimensions: {width: 150, height: 100},
		getCrop: () =>
			getCrop({
				statuses: {
					...staticCrop,
					cropLeft: staticValue(0),
					cropRight: staticValue(0.25),
				},
			}),
		at: [0, 0.5],
	});
	read();
	pointer.moveTo(1, 0.5);
	expect(read()[1]).toBe(`set cropLeft ${1 - 0.25 - 1 / 150}`);
	pointer.release();
	read();
});

const makeNodePathInfo = (auxiliaryKeys: string[]): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath: '/src/Comp.tsx',
		nodePath: ['body', 0],
		sequenceKeys: [],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys,
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

test('the handle mode of a selection', () => {
	const crop = makeNodePathInfo(['controls', 'cropTop']);
	const rotate = makeNodePathInfo(['controls', 'style', 'rotate']);
	const origin = makeNodePathInfo(['controls', 'style', 'transformOrigin']);
	const sequenceKey = getEditorSequenceSelectionKey(crop);
	const mode = (selectedItems: EditorSelectionItem[]) =>
		getCanvasSelectionHandleMode({selectedItems});

	expect(
		mode([{type: 'sequence-prop', nodePathInfo: crop, key: 'cropTop'}]),
	).toEqual({mode: 'crop', sequenceKey, displayFrame: null});
	expect(mode([{type: 'keyframe', nodePathInfo: crop, frame: 18}])).toEqual({
		mode: 'crop',
		sequenceKey,
		displayFrame: 18,
	});
	expect(
		mode([{type: 'sequence-prop', nodePathInfo: rotate, key: 'style.rotate'}]),
	).toEqual({mode: 'rotation', sequenceKey, displayFrame: null});
	expect(
		mode([
			{
				type: 'easing',
				nodePathInfo: rotate,
				fromFrame: 4,
				toFrame: 9,
				segmentIndex: 0,
			},
		]),
	).toEqual({mode: 'rotation', sequenceKey, displayFrame: 4});
	expect(mode([{type: 'keyframe', nodePathInfo: origin, frame: 7}])).toEqual({
		mode: 'transform-origin',
		sequenceKey,
		displayFrame: 7,
	});
	expect(
		mode([
			{type: 'sequence-prop', nodePathInfo: crop, key: 'cropTop'},
			{type: 'sequence-prop', nodePathInfo: crop, key: 'cropLeft'},
		]),
	).toBe(null);
	expect(
		mode([{type: 'sequence-prop', nodePathInfo: crop, key: 'style.opacity'}]),
	).toBe(null);
	expect(mode([{type: 'sequence', nodePathInfo: crop}])).toBe(null);
	expect(mode([])).toBe(null);
});
