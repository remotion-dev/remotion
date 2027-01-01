import {expect, test} from 'bun:test';
import {
	startCanvasLayerDrag,
	type EditorOptimisticValue,
	type EditorSequencePropChange,
} from '../index';

type DragOptions = Parameters<typeof startCanvasLayerDrag>[0];
type Move = NonNullable<ReturnType<DragOptions['getMove']>>;

const getMove = (positions: Record<string, [number, number]>): Move => ({
	layers: Object.entries(positions).map(([name, [x, y]]) => ({
		nodePathInfo: {
			sequenceSubscriptionKey: {
				absolutePath: '/Comp.tsx',
				nodePath: [name],
				sequenceKeys: ['style.translate'],
				effectKeys: [],
				videoConfigValues: null,
			},
			auxiliaryKeys: [],
			index: 0,
			numberOfSequencesWithThisNodePath: 1,
			supportsEffects: true,
		},
		schema: {'style.translate': {type: 'translate', default: '0px 0px'}},
		x,
		y,
		z: null,
		source: {
			type: 'static' as const,
			value: `${x}px ${y}px`,
			defaultValue: '0px 0px',
			percentageBasis: null,
		},
	})),
	reasons: Object.keys(positions).map(() => null),
});

const getName = ({
	nodePathInfo,
}: Pick<EditorSequencePropChange, 'nodePathInfo'>) =>
	String(nodePathInfo.sequenceSubscriptionKey.nodePath[0]);

const getStaticValue = (value: EditorOptimisticValue) =>
	value.type === 'static' ? value.value : value.type;

