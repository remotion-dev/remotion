import {afterAll, afterEach, beforeAll, expect, test} from 'bun:test';
import {act, cleanup, renderHook} from '@testing-library/react';
import type {RefObject} from 'react';
import type {
	_InternalTypes,
	InteractivitySchema,
	RuntimeValueStore,
	TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	createEditorHoverController,
	getCanvasSelectableOutlines,
	useCanvasOutlines,
	type CanvasOutlineLayoutTarget,
	type EditorLayer,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
} from '../index';
import {getEditorSequenceSelectionKey} from '../selection';
import {timelineSequenceNodePathToKey} from '../timeline-sequence-node-path-to-key';
import {makeNodePathInfo} from './layer-fixtures';

const makeRuntimeValueStore = (
	snapshot: Readonly<Record<string, unknown>>,
): RuntimeValueStore => ({
	getSnapshot: () => snapshot,
	subscribe: () => () => undefined,
});

const makeTimelineSequence = ({
	schema,
	id,
	overrideId,
	parentId = null,
	refForOutline,
	duration = 100,
	from = 0,
	premountDisplay = null,
	postmountDisplay = null,
	runtimeValues = {},
	showInTimeline = true,
	singleChildComponent,
}: {
	readonly schema: InteractivitySchema;
	readonly id: string;
	readonly overrideId: string;
	readonly parentId?: string | null;
	readonly refForOutline: RefObject<Element | null> | null;
	readonly duration?: number;
	readonly from?: number;
	readonly premountDisplay?: number | null;
	readonly postmountDisplay?: number | null;
	readonly runtimeValues?: Record<string, unknown>;
	readonly showInTimeline?: boolean;
	readonly singleChildComponent?: unknown;
}): TSequence =>
	({
		type: 'sequence',
		from,
		trimBefore: null,
		duration,
		id,
		displayName: id,
		documentationLink: null,
		parent: parentId,
		showInTimeline,
		timelineOrder: null,
		singleChildComponent,
		loopDisplay: undefined,
		getStack: () => null,
		premountDisplay,
		postmountDisplay,
		controls: {
			schema,
			runtimeValues: makeRuntimeValueStore(runtimeValues),
			videoConfigValues: null,
			overrideId,
			supportsEffects: true,
			componentIdentity: null,
			componentName: '<Sequence>',
		},
		marker: null,
		refForOutline,
		isInsideSeries: false,
		effects: [],
		effectRuntimeValues: null,
		sequencePlaybackRate: 1,
		playbackRateCurve: null,
		frozenFrame: null,
		startMediaFrom: 0,
	}) as TSequence;

const nodePath = (
	path: SequenceNodePathInfo['sequenceSubscriptionKey']['nodePath'],
) => makeNodePathInfo({nodePath: path});

