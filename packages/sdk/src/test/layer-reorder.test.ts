import {expect, test} from 'bun:test';
import {Internals, type SequenceNodePath} from 'remotion';
import {
	getEditorSequenceActions,
	getEditorSequenceReorderInsertionIndex,
	getTimelineLayerReorderSources,
	getTimelineLayerReorderTarget,
	getTimelineLayerSiblingIndexes,
	getTimelineSeriesReorderSources,
	getTimelineSeriesReorderTarget,
	type EditorLayer,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
	type TimelineLayerReorderSources,
} from '../index';
import {areEditorSequenceNodesJsxSiblings} from '../sequence-jsx-siblings';
import {getEditorSequenceReorderSelection} from '../sequence-reorder';
import {makeLayer, makeNodePathInfo} from './layer-fixtures';

const child = (index: number, parent: SequenceNodePath = ['root']) => [
	...parent,
	'children',
	index,
	'openingElement',
];

const info = (
	nodePath: SequenceNodePath,
	options: {count?: number; absolutePath?: string} = {},
) => makeNodePathInfo({nodePath, ...options});

const sequenceItem = (
	nodePathInfo: SequenceNodePathInfo,
): Extract<EditorSelectionItem, {type: 'sequence'}> => ({
	type: 'sequence',
	nodePathInfo,
});

const keyOf = (nodePathInfo: SequenceNodePathInfo) =>
	Internals.makeSequencePropsSubscriptionKey(
		nodePathInfo.sequenceSubscriptionKey,
	);

const a = info(child(0));
const b = info(child(1));
const c = info(child(2));

test('getEditorSequenceActions() allows deleting, duplicating and reordering by the source of a layer', () => {
	const cases: [string, EditorLayer, [boolean, boolean, boolean]][] = [
		[
			'written once',
			makeLayer({id: 'a', nodePathInfo: info(child(0))}),
			[true, true, true],
		],
		[
			'rendered twice',
			makeLayer({id: 'a', nodePathInfo: info(child(0), {count: 2})}),
			[true, false, false],
		],
		[
			'not rendered yet',
			makeLayer({id: 'a', nodePathInfo: info(child(0), {count: 0})}),
			[true, true, false],
		],
		[
			'without a source',
			makeLayer({id: 'a', nodePathInfo: null}),
			[false, false, false],
		],
		[
			'without controls',
			makeLayer({id: 'a', nodePathInfo: info(child(0)), hasControls: false}),
			[false, false, true],
		],
	];
	for (const [name, track, [canDelete, canDuplicate, canReorder]] of cases) {
		const actions = getEditorSequenceActions({track, propStatuses: null});
		expect({
			name,
			canDelete: actions.canDelete,
			canDuplicate: actions.canDuplicate,
			canReorder: actions.canReorder,
		}).toEqual({name, canDelete, canDuplicate, canReorder});
	}
});

test('getEditorSequenceReorderSelection() moves the selected layers only if the dragged one is among them', () => {
	const cases: [string, EditorSelectionItem[], SequenceNodePathInfo[]][] = [
		['nothing selected', [], [a]],
		['only the dragged layer', [sequenceItem(a)], [a]],
		['others selected', [sequenceItem(b), sequenceItem(c)], [a]],
		[
			'dragged among them',
			[sequenceItem(c), sequenceItem(a), sequenceItem(b)],
			[c, a, b],
		],
		[
			'an effect is selected too',
			[
				sequenceItem(a),
				sequenceItem(b),
				{type: 'sequence-effect', nodePathInfo: b, i: 0},
			],
			[a],
		],
	];
	for (const [name, selectedItems, expected] of cases) {
		expect({
			name,
			result: getEditorSequenceReorderSelection({
				draggedItem: sequenceItem(a),
				selectedItems,
			}),
		}).toEqual({name, result: expected});
	}
});