// Presses the primary button at 500, 300 and logs every callback in its order.
const press = ({
	event,
	...options
}: Partial<Omit<DragOptions, 'event'>> & {
	event?: Partial<DragOptions['event']>;
} = {}) => {
	const log: string[] = [];
	const captureTarget = document.createElement('div');
	const pointerId = 7;
	const cancel = startCanvasLayerDrag({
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
		captureTarget,
		scale: 1,
		selected: true,
		insideSelection: false,
		canMove: true,
		modifierMoves: false,
		onSelect: ({mode}) => log.push(`select ${mode}`),
		getMove: (layers) => {
			log.push(`move ${layers}`);
			return getMove({A: [10, 20]});
		},
		snapping: null,
		optimisticValues: {
			set: ({value, ...layer}) =>
				log.push(`set ${getName(layer)} ${getStaticValue(value)}`),
			clear: (nodePathInfo) => log.push(`clear ${getName({nodePathInfo})}`),
		},
		onDragStart: () => log.push('start'),
		onDragEnd: ({changes, dragged}) =>
			log.push(
				`end ${dragged ? 'dragged' : 'clicked'}${changes.map((change) => ` ${getName(change)} ${change.value}`).join(',')}`,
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

	const pointer = {pointerId, shiftKey: false, metaKey: false, ctrlKey: false};
	return {
		cancel,
		captureTarget,
		dispatch,
		/** Returns the callbacks since the last call. */
		read: () => log.splice(0),
		moveBy: (
			deltaX: number,
			deltaY: number,
			init: Partial<PointerEvent> = {},
		) =>
			dispatch(window, 'pointermove', {
				...pointer,
				buttons: 1,
				clientX: 500 + deltaX,
				clientY: 300 + deltaY,
				...init,
			}),
		release: () => dispatch(window, 'pointerup', {...pointer, buttons: 0}),
	};
};

const handled = ['preventDefault', 'stopPropagation'];

test.each<{
	name: string;
	options: Parameters<typeof press>[0];
	onPress: string[];
	onRelease: string[] | null;
}>([
	{
		name: 'another button',
		options: {event: {button: 2}},
		onPress: [],
		onRelease: null,
	},
	{
		name: 'an unselected layer',
		options: {selected: false},
		onPress: [...handled, 'select replace', 'move pressed'],
		onRelease: ['end clicked'],
	},
	{
		name: 'a selected layer',
		options: {},
		onPress: [...handled, 'move selected'],
		onRelease: ['end clicked'],
	},
	{
		name: 'an unselected layer inside the selection',
		options: {selected: false, insideSelection: true},
		onPress: [...handled, 'move selected'],
		onRelease: ['end clicked', 'select replace'],
	},
	{
		name: 'a layer that cannot be moved, inside the selection',
		options: {selected: false, insideSelection: true, canMove: false},
		onPress: [...handled, 'move selected'],
		onRelease: ['end clicked', 'select replace'],
	},
	{
		name: 'an unselected layer that cannot be moved',
		options: {selected: false, canMove: false},
		onPress: [...handled, 'select replace'],
		onRelease: null,
	},
	{
		name: 'a selected layer that cannot be moved',
		options: {canMove: false},
		onPress: handled,
		onRelease: null,
	},
	{
		name: 'a layer inside a selection that does not move',
		options: {selected: false, insideSelection: true, getMove: () => null},
		onPress: [...handled, 'select replace'],
		onRelease: null,
	},
	{
		name: 'a selected layer of a selection that does not move',
		options: {getMove: () => null},
		onPress: handled,
		onRelease: null,
	},
	{
		name: 'Shift',
		options: {event: {shiftKey: true, ctrlKey: true}, insideSelection: true},
		onPress: [...handled, 'select range'],
		onRelease: null,
	},
	{
		name: 'Ctrl on a selected layer',
		options: {event: {ctrlKey: true}},
		onPress: [...handled, 'select toggle'],
		onRelease: null,
	},
	{
		name: 'Command on an unselected layer inside the selection',
		options: {event: {metaKey: true}, selected: false, insideSelection: true},
		onPress: [...handled, 'select toggle'],
		onRelease: null,
	},
	{
		name: 'a modifier that moves',
		options: {event: {ctrlKey: true}, modifierMoves: true},
		onPress: [...handled, 'move selected'],
		onRelease: ['end clicked'],
	},
])('a press selects and prepares the drag: $name', (testCase) => {
	const {cancel, read, release} = press(testCase.options);
	expect(read()).toEqual(testCase.onPress);
	expect(cancel === null).toBe(testCase.onRelease === null);
	release();
	expect(read()).toEqual(testCase.onRelease ?? []);
});

test('layers follow the pointer after a threshold on the screen and are reported once', () => {
	const {moveBy, read, release} = press({
		scale: 0.5,
		getMove: () => getMove({A: [10, 20], B: [0, 0]}),
	});
	read();
	moveBy(3, 2);
	expect(read()).toEqual([]);
	expect(moveBy(3, 4).defaultPrevented).toBe(true);
	expect(read()).toEqual(['start', 'set A 16px 28px', 'set B 6px 8px']);
	// Below the threshold again: the drag goes on.
	moveBy(1, 0);
	expect(read()).toEqual(['set A 12px 20px', 'set B 2px 0px']);
	release();
	expect(read()).toEqual(['end dragged A 12px 20px, B 2px 0px']);
	moveBy(50, 50);
	release();
	expect(read()).toEqual([]);
});

test('layers that return to the start are not reported, and their optimistic values are cleared', () => {
	const {moveBy, read, release} = press({
		selected: false,
		insideSelection: true,
	});
	moveBy(30, 0);
	moveBy(0, 0);
	read();
	release();
	expect(read()).toEqual(['clear A', 'end dragged']);
});

test('Shift locks the axis, also while the pointer rests', () => {
	const {dispatch, moveBy, read, release} = press();
	const key = (type: string, name: string) => {
		dispatch(window, type, {key: name});
		return read();
	};

	read();
	expect(key('keydown', 'Shift')).toEqual([]);
	expect(key('keyup', 'Shift')).toEqual([]);
	moveBy(30, 10);
	expect(read()).toEqual(['start', 'set A 40px 30px']);
	expect(key('keydown', 'a')).toEqual([]);
	expect(key('keydown', 'Shift')).toEqual(['set A 40px 20px']);
	expect(key('keydown', 'Shift')).toEqual([]);
	moveBy(10, 30, {shiftKey: true});
	expect(read()).toEqual(['set A 10px 50px']);
	expect(key('keyup', 'Shift')).toEqual(['set A 20px 50px']);
	release();
	expect(read()).toEqual(['end dragged A 20px 50px']);
	expect(key('keydown', 'Shift')).toEqual([]);
});

test('layers snap to the composition and to guides unless Command or Ctrl is held', () => {
	const snapPoints: string[][] = [];
	const outlines: string[] = [];
	const snapping = {
		compositionWidth: 1000,
		compositionHeight: 800,
		guides: [
			{orientation: 'horizontal' as const, position: 300, show: true},
			{orientation: 'vertical' as const, position: 260, show: false},
		],
		// 200 x 100 composition pixels at 100, 100
		getOutlines: (layers: 'pressed' | 'selected') => {
			outlines.push(layers);
			return [
				{
					points: [
						{x: 50, y: 50},
						{x: 150, y: 50},
						{x: 150, y: 100},
						{x: 50, y: 100},
					],
				},
			] as const;
		},
		onSnapPointsChange: (
			points: Parameters<
				NonNullable<DragOptions['snapping']>['onSnapPointsChange']
			>[0],
		) => snapPoints.push(points.map(({target}) => target.type)),
	};
	const drag = (options: Parameters<typeof press>[0] = {}) => {
		const pointer = press({scale: 0.5, snapping, ...options});
		pointer.read();
		return pointer;
	};

	const first = drag({selected: false});
	expect(outlines).toEqual(['pressed']);
	// The left edge is 8 screen pixels away, the upper edge 2.
	first.moveBy(-42, 102);
	expect(first.read()).toEqual(['start', 'set A -90px 220px']);
	expect(snapPoints).toEqual([['canvas-left', 'guide-horizontal']]);
	first.moveBy(-42, 102, {ctrlKey: true});
	first.moveBy(-42, 102, {metaKey: true});
	expect(first.read()).toEqual(['set A -74px 224px', 'set A -74px 224px']);
	expect(snapPoints.splice(0).slice(1)).toEqual([[], []]);
	// The locked axis does not snap.
	first.moveBy(-42, 102, {shiftKey: true});
	expect(first.read()).toEqual(['set A 10px 220px']);
	first.moveBy(-102, 42, {shiftKey: true});
	first.moveBy(-42, 40, {shiftKey: true});
	expect(first.read()).toEqual(['set A -194px 20px', 'set A -90px 20px']);
	first.release();
	expect(snapPoints.splice(0)).toEqual([
		['guide-horizontal'],
		[],
		['canvas-left'],
		[],
	]);

	// The modifier already moves the selection, so it does not stop snapping.
	const second = drag({event: {ctrlKey: true}, modifierMoves: true});
	expect(outlines).toEqual(['pressed', 'selected']);
	second.moveBy(-42, 0, {ctrlKey: true});
	expect(second.read()).toEqual(['start', 'set A -90px 20px']);
	second.release();
});

test.each<{
	name: string;
	interrupt: (pointer: ReturnType<typeof press>) => void;
}>([
	{name: 'the returned function', interrupt: ({cancel}) => cancel?.()},
	{
		name: 'Escape',
		interrupt: ({dispatch}) => {
			// The application must not clear the selection or close a menu.
			let stopped = false;
			const event = dispatch(window, 'keydown', {
				key: 'Escape',
				stopImmediatePropagation: () => {
					stopped = true;
				},
			});
			expect([event.defaultPrevented, stopped]).toEqual([true, true]);
		},
	},
	{name: 'blur', interrupt: ({dispatch}) => dispatch(window, 'blur')},
	{
		name: 'pointercancel',
		interrupt: ({dispatch}) =>
			dispatch(window, 'pointercancel', {pointerId: 7, buttons: 0}),
	},
	{
		name: 'lost capture while the button is held',
		interrupt: ({captureTarget, dispatch}) =>
			dispatch(captureTarget, 'lostpointercapture', {
				pointerId: 7,
				buttons: 1,
			}),
	},
	{
		name: 'a hidden tab',
		interrupt: ({dispatch}) => {
			Object.defineProperty(document, 'visibilityState', {
				configurable: true,
				value: 'hidden',
			});
			dispatch(document, 'visibilitychange');
			Reflect.deleteProperty(document, 'visibilityState');
		},
	},
])('a drag is cancelled: $name', ({interrupt}) => {
	const options = {selected: false, insideSelection: true};

	const pressed = press(options);
	pressed.read();
	interrupt(pressed);
	pressed.release();
	expect(pressed.read()).toEqual(['end clicked']);

	const dragged = press(options);
	dragged.moveBy(30, 0);
	dragged.read();
	interrupt(dragged);
	expect(dragged.read()).toEqual(['clear A', 'end dragged']);
	dragged.moveBy(60, 0);
	dragged.release();
	expect(dragged.read()).toEqual([]);

	expect(
		dragged.dispatch(window, 'keydown', {key: 'Escape'}).defaultPrevented,
	).toBe(false);
});