test('nested layers come after their parents', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const refForOutline = {current: null};
	const parentNodePathInfo = nodePath(['body', 0]);
	const childNodePathInfo = nodePath(['body', 0, 'children', 0]);
	const outlines = getCanvasSelectableOutlines({
		frame: 0,
		layers: calculate({
			sequences: [
				makeTimelineSequence({
					schema,
					id: 'parent',
					overrideId: 'parent',
					refForOutline,
				}),
				makeTimelineSequence({
					schema,
					id: 'child',
					overrideId: 'child',
					parentId: 'parent',
					refForOutline,
				}),
			],
			overrideIdsToNodePaths: {
				parent: parentNodePathInfo.sequenceSubscriptionKey,
				child: childNodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		resolveSequenceNodePathInfo: null,
	});

	expect(outlines.map((outline) => outline.key)).toEqual([
		getEditorSequenceSelectionKey(parentNodePathInfo),
		getEditorSequenceSelectionKey(childNodePathInfo),
	]);
});

test('descendants of connected compositions get no outline', () => {
	const calculate = createTimelineCalculator();
	const ConnectedChild = () => null;
	const schema = {} satisfies InteractivitySchema;
	const refForOutline = {current: null};
	const connectedNodePathInfo = nodePath(['body', 0]);
	const childNodePathInfo = nodePath(['body', 0, 'children', 0]);
	const grandchildNodePathInfo = nodePath([
		'body',
		0,
		'children',
		0,
		'children',
		0,
	]);
	const siblingNodePathInfo = nodePath(['body', 1]);
	const connectedComposition = {
		componentFromProps: ConnectedChild,
	} as unknown as _InternalTypes['AnyComposition'];
	const outlines = getCanvasSelectableOutlines({
		frame: 0,
		layers: calculate({
			compositions: [connectedComposition],
			sequences: [
				makeTimelineSequence({
					schema,
					id: 'connected',
					overrideId: 'connected',
					refForOutline,
					singleChildComponent: ConnectedChild,
				}),
				makeTimelineSequence({
					schema,
					id: 'child',
					overrideId: 'child',
					parentId: 'connected',
					refForOutline,
				}),
				makeTimelineSequence({
					schema,
					id: 'grandchild',
					overrideId: 'grandchild',
					parentId: 'child',
					refForOutline,
				}),
				makeTimelineSequence({
					schema,
					id: 'sibling',
					overrideId: 'sibling',
					refForOutline,
				}),
			],
			overrideIdsToNodePaths: {
				connected: connectedNodePathInfo.sequenceSubscriptionKey,
				child: childNodePathInfo.sequenceSubscriptionKey,
				grandchild: grandchildNodePathInfo.sequenceSubscriptionKey,
				sibling: siblingNodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		resolveSequenceNodePathInfo: null,
	});

	expect(outlines.map((outline) => outline.key)).toEqual([
		getEditorSequenceSelectionKey(connectedNodePathInfo),
		getEditorSequenceSelectionKey(siblingNodePathInfo),
	]);
});

test('layers hidden from the timeline get no outline, their children do', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const refForOutline = {current: null};
	const hiddenNodePathInfo = nodePath(['body', 0]);
	const visibleNodePathInfo = nodePath(['body', 1]);
	const childNodePathInfo = nodePath(['body', 0, 'children', 0]);
	const outlines = getCanvasSelectableOutlines({
		frame: 0,
		layers: calculate({
			sequences: [
				makeTimelineSequence({
					schema,
					id: 'hidden',
					overrideId: 'hidden',
					refForOutline,
					showInTimeline: false,
				}),
				makeTimelineSequence({
					schema,
					id: 'visible',
					overrideId: 'visible',
					refForOutline,
				}),
				makeTimelineSequence({
					schema,
					id: 'child',
					overrideId: 'child',
					parentId: 'hidden',
					refForOutline,
				}),
			],
			overrideIdsToNodePaths: {
				hidden: hiddenNodePathInfo.sequenceSubscriptionKey,
				visible: visibleNodePathInfo.sequenceSubscriptionKey,
				child: childNodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		resolveSequenceNodePathInfo: null,
	});

	expect(outlines.map((outline) => outline.key).sort()).toEqual(
		[
			getEditorSequenceSelectionKey(visibleNodePathInfo),
			getEditorSequenceSelectionKey(childNodePathInfo),
		].sort(),
	);
});

test('premounted and postmounted layers get no outline at the frame', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const refForOutline = {current: null};
	const premountedNodePathInfo = nodePath(['body', 0]);
	const activeNodePathInfo = nodePath(['body', 1]);
	const postmountedNodePathInfo = nodePath(['body', 2]);
	const outlines = getCanvasSelectableOutlines({
		frame: 10,
		layers: calculate({
			sequences: [
				makeTimelineSequence({
					schema,
					id: 'premounted',
					overrideId: 'premounted',
					from: 20,
					duration: 10,
					premountDisplay: 10,
					refForOutline,
				}),
				makeTimelineSequence({
					schema,
					id: 'active',
					overrideId: 'active',
					from: 10,
					duration: 10,
					refForOutline,
				}),
				makeTimelineSequence({
					schema,
					id: 'postmounted',
					overrideId: 'postmounted',
					from: 0,
					duration: 10,
					postmountDisplay: 10,
					refForOutline,
				}),
			],
			overrideIdsToNodePaths: {
				premounted: premountedNodePathInfo.sequenceSubscriptionKey,
				active: activeNodePathInfo.sequenceSubscriptionKey,
				postmounted: postmountedNodePathInfo.sequenceSubscriptionKey,
			},
		}).tracks,
		resolveSequenceNodePathInfo: null,
	});

	expect(outlines.map((outline) => outline.key)).toEqual([
		getEditorSequenceSelectionKey(activeNodePathInfo),
	]);
});

test('a resolver gives the identity, layers without one or with auxiliary keys are left out', () => {
	const calculate = createTimelineCalculator();
	const schema = {} satisfies InteractivitySchema;
	const refForOutline = {current: null};
	const registered = nodePath(['body', 0]);
	const resolved = nodePath(['body', 7]);
	const {tracks} = calculate({
		sequences: [
			makeTimelineSequence({schema, id: 'a', overrideId: 'a', refForOutline}),
			makeTimelineSequence({schema, id: 'b', overrideId: 'b', refForOutline}),
			makeTimelineSequence({schema, id: 'c', overrideId: 'c', refForOutline}),
			makeTimelineSequence({
				schema,
				id: 'no-ref',
				overrideId: 'no-ref',
				refForOutline: null,
			}),
		],
		overrideIdsToNodePaths: {
			a: registered.sequenceSubscriptionKey,
		},
	});
	const outlines = getCanvasSelectableOutlines({
		layers: tracks,
		frame: null,
		resolveSequenceNodePathInfo: ({track}) => {
			if (track.sequence.id === 'a') {
				return resolved;
			}

			if (track.sequence.id === 'b') {
				return {...resolved, auxiliaryKeys: ['effect']};
			}

			return null;
		},
	});

	expect(
		outlines.map((outline) => [
			outline.key,
			outline.nodePathInfo,
			outline.registeredNodePathInfo,
		]),
	).toEqual([[getEditorSequenceSelectionKey(resolved), resolved, registered]]);
});

// happy-dom has no layout. Each layer element has a box by its id, in pixels
// of the content root.
const boxes: Record<string, [number, number, number, number]> = {};
const restoreLayout: (() => void)[] = [];

beforeAll(() => {
	restoreLayout.push(
		...(
			[
				[
					Element.prototype,
					'getBoundingClientRect',
					() => new DOMRect(0, 0, 1000, 1000),
				],
				[
					Element.prototype,
					'getBoxQuads',
					function (this: Element) {
						const [left, top, right, bottom] = boxes[this.id];
						return [
							{
								p1: {x: left, y: top},
								p2: {x: right, y: top},
								p3: {x: right, y: bottom},
								p4: {x: left, y: bottom},
							},
						];
					},
				],
				[HTMLElement.prototype, 'offsetWidth', 1000],
				[HTMLElement.prototype, 'offsetHeight', 1000],
			] as const
		).map(([prototype, key, value]) => {
			const original = Object.getOwnPropertyDescriptor(prototype, key);
			Object.defineProperty(prototype, key, {
				configurable: true,
				...(typeof value === 'function' ? {value} : {get: () => value}),
			});
			return () => {
				Reflect.deleteProperty(prototype, key);
				if (original) {
					Object.defineProperty(prototype, key, original);
				}
			};
		}),
	);
});

afterAll(() => {
	for (const restore of restoreLayout) {
		restore();
	}
});

afterEach(() => {
	cleanup();
	document.body.innerHTML = '';
});

type LayerSpec = {
	readonly id: string;
	readonly box: [number, number, number, number];
	readonly parent?: string;
	readonly from?: number;
	readonly duration?: number;
	readonly index?: number;
	readonly path?: SequenceNodePathInfo['sequenceSubscriptionKey']['nodePath'];
	readonly runtimeValues?: Record<string, unknown>;
};

const makeLayers = (specs: readonly LayerSpec[]) => {
	const contentRoot = document.createElement('div');
	document.body.appendChild(contentRoot);
	const layers = specs.map((spec, specIndex): EditorLayer => {
		const element = document.createElement('div');
		element.id = spec.id;
		boxes[spec.id] = spec.box;
		contentRoot.appendChild(element);
		const nodePathInfo: SequenceNodePathInfo = {
			...makeNodePathInfo({nodePath: spec.path ?? ['body', specIndex]}),
			index: spec.index ?? 0,
		};
		return {
			sequence: makeTimelineSequence({
				schema: {},
				id: spec.id,
				overrideId: spec.id,
				parentId: spec.parent ?? null,
				refForOutline: {current: element},
				from: spec.from ?? 0,
				duration: spec.duration ?? 100,
				runtimeValues: spec.runtimeValues ?? {},
			}),
			depth: spec.parent === undefined ? 0 : 1,
			nodePathInfo,
			keyframeDisplayOffset: 0,
			keyframePlaybackRate: 1,
			sequenceFrameOffset: 0,
			cascadedStart: 0,
			localStart: 0,
			parentVisibleStart: 0,
			parentVisibleEnd: null,
		} as EditorLayer;
	});
	const selectableOutlines = getCanvasSelectableOutlines({
		layers,
		frame: null,
		resolveSequenceNodePathInfo: null,
	});
	const keyOf = (id: string) =>
		selectableOutlines.find((outline) => outline.sequence.id === id)!.key;
	const select = (id: string): EditorSelectionItem => ({
		type: 'sequence',
		nodePathInfo: layers.find((layer) => layer.sequence.id === id)!
			.nodePathInfo!,
	});
	return {
		contentRoot,
		layers,
		selectableOutlines,
		sequences: layers.map(({sequence}) => sequence),
		keyOf,
		select,
	};
};

const withoutCrop = ({
	targets,
}: {
	readonly targets: readonly CanvasOutlineLayoutTarget[];
}) =>
	targets.map((target) => ({
		...target,
		crop: {left: 0, right: 0, top: 0, bottom: 0},
	}));

const corners = (outline: {
	readonly points: readonly {x: number; y: number}[];
}) => outline.points.map(({x, y}) => [x, y]);

test('only selected and timeline-hovered layers are measured until every layer is', () => {
	const {contentRoot, selectableOutlines, sequences, keyOf, select} =
		makeLayers([
			{id: 'Parent', box: [0, 0, 400, 400]},
			{id: 'Child', box: [10, 10, 50, 50], parent: 'Parent'},
			{id: 'Other', box: [500, 500, 600, 600]},
		]);
	const hoverController = createEditorHoverController();
	const {result, rerender} = renderHook(
		({
			selectedItems,
			measureAll,
		}: {
			selectedItems: readonly EditorSelectionItem[];
			measureAll: boolean;
		}) =>
			useCanvasOutlines({
				contentRoot,
				selectableOutlines,
				sequences,
				frame: 0,
				selectedItems,
				hoverController,
				measureAll,
				freezeOrder: false,
				clearStaleCanvasHover: true,
				runtimeValueLayers: 'active',
				getTargets: withoutCrop,
			}),
		{initialProps: {selectedItems: [select('Child')], measureAll: false}},
	);

	expect(result.current.outlines.map(({key}) => key)).toEqual([keyOf('Child')]);
	expect(corners(result.current.outlines[0])).toEqual([
		[10, 10],
		[50, 10],
		[50, 50],
		[10, 50],
	]);
	const child = result.current.targetsByKey.get(keyOf('Child'))!;
	expect([
		child.selected,
		child.containsSelection,
		child.showSelectedOutline,
	]).toEqual([true, true, true]);
	expect(result.current.outlinesByKey.get(keyOf('Child'))).toBe(
		result.current.outlines[0],
	);

	rerender({selectedItems: [], measureAll: true});
	// Back to front: the nested child is above its parent.
	const order = result.current.outlines.map(({key}) => key);
	expect([...order].sort()).toEqual(
		[keyOf('Parent'), keyOf('Child'), keyOf('Other')].sort(),
	);
	expect(order.indexOf(keyOf('Parent'))).toBeLessThan(
		order.indexOf(keyOf('Child')),
	);
	expect(
		result.current.targets.map(({showSelectedOutline}) => showSelectedOutline),
	).toEqual([false, false, false]);
});

test('a layer hovered in the timeline is measured and reported', () => {
	const {contentRoot, selectableOutlines, sequences, keyOf} = makeLayers([
		{id: 'Plain', box: [0, 0, 10, 10]},
		{id: 'Hovered', box: [20, 20, 30, 30]},
	]);
	const hoverController = createEditorHoverController();
	const hovered = selectableOutlines.find(({key}) => key === keyOf('Hovered'))!;
	const nodePathKey = timelineSequenceNodePathToKey(
		hovered.nodePathInfo.sequenceSubscriptionKey,
	);
	const {result} = renderHook(() =>
		useCanvasOutlines({
			contentRoot,
			selectableOutlines,
			sequences,
			frame: 0,
			selectedItems: [],
			hoverController,
			measureAll: false,
			freezeOrder: false,
			clearStaleCanvasHover: true,
			runtimeValueLayers: 'active',
			getTargets: withoutCrop,
		}),
	);
	expect(result.current.outlines).toEqual([]);

	act(() => {
		hoverController.setHoveredSequence({
			key: keyOf('Hovered'),
			nodePathKey,
			source: 'timeline',
		});
	});
	expect(result.current.outlines.map(({key}) => key)).toEqual([
		keyOf('Hovered'),
	]);
	expect(result.current.hoveredNodePathKey).toBe(nodePathKey);
});

test('a selected instance outside the frame does not outline its other instance', () => {
	const {contentRoot, selectableOutlines, sequences, select} = makeLayers([
		{
			id: 'First',
			box: [0, 0, 10, 10],
			from: 0,
			duration: 30,
			index: 0,
			path: ['body', 0],
		},
		{
			id: 'Second',
			box: [0, 0, 10, 10],
			from: 60,
			duration: 30,
			index: 1,
			path: ['body', 0],
		},
	]);
	const hoverController = createEditorHoverController();
	const {result, rerender} = renderHook(
		({frame}: {frame: number}) =>
			useCanvasOutlines({
				contentRoot,
				selectableOutlines,
				sequences,
				frame,
				selectedItems: [select('Second')],
				hoverController,
				measureAll: false,
				freezeOrder: false,
				clearStaleCanvasHover: true,
				runtimeValueLayers: 'active',
				getTargets: withoutCrop,
			}),
		{initialProps: {frame: 10}},
	);
	expect(result.current.targets).toEqual([]);
	expect(result.current.outlines).toEqual([]);

	rerender({frame: 70});
	expect(result.current.targets.map(({sequence}) => sequence.id)).toEqual([
		'Second',
	]);
	expect(result.current.outlines).toHaveLength(1);
});

test('the crop comes from the application, with the runtime values of the chosen layers', () => {
	const {contentRoot, selectableOutlines, sequences, keyOf, select, layers} =
		makeLayers([
			{
				id: 'Selected',
				box: [0, 0, 100, 100],
				runtimeValues: {cropLeft: 0.25},
			},
			{
				id: 'Hovered',
				box: [200, 0, 300, 100],
				runtimeValues: {cropLeft: 0.5},
			},
		]);
	const hoverController = createEditorHoverController();
	const calls: {
		keys: string[];
		values: unknown[];
		frame: number;
	}[] = [];
	const {result, rerender} = renderHook(
		({runtimeValueLayers}: {runtimeValueLayers: 'active' | 'selected'}) =>
			useCanvasOutlines({
				contentRoot,
				selectableOutlines,
				sequences,
				frame: 5,
				selectedItems: [select('Selected')],
				hoverController,
				measureAll: true,
				freezeOrder: false,
				clearStaleCanvasHover: true,
				runtimeValueLayers,
				getTargets: ({targets, runtimeValuesByStore, frame}) => {
					calls.push({
						keys: targets.map(({key}) => key),
						values: targets.map(({sequence}) =>
							runtimeValuesByStore.get(sequence.controls!.runtimeValues),
						),
						frame,
					});
					return targets.map((target) => {
						const values = runtimeValuesByStore.get(
							target.sequence.controls!.runtimeValues,
						);
						return {
							...target,
							crop: {
								left: (values?.cropLeft as number | undefined) ?? 0,
								right: 0,
								top: 0,
								bottom: 0,
							},
							label: target.sequence.id,
						};
					});
				},
			}),
		{initialProps: {runtimeValueLayers: 'selected' as 'active' | 'selected'}},
	);

	expect(calls.at(-1)).toEqual({
		keys: [keyOf('Selected'), keyOf('Hovered')],
		values: [{cropLeft: 0.25}, undefined],
		frame: 5,
	});
	const selectedOutline = result.current.outlinesByKey.get(keyOf('Selected'))!;
	expect(corners(selectedOutline)).toEqual([
		[25, 0],
		[100, 0],
		[100, 100],
		[25, 100],
	]);
	expect(selectedOutline.uncroppedPoints?.[0]).toEqual({x: 0, y: 0});
	expect(result.current.targetsByKey.get(keyOf('Hovered'))!.label).toBe(
		'Hovered',
	);

	rerender({runtimeValueLayers: 'active'});
	expect(calls.at(-1)!.values).toEqual([{cropLeft: 0.25}, {cropLeft: 0.5}]);
	expect(
		corners(result.current.outlinesByKey.get(keyOf('Hovered'))!)[0],
	).toEqual([250, 0]);
	expect(layers).toHaveLength(2);
});

test('the order is kept while it is frozen, and a canvas hover of a missing layer is cleared', () => {
	const {contentRoot, selectableOutlines, sequences, keyOf} = makeLayers([
		{id: 'Big', box: [0, 0, 400, 400]},
		{id: 'Small', box: [100, 100, 200, 200]},
	]);
	const hoverController = createEditorHoverController();
	hoverController.setHoveredSequence({
		key: 'not-a-layer',
		nodePathKey: 'not-a-layer',
		source: 'canvas',
	});
	const render = (clearStaleCanvasHover: boolean) =>
		renderHook(
			({freezeOrder, frame}: {freezeOrder: boolean; frame: number}) =>
				useCanvasOutlines({
					contentRoot,
					selectableOutlines,
					sequences,
					frame,
					selectedItems: [],
					hoverController,
					measureAll: true,
					freezeOrder,
					clearStaleCanvasHover,
					runtimeValueLayers: 'active',
					getTargets: withoutCrop,
				}),
			{initialProps: {freezeOrder: false, frame: 0}},
		);
	// Another reader of the outlines leaves the hover of the canvas alone.
	render(false).unmount();
	expect(hoverController.getSnapshot()?.key).toBe('not-a-layer');

	const {result, rerender} = render(true);
	expect(hoverController.getSnapshot()).toBe(null);
	// The smaller outline is above the larger one.
	expect(result.current.outlines.map(({key}) => key)).toEqual([
		keyOf('Big'),
		keyOf('Small'),
	]);

	boxes.Big = [100, 100, 150, 150];
	rerender({freezeOrder: true, frame: 1});
	expect(corners(result.current.outlines[0])[0]).toEqual([100, 100]);
	expect(result.current.outlines.map(({key}) => key)).toEqual([
		keyOf('Big'),
		keyOf('Small'),
	]);

	rerender({freezeOrder: false, frame: 2});
	expect(result.current.outlines.map(({key}) => key)).toEqual([
		keyOf('Small'),
		keyOf('Big'),
	]);
});