test('getEditorSequenceReorderInsertionIndex() refuses drops that change nothing', () => {
	const cases: [number[], number, 'before' | 'after', number | null][] = [
		[[2], 0, 'before', 0],
		[[2], 0, 'after', 1],
		[[0], 2, 'after', 2],
		[[0], 2, 'before', 1],
		[[0], 1, 'before', null],
		[[1], 0, 'after', null],
		[[0, 1], 2, 'after', 1],
		[[0, 1], 2, 'before', null],
		[[0, 2], 1, 'after', 1],
		[[0, 2], 1, 'before', 0],
		[[3, 1], 0, 'before', 0],
		[[], 0, 'before', null],
		[[1], -1, 'before', null],
		[[-1], 1, 'before', null],
		[[1], 1, 'before', null],
		[[1, 1], 3, 'before', null],
	];
	for (const [sourceIndexes, targetIndex, position, expected] of cases) {
		expect({
			sourceIndexes,
			targetIndex,
			position,
			result: getEditorSequenceReorderInsertionIndex({
				sourceIndexes,
				targetIndex,
				position,
			}),
		}).toEqual({sourceIndexes, targetIndex, position, result: expected});
	}
});

test('areEditorSequenceNodesJsxSiblings() compares the JSX parents of two elements', () => {
	const key = (nodePath: SequenceNodePath, absolutePath = '/a.tsx') => ({
		absolutePath,
		nodePath,
	});
	const cases: [string, SequenceNodePath, SequenceNodePath, boolean][] = [
		['siblings', child(0), child(3), true],
		['itself', child(1), child(1), true],
		['parent and child', child(0), child(0, child(0).slice(0, -1)), false],
		['children of other parents', child(0, ['x']), child(1, ['y']), false],
		[
			'not an opening element',
			[...child(0).slice(0, -1), 'closingElement'],
			child(1),
			false,
		],
		[
			'not in children',
			['root', 'attributes', 0, 'openingElement'],
			['root', 'attributes', 1, 'openingElement'],
			false,
		],
		[
			'not at an index',
			['root', 'children', 'x', 'openingElement'],
			['root', 'children', 'x', 'openingElement'],
			false,
		],
	];
	for (const [name, source, target, expected] of cases) {
		expect({
			name,
			result: areEditorSequenceNodesJsxSiblings({
				source: key(source),
				target: key(target),
			}),
		}).toEqual({name, result: expected});
	}

	expect(
		areEditorSequenceNodesJsxSiblings({
			source: key(child(0)),
			target: key(child(1), '/b.tsx'),
		}),
	).toBe(false);
});

const twin = info(child(3), {count: 2});
const nested = info(child(0, child(4).slice(0, -1)));
const otherFile = info(child(5), {absolutePath: '/project/src/Other.tsx'});
const rows = [
	{track: makeLayer({id: 'a', nodePathInfo: a}), siblingIndex: 0},
	{track: makeLayer({id: 'b', nodePathInfo: b}), siblingIndex: 1},
	{track: makeLayer({id: 'c', nodePathInfo: c}), siblingIndex: 2},
	{track: makeLayer({id: 'twin', nodePathInfo: twin}), siblingIndex: 3},
	{
		track: makeLayer({id: 'parent', nodePathInfo: info(child(4))}),
		siblingIndex: 4,
	},
	{
		track: makeLayer({id: 'nested', nodePathInfo: nested, parent: 'parent'}),
		siblingIndex: 0,
	},
	{
		track: makeLayer({id: 'other-file', nodePathInfo: otherFile}),
		siblingIndex: 5,
	},
];

