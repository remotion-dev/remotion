import {afterEach, expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import {
	getEditorSelectionItemKey,
	startTimelineKeyframeDrag,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
	type TimelineKeyframeDragEnd,
} from '../index';
import {withKeyframeTiming} from '../keyframe-ranges';

type DragOptions = Parameters<typeof startTimelineKeyframeDrag>[0];
type Prop = NonNullable<ReturnType<DragOptions['getKeyframeProp']>>;
type KeyframeOrEasing = DragOptions['item'];
type Keyframe = Extract<EditorSelectionItem, {type: 'keyframe'}>;

const makeNodePathInfo = (auxiliaryKeys: string[]): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath: '/project/src/Comp.tsx',
		nodePath: ['body', 0],
		sequenceKeys: ['from', 'durationInFrames'],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys,
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

const schema = {
	opacity: {type: 'number', default: 1, hiddenFromList: false},
	amount: {type: 'number', default: 1, hiddenFromList: false},
} satisfies InteractivitySchema;

const opacity = ['controls', 'opacity'];
const firstEffect = ['effects', '0', 'amount'];
const secondEffect = ['effects', '1', 'amount'];

const keyframedStatus: CanUpdateSequencePropStatusKeyframed = {
	status: 'keyframed',
	keyframeSyntax: 'expression',
	interpolationFunction: 'interpolate',
	keyframeDisplayOffsetAdjustment: null,
	keyframes: [10, 20, 30, 60].map((frame) => ({frame, value: frame})),
	easing: [{type: 'linear'}, {type: 'linear'}, {type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
};

const getProp = (auxiliaryKeys: string[]): Prop => {
	const [type, index, key] = auxiliaryKeys;
	return {
		nodePathInfo: makeNodePathInfo([]),
		effectIndex: type === 'effects' ? Number(index) : null,
		track: {keyframeDisplayOffset: 0, keyframePlaybackRate: 1},
		schema,
		key: type === 'effects' ? key : index,
		propStatus: keyframedStatus,
	};
};

const keyframe = (frame: number, auxiliaryKeys = opacity): Keyframe => ({
	type: 'keyframe',
	nodePathInfo: makeNodePathInfo(auxiliaryKeys),
	frame,
});

const easing = (
	fromFrame: number,
	toFrame: number,
	segmentIndex: number,
	auxiliaryKeys = opacity,
): EditorSelectionItem & {type: 'easing'} => ({
	type: 'easing',
	nodePathInfo: makeNodePathInfo(auxiliaryKeys),
	fromFrame,
	toFrame,
	segmentIndex,
});

const layer: EditorSelectionItem = {
	type: 'sequence',
	nodePathInfo: makeNodePathInfo([]),
};

const describeItem = (item: EditorSelectionItem) => {
	const path =
		'nodePathInfo' in item ? item.nodePathInfo.auxiliaryKeys.at(1) : '';
	const prefix = path === 'opacity' ? '' : `${path}:`;
	return item.type === 'keyframe'
		? `${prefix}${item.frame}`
		: item.type === 'easing'
			? `${prefix}${item.fromFrame}-${item.toFrame}`
			: item.type;
};

const describeProp = ({effectIndex, key}: Pick<Prop, 'effectIndex' | 'key'>) =>
	effectIndex === null ? key : `${key}#${effectIndex}`;

// A drag that a test does not release keeps its window listeners, and its
// Escape listener would cancel the drag of a later test.
const openDrags: (() => void)[] = [];

afterEach(() => {
	for (const cancel of openDrags.splice(0)) {
		cancel();
	}
});

const press = ({
	event,
	selection = [],
	...options
}: Partial<Omit<DragOptions, 'event'>> & {
	event?: Partial<DragOptions['event']>;
	selection?: readonly EditorSelectionItem[];
} = {}) => {
	const log: string[] = [];
	let selectedItems = selection;
	const cloned: unknown[] = [];
	const item = options.item ?? keyframe(20);
	const captureTarget = document.createElement('div');
	const cancel = startTimelineKeyframeDrag({
		event: {
			button: 0,
			pointerId: 7,
			clientX: 500,
			shiftKey: false,
			metaKey: false,
			ctrlKey: false,
			preventDefault: () => log.push('preventDefault'),
			stopPropagation: () => log.push('stopPropagation'),
			...event,
		},
		captureTarget,
		item,
		getSelectedItems: () => selectedItems,
		onSelect: ({mode}) => {
			log.push(`select ${mode}`);
			selectedItems = mode === 'replace' ? [item] : [...selectedItems, item];
		},
		getKeyframeProp: (target) => {
			log.push(`resolve ${describeItem(target)}`);
			return getProp(target.nodePathInfo.auxiliaryKeys);
		},
		timelineWidth: 1000,
		durationInFrames: 100,
		optimisticValues: {
			set: (options_) => {
				cloned.push(structuredClone(options_));
				const {value} = options_;
				log.push(
					`set ${describeProp(options_)} ${value.type === 'keyframed' ? value.status.keyframes.map(({frame}) => frame).join(',') : value.type}`,
				);
			},
			clear: () => log.push('clear'),
		},
		onDragStart: (keyframes) =>
			log.push(`start ${keyframes.map(describeItem).join(',')}`),
		onDragMove: (delta) => log.push(`move ${delta}`),
		onDragEnd: (end) => {
			log.push(
				`end${end.changes.map((change) => ` ${describeProp(change)} ${change.operation.moves.map(({fromFrame, toFrame}) => `${fromFrame}>${toFrame}`).join(',')}`).join(';')}`,
			);
			if (end.selectedItems !== null) {
				log.push(`selected ${end.selectedItems.map(describeItem).join(',')}`);
			}
		},
		...options,
	});
	if (cancel !== null) {
		openDrags.push(cancel);
	}

	const dispatch = (type: string, init: Partial<PointerEvent> = {}) =>
		window.dispatchEvent(
			Object.assign(new Event(type, {bubbles: true, cancelable: true}), {
				pointerId: 7,
				...init,
			}),
		);
	const moveBy = (deltaX: number) =>
		dispatch('pointermove', {buttons: 1, clientX: 500 + deltaX});

	return {
		cancel,
		cloned,
		moveBy,
		read: () => log.splice(0),
		release: () => dispatch('pointerup', {buttons: 0}),
	};
};

const handled = ['preventDefault', 'stopPropagation'];
const toggle = {metaKey: true};

// `dragged` are the keyframes that a drag by three frames moves.
test.each<{
	name: string;
	options: Parameters<typeof press>[0];
	onPress: string[];
	onClick: string[];
	/** After a drag that returned to the first frame. */
	onReturn: string[];
	dragged: number[];
}>([
	{
		name: 'a keyframe',
		options: {},
		onPress: [],
		onClick: ['select replace', 'end'],
		onReturn: ['select replace', 'end', 'clear'],
		dragged: [20],
	},
	{
		name: 'a keyframe next to a selected one',
		options: {selection: [keyframe(10)]},
		onPress: [],
		onClick: ['select replace', 'end'],
		onReturn: ['select replace', 'end', 'clear'],
		dragged: [20],
	},
	{
		name: 'one of two selected keyframes',
		options: {selection: [keyframe(10), keyframe(20)]},
		onPress: [],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [10, 20],
	},
	{
		name: 'a keyframe with Command',
		options: {event: toggle, selection: [keyframe(10)]},
		onPress: ['select toggle'],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [20],
	},
	{
		name: 'a keyframe with Ctrl',
		options: {event: {ctrlKey: true}},
		onPress: ['select toggle'],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [20],
	},
	{
		name: 'a keyframe with Shift and Command',
		options: {
			event: {shiftKey: true, metaKey: true},
			selection: [keyframe(10)],
		},
		onPress: ['select range'],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [20],
	},
	{
		name: 'a selected keyframe with Command',
		options: {event: toggle, selection: [keyframe(10), keyframe(20)]},
		onPress: ['select toggle'],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [20],
	},
	{
		name: 'a line',
		options: {item: easing(20, 30, 1)},
		onPress: ['select replace'],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [20, 30],
	},
	{
		name: 'a line next to a selected one',
		options: {item: easing(20, 30, 1), selection: [easing(10, 20, 0)]},
		onPress: ['select replace'],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [20, 30],
	},
	{
		name: 'a line while keyframes are selected',
		options: {
			item: easing(10, 20, 0),
			selection: [keyframe(10), keyframe(30)],
		},
		onPress: ['select replace'],
		onClick: ['end'],
		onReturn: ['end', 'clear'],
		dragged: [10, 30],
	},
	{
		name: 'a selected line',
		options: {item: easing(20, 30, 1), selection: [easing(20, 30, 1)]},
		onPress: [],
		onClick: ['select replace', 'end'],
		onReturn: ['end', 'clear'],
		dragged: [20, 30],
	},
	{
		name: 'one of two neighboring selected lines',
		options: {
			item: easing(10, 20, 0),
			selection: [easing(10, 20, 0), easing(20, 30, 1)],
		},
		onPress: [],
		onClick: ['select replace', 'end'],
		onReturn: ['end', 'clear'],
		dragged: [10, 20, 30],
	},
	{
		name: 'a selected line next to a selected keyframe',
		options: {
			item: easing(10, 20, 0),
			selection: [easing(10, 20, 0), keyframe(30)],
		},
		onPress: [],
		onClick: ['select replace', 'end'],
		onReturn: ['end', 'clear'],
		dragged: [30],
	},
	{
		name: 'a line with Command while a keyframe is selected',
		options: {
			event: toggle,
			item: easing(10, 20, 0),
			selection: [keyframe(60)],
		},
		onPress: [],
		onClick: ['select toggle', 'end'],
		onReturn: ['end', 'clear'],
		dragged: [10, 20],
	},
	{
		name: 'a line with Shift',
		options: {event: {shiftKey: true}, item: easing(10, 20, 0)},
		onPress: [],
		onClick: ['select range', 'end'],
		onReturn: ['end', 'clear'],
		dragged: [10, 20],
	},
])('press on $name', ({options, onPress, onClick, onReturn, dragged}) => {
	const click = press(options);
	expect(click.read()).toEqual([...handled, ...onPress]);
	click.moveBy(2);
	click.moveBy(-2);
	click.release();
	expect(click.read()).toEqual(onClick);

	const returned = press(options);
	returned.moveBy(30);
	returned.moveBy(0);
	returned.read();
	returned.release();
	expect(returned.read()).toEqual(onReturn);

	const drag = press(options);
	drag.read();
	drag.moveBy(30);
	const frames = [10, 20, 30, 60].map((frame) =>
		dragged.includes(frame) ? frame + 3 : frame,
	);
	expect(drag.read()).toEqual([
		...dragged.map((frame) => `resolve ${frame}`),
		`start ${dragged.join(',')}`,
		`set opacity ${frames.join(',')}`,
		'move 3',
	]);
	drag.release();
	expect(drag.read()[0]).toBe(
		`end opacity ${dragged.map((frame) => `${frame}>${frame + 3}`).join(',')}`,
	);
});

test('a press with another button is ignored', () => {
	const drag = press({event: {button: 2}});
	expect(drag.cancel).toBeNull();
	drag.moveBy(30);
	drag.release();
	expect(drag.read()).toEqual([]);
});

test.each<{
	name: string;
	item: KeyframeOrEasing;
	event?: Partial<DragOptions['event']>;
	selection: EditorSelectionItem[];
	selected: string;
}>([
	{
		name: 'several keyframes',
		item: keyframe(10),
		selection: [keyframe(10), keyframe(30)],
		selected: '13,33',
	},
	{
		name: 'keyframes, the lines next to them and other items',
		item: keyframe(20),
		selection: [easing(10, 20, 0), keyframe(20), easing(30, 60, 2), layer],
		selected: '10-23,23,30-60,sequence',
	},
	{
		name: 'a keyframe that is added to the selection with Command',
		item: keyframe(20),
		event: toggle,
		selection: [keyframe(10), easing(10, 20, 0)],
		selected: '10,10-23,23',
	},
	{
		name: 'a keyframe that is added to the selection with Shift',
		item: keyframe(20),
		event: {shiftKey: true},
		selection: [keyframe(10)],
		selected: '10,23',
	},
	{
		name: 'a keyframe that is dropped onto a selected one',
		item: keyframe(20),
		event: toggle,
		selection: [keyframe(23)],
		selected: '23',
	},
	{
		name: 'a keyframe, but not selected ones that do not exist,',
		item: keyframe(20),
		selection: [keyframe(45), keyframe(20), easing(30, 60, 2)],
		selected: '23,30-60',
	},
	{
		name: 'the line next to a keyframe that is not selected',
		item: keyframe(20),
		selection: [easing(10, 20, 0)],
		selected: '10-23',
	},
	{
		name: 'a line and a keyframe',
		item: easing(10, 20, 0),
		selection: [easing(10, 20, 0), keyframe(20)],
		selected: '10-23,23',
	},
	{
		name: 'a line and its neighbors',
		item: easing(20, 30, 1),
		selection: [easing(10, 20, 0), easing(20, 30, 1), easing(30, 60, 2)],
		selected: '13-23,23-33,33-63',
	},
	{
		name: 'a line that was not selected',
		item: easing(20, 30, 1),
		selection: [],
		selected: '23-33',
	},
])(
	'$name stay selected at the new frames',
	({item, event, selection, selected}) => {
		const drag = press({item, event, selection});
		drag.moveBy(30);
		drag.read();
		drag.release();
		expect(drag.read()[1]).toBe(`selected ${selected}`);
	},
);

test.each([
	{
		name: 'right',
		item: easing(10, 20, 0),
		deltaX: 250,
		selected: easing(35, 45, 1),
	},
	{
		name: 'left',
		item: easing(30, 60, 2),
		deltaX: -250,
		selected: easing(5, 35, 0),
	},
])(
	'a line that is dragged $name past a keyframe stays selected',
	({item, deltaX, selected}) => {
		const ends: TimelineKeyframeDragEnd[] = [];
		const drag = press({item, onDragEnd: (end) => ends.push(end)});
		drag.moveBy(deltaX);
		drag.release();
		expect(ends.map((end) => end.selectedItems)).toEqual([[selected]]);
	},
);

test.each([
	{name: 'a keyframe', item: keyframe(20), event: {}},
	{name: 'a line with Command', item: easing(20, 30, 1), event: toggle},
])('dragging $name keeps an unrelated selection', ({item, event}) => {
	const drag = press({item, event, selection: [keyframe(60)]});
	drag.moveBy(30);
	drag.read();
	drag.release();
	expect(drag.read()).toHaveLength(1);
});

test('selection keys of keyframes follow the frame', () => {
	expect(getEditorSelectionItemKey(keyframe(30))).not.toBe(
		getEditorSelectionItemKey(keyframe(60)),
	);
});

test('a prop and the same parameter of two effects move together and are cancelled together', () => {
	const selection = [
		keyframe(20, firstEffect),
		keyframe(20),
		keyframe(30, firstEffect),
		keyframe(20, secondEffect),
	];
	const drag = press({item: selection[0], selection});
	drag.moveBy(30);
	expect(drag.read().slice(handled.length + selection.length)).toEqual([
		'start 0:20,20,0:30,1:20',
		'set amount#0 10,23,33,60',
		'set opacity 10,23,30,60',
		'set amount#1 10,23,30,60',
		'move 3',
	]);
	const escape = new KeyboardEvent('keydown', {
		key: 'Escape',
		cancelable: true,
	});
	window.dispatchEvent(escape);
	expect(escape.defaultPrevented).toBe(true);
	expect(drag.read()).toEqual(['end', 'clear', 'clear', 'clear']);
	drag.moveBy(50);
	drag.release();
	expect(drag.read()).toEqual([]);

	const again = press({item: selection[0], selection});
	again.moveBy(30);
	again.read();
	again.release();
	expect(again.read()).toEqual([
		'end amount#0 20>23,30>33; opacity 20>23; amount#1 20>23',
		'selected 0:23,23,0:33,1:23',
	]);
});

test.each([
	{name: 'one to the first frame', frames: [10], deltaX: -200, delta: -10},
	{name: 'one to the last frame', frames: [60], deltaX: 2000, delta: 39},
	{name: 'two to the first frame', frames: [20, 60], deltaX: -300, delta: -20},
	{name: 'two to the last frame', frames: [20, 60], deltaX: 450, delta: 39},
])(
	'keyframes stop at the ends of the composition: $name',
	({frames, deltaX, delta}) => {
		const drag = press({
			item: keyframe(frames[0]),
			selection: frames.map((frame) => keyframe(frame)),
		});
		drag.moveBy(deltaX);
		expect(drag.read().at(-1)).toBe(`move ${delta}`);
		drag.moveBy(deltaX * 2);
		expect(drag.read()).toEqual([]);
		drag.release();
		expect(drag.read()).toEqual([
			`end opacity ${frames.map((frame) => `${frame}>${frame + delta}`).join(',')}`,
			`selected ${frames.map((frame) => frame + delta).join(',')}`,
		]);
	},
);

// The exact quotient is half a frame in these cases, so the order of the
// multiplication and the division decides which way it is rounded.
test.each([
	{timelineWidth: 1000, durationInFrames: 300, deltaX: 205, delta: 61},
	{timelineWidth: 1000, durationInFrames: 300, deltaX: 285, delta: 85},
	{timelineWidth: 1000, durationInFrames: 300, deltaX: -35, delta: -11},
	{timelineWidth: 800, durationInFrames: 100, deltaX: -28, delta: -4},
])(
	'$deltaX pixels are $delta frames if $durationInFrames frames are $timelineWidth pixels wide',
	({delta, deltaX, ...options}) => {
		const drag = press(options);
		drag.moveBy(deltaX);
		expect(drag.read().at(-1)).toBe(`move ${delta}`);
	},
);

test('keyframes of a layer that starts late can move before its first frame', () => {
	const drag = press({
		item: keyframe(30),
		selection: [keyframe(30)],
		getKeyframeProp: () => ({
			...getProp(opacity),
			track: {keyframeDisplayOffset: 20, keyframePlaybackRate: 1},
		}),
	});
	drag.moveBy(-300);
	drag.release();
	expect(drag.read().slice(-2)).toEqual(['end opacity 10>-20', 'selected 0']);
});

test('a move that cannot be applied removes the preview until the pointer moves on', () => {
	// The same keyframe is shown twice. The second copy runs at double speed.
	const copy = keyframe(20, ['controls', 'opacity', 'copy']);
	const options = {
		selection: [keyframe(20), copy],
		getKeyframeProp: (target: Keyframe): Prop => {
			const prop = getProp(opacity);
			return target === copy
				? {
						...prop,
						track: {keyframeDisplayOffset: 10, keyframePlaybackRate: 2},
					}
				: prop;
		},
	} satisfies Parameters<typeof press>[0];

	const refused = press(options);
	refused.moveBy(30);
	expect(refused.read()).toEqual([...handled, 'start 20,20', 'move 0']);
	refused.release();
	expect(refused.read()).toEqual(['end']);

	const drag = press(options);
	drag.moveBy(30);
	drag.moveBy(0);
	expect(drag.read().slice(-2)).toEqual(['set opacity 10,20,30,60', 'move 0']);
	drag.moveBy(30);
	expect(drag.read()).toEqual(['clear', 'move 0']);
	drag.moveBy(0);
	expect(drag.read()).toEqual(['set opacity 10,20,30,60', 'move 0']);
});

test.each<{name: string; getKeyframeProp: DragOptions['getKeyframeProp']}>([
	{name: 'its prop is unknown', getKeyframeProp: () => null},
	{
		name: 'its prop is not keyframed any more',
		getKeyframeProp: () => ({
			...getProp(opacity),
			propStatus: {
				status: 'static',
				codeValue: 1,
				keyframeDisplayOffsetAdjustment: null,
			},
		}),
	},
	{
		name: 'the source has no value for its prop',
		getKeyframeProp: () => ({...getProp(opacity), propStatus: null}),
	},
	{
		name: 'the source has no keyframe there',
		getKeyframeProp: () => ({
			...getProp(opacity),
			track: {keyframeDisplayOffset: 1, keyframePlaybackRate: 1},
		}),
	},
])('a keyframe cannot be dragged if $name', ({getKeyframeProp}) => {
	const drag = press({getKeyframeProp});
	drag.moveBy(30);
	expect(drag.read()).toEqual([...handled, 'end']);
	drag.release();
	expect(drag.read()).toEqual([]);
});

test('the pointer can be released by the window and by the application', () => {
	const drag = press({selection: [keyframe(20)]});
	drag.moveBy(30);
	drag.read();
	window.dispatchEvent(new Event('blur'));
	expect(drag.read()).toEqual(['end', 'clear']);

	const cancelled = press();
	cancelled.cancel?.();
	expect(cancelled.read()).toEqual([...handled, 'end']);
});

test('a timeline without a width does not move keyframes', () => {
	const drag = press({timelineWidth: 0});
	drag.moveBy(30);
	expect(drag.read().at(-1)).toBe('move 0');
	drag.release();
	expect(drag.read()).toEqual(['select replace', 'end', 'clear']);
});

test('previewed callback keyframes can be sent to an isolated preview', () => {
	const drag = press({
		getKeyframeProp: () => ({
			...getProp(opacity),
			propStatus: withKeyframeTiming(
				{...keyframedStatus, keyframeSyntax: 'frame-callback'},
				{
					callback: () => [
						{from: 0, end: 100, source: 0, rate: 1, clockSegment: 0},
					],
					expression: null,
				},
			),
		}),
	});
	drag.moveBy(30);
	expect(drag.cloned).toHaveLength(1);
	drag.release();
	expect(drag.read().at(-1)).toBe('end opacity 20>23');
});