test('getTimelineLayerReorderSources() starts a drag of unique layers of one parent', () => {
	const sources = (
		dragged: SequenceNodePathInfo,
		selected: SequenceNodePathInfo[],
		parentId: string | null = null,
	) =>
		getTimelineLayerReorderSources({
			nodePathInfo: dragged,
			parentId,
			fileName: 'Comp.tsx',
			selectedItems: selected.map(sequenceItem),
			rows,
		});

	expect(sources(b, [])).toEqual({
		canReorder: true,
		sources: {
			fileName: 'Comp.tsx',
			sourceNodePaths: [b.sequenceSubscriptionKey],
			sourceNodePathKeys: [keyOf(b)],
			parentId: null,
			siblingIndexes: [1],
		},
		rows: [rows[1]],
	});
	expect(sources(a, [c, a])).toEqual({
		canReorder: true,
		sources: {
			fileName: 'Comp.tsx',
			sourceNodePaths: [c.sequenceSubscriptionKey, a.sequenceSubscriptionKey],
			sourceNodePathKeys: [keyOf(c), keyOf(a)],
			parentId: null,
			siblingIndexes: [2, 0],
		},
		rows: [rows[0], rows[2]],
	});
	expect(sources(a, [b, c]).canReorder).toBe(true);
	expect(sources(a, [a, twin])).toEqual({
		canReorder: false,
		reason: 'repeated',
	});
	expect(sources(a, [a, nested])).toEqual({
		canReorder: false,
		reason: 'not-sibling',
	});
	expect(sources(nested, [], 'parent').canReorder).toBe(true);
	expect(sources(a, [a, otherFile])).toEqual({
		canReorder: false,
		reason: 'not-sibling',
	});
	expect(sources(a, [a, info(child(9))])).toEqual({
		canReorder: false,
		reason: 'not-sibling',
	});
	expect(sources(a, [], 'parent')).toEqual({
		canReorder: false,
		reason: 'not-sibling',
	});
});

test('getTimelineLayerReorderTarget() refuses drops onto the moved layers, other parents and repeated layers', () => {
	const sources: TimelineLayerReorderSources = {
		fileName: 'Comp.tsx',
		sourceNodePaths: [a.sequenceSubscriptionKey],
		sourceNodePathKeys: [keyOf(a)],
		parentId: null,
		siblingIndexes: [0],
	};
	const target = (
		nodePathInfo: SequenceNodePathInfo | null,
		siblingIndex: number,
		position: 'before' | 'after',
		overrides: {parentId?: string | null; fileName?: string | null} = {},
	) =>
		getTimelineLayerReorderTarget({
			sources,
			nodePathInfo,
			parentId: overrides.parentId === undefined ? null : overrides.parentId,
			fileName:
				overrides.fileName === undefined ? 'Comp.tsx' : overrides.fileName,
			siblingIndex,
			position,
		});

	expect(target(c, 2, 'after')).toEqual({canDrop: true, position: 'after'});
	expect(target(c, 2, 'before')).toEqual({canDrop: true, position: 'before'});
	expect(target(b, 1, 'after')).toEqual({canDrop: true, position: 'after'});
	expect(target(b, 1, 'before')).toEqual({canDrop: false, reason: 'no-change'});
	expect(target(a, 0, 'after')).toEqual({canDrop: false, reason: 'is-source'});
	expect(target(twin, 3, 'after')).toEqual({
		canDrop: false,
		reason: 'repeated',
	});
	expect(target(nested, 0, 'after', {parentId: 'parent'})).toEqual({
		canDrop: false,
		reason: 'not-sibling',
	});
	expect(target(c, 2, 'after', {parentId: 'parent'})).toEqual({
		canDrop: false,
		reason: 'not-sibling',
	});
	expect(target(c, 2, 'after', {fileName: 'Other.tsx'})).toEqual({
		canDrop: false,
		reason: 'not-sibling',
	});
	expect(target(null, 2, 'after')).toEqual({
		canDrop: false,
		reason: 'not-linked-to-source',
	});
	expect(target(c, 2, 'after', {fileName: null})).toEqual({
		canDrop: false,
		reason: 'not-linked-to-source',
	});
});

const SERIES = 'dev.remotion.remotion.Series.Sequence';
const seriesPath = (index: number) => child(index, ['series']);
const s1 = info(seriesPath(0));
const s2 = info(seriesPath(1));
const s3 = info(seriesPath(2));
const seriesItems = (last: {durationInFrames: number; count?: number}) => [
	makeLayer({id: 'series', nodePathInfo: info(child(0))}),
	makeLayer({
		id: 's1',
		nodePathInfo: s1,
		parent: 'series',
		componentIdentity: SERIES,
	}),
	makeLayer({
		id: 's2',
		nodePathInfo: s2,
		parent: 'series',
		componentIdentity: SERIES,
	}),
	makeLayer({
		id: 's3',
		nodePathInfo: info(seriesPath(2), {count: last.count ?? 1}),
		parent: 'series',
		componentIdentity: SERIES,
		durationInFrames: last.durationInFrames,
	}),
	makeLayer({
		id: 'inside-s1',
		nodePathInfo: info(child(0, seriesPath(0).slice(0, -1))),
		parent: 's1',
	}),
];

test('getTimelineSeriesReorderSources() starts a drag of clips of one series', () => {
	const items = seriesItems({durationInFrames: 30});
	const sources = (draggedItemId: string, selected: SequenceNodePathInfo[]) =>
		getTimelineSeriesReorderSources({
			items,
			draggedItemId,
			selectedItems: selected.map(sequenceItem),
		});

	expect(sources('s2', [])).toEqual({
		canReorder: true,
		sources: {
			siblings: items.slice(1, 4),
			sourceInfos: [s2],
			sourceIndexes: [1],
			fileName: '/project/src/Comp.tsx',
		},
	});
	expect(sources('s1', [s3, s1])).toEqual({
		canReorder: true,
		sources: {
			siblings: items.slice(1, 4),
			sourceInfos: [s3, s1],
			sourceIndexes: [2, 0],
			fileName: '/project/src/Comp.tsx',
		},
	});
	expect(sources('series', [])).toEqual({
		canReorder: false,
		reason: 'not-series-sequence',
	});
	expect(sources('unknown', [])).toEqual({
		canReorder: false,
		reason: 'not-series-sequence',
	});
	expect(sources('s1', [s1, items[4].nodePathInfo!])).toEqual({
		canReorder: false,
		reason: 'not-sibling',
	});

	const repeatedItems = seriesItems({durationInFrames: 30, count: 2});
	expect(
		getTimelineSeriesReorderSources({
			items: repeatedItems,
			draggedItemId: 's3',
			selectedItems: [],
		}),
	).toEqual({canReorder: false, reason: 'repeated'});

	const unlinked = [
		makeLayer({
			id: 's1',
			nodePathInfo: null,
			parent: 'series',
			componentIdentity: SERIES,
		}),
	];
	expect(
		getTimelineSeriesReorderSources({
			items: unlinked,
			draggedItemId: 's1',
			selectedItems: [],
		}),
	).toEqual({canReorder: false, reason: 'not-series-sequence'});

	const otherFileClip = info(seriesPath(1), {
		absolutePath: '/project/src/Other.tsx',
	});
	const mixedFiles = [
		items[1],
		makeLayer({
			id: 's2',
			nodePathInfo: otherFileClip,
			parent: 'series',
			componentIdentity: SERIES,
		}),
	];
	expect(
		getTimelineSeriesReorderSources({
			items: mixedFiles,
			draggedItemId: 's1',
			selectedItems: [sequenceItem(s1), sequenceItem(otherFileClip)],
		}),
	).toEqual({canReorder: false, reason: 'not-sibling'});
});

test('getTimelineLayerSiblingIndexes() counts each layer among the layers of its parent', () => {
	const layers = [
		makeLayer({id: 'root-a', nodePathInfo: null}),
		makeLayer({id: 'child-a', nodePathInfo: null, parent: 'root-a'}),
		makeLayer({id: 'root-b', nodePathInfo: null}),
		makeLayer({id: 'child-b', nodePathInfo: null, parent: 'root-a'}),
		makeLayer({id: 'grandchild', nodePathInfo: null, parent: 'child-b'}),
		makeLayer({id: 'root-c', nodePathInfo: null}),
	];
	expect(getTimelineLayerSiblingIndexes({layers})).toEqual([0, 0, 1, 1, 0, 2]);
	expect(getTimelineLayerSiblingIndexes({layers: []})).toEqual([]);
});

test('getTimelineSeriesReorderTarget() keeps a clip without an end last', () => {
	const drop = (
		items: EditorLayer[],
		draggedItemId: string,
		selected: SequenceNodePathInfo[],
		seamIndex: number,
	) => {
		const result = getTimelineSeriesReorderSources({
			items,
			draggedItemId,
			selectedItems: selected.map(sequenceItem),
		});
		if (!result.canReorder) {
			throw new Error('Expected the drag to start');
		}

		const target = getTimelineSeriesReorderTarget({
			sources: result.sources,
			seamIndex,
		});
		return target.canDrop
			? {
					canDrop: true,
					item: target.item?.sequence.id ?? null,
					position: target.position,
					changesOrder: target.changesOrder,
				}
			: target;
	};

	const finite = seriesItems({durationInFrames: 30});
	const infinite = seriesItems({durationInFrames: Infinity});
	expect(drop(finite, 's1', [], 2)).toEqual({
		canDrop: true,
		item: 's3',
		position: 'before',
		changesOrder: true,
	});
	expect(drop(finite, 's1', [], 3)).toEqual({
		canDrop: true,
		item: 's3',
		position: 'after',
		changesOrder: true,
	});
	expect(drop(finite, 's1', [], 0)).toEqual({
		canDrop: true,
		item: 's2',
		position: 'before',
		changesOrder: false,
	});
	expect(drop(finite, 's1', [], 1)).toEqual({
		canDrop: true,
		item: 's2',
		position: 'before',
		changesOrder: false,
	});
	expect(drop(finite, 's3', [s1, s3], 1)).toEqual({
		canDrop: true,
		item: 's2',
		position: 'before',
		changesOrder: true,
	});
	expect(drop(infinite, 's1', [], 2)).toEqual({
		canDrop: true,
		item: 's3',
		position: 'before',
		changesOrder: true,
	});
	expect(drop(infinite, 's1', [], 3)).toEqual({
		canDrop: false,
		reason: 'infinite-duration',
	});
	expect(drop(infinite, 's3', [], 0)).toEqual({
		canDrop: false,
		reason: 'infinite-duration',
	});
	expect(drop(infinite, 's3', [], 2)).toEqual({
		canDrop: true,
		item: 's2',
		position: 'after',
		changesOrder: false,
	});

	const repeatedLast = seriesItems({durationInFrames: 30, count: 2});
	expect(drop(repeatedLast, 's1', [], 2)).toEqual({
		canDrop: false,
		reason: 'repeated',
	});
	expect(drop(repeatedLast, 's1', [], 1)).toEqual({
		canDrop: true,
		item: 's2',
		position: 'before',
		changesOrder: false,
	});

	const notSibling = [
		finite[1],
		makeLayer({
			id: 's2',
			nodePathInfo: info(child(1, ['elsewhere'])),
			parent: 'series',
			componentIdentity: SERIES,
		}),
	];
	expect(drop(notSibling, 's1', [], 2)).toEqual({
		canDrop: false,
		reason: 'not-sibling',
	});

	const unlinkedNeighbour = [
		finite[1],
		makeLayer({
			id: 's2',
			nodePathInfo: null,
			parent: 'series',
			componentIdentity: SERIES,
		}),
	];
	expect(drop(unlinkedNeighbour, 's1', [], 2)).toEqual({
		canDrop: false,
		reason: 'not-linked-to-source',
	});
});
