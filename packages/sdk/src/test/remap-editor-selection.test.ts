import {expect, test} from 'bun:test';
import type {
	DragOverrideValue,
	SequenceNodePath,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {getEditorControllerInternals} from '../editor-controller';
import {
	createEditorController,
	remapEditorSelection,
	type EditorSelectionItem,
	type EditorSelectionSnapshot,
	type EditorSequenceNodePathRemapping,
	type SequenceNodePathInfo,
} from '../index';

const file = '/src/Composition.tsx';
const otherFile = '/src/Other.tsx';

const info = (id: string, absolutePath: string): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath,
		nodePath: ['body', id],
		sequenceKeys: ['style.scale'],
		effectKeys: [['blur']],
		videoConfigValues: null,
	},
	auxiliaryKeys: [],
	index: 1,
	numberOfSequencesWithThisNodePath: 2,
	supportsEffects: true,
});

const layer = (id: string, absolutePath = file): EditorSelectionItem => ({
	type: 'sequence',
	nodePathInfo: info(id, absolutePath),
});

const prop = (id: string): EditorSelectionItem => ({
	type: 'sequence-prop',
	nodePathInfo: info(id, file),
	key: 'opacity',
});

const guide: EditorSelectionItem = {type: 'guide', guideId: 'guide'};

const select = (
	selectedItems: EditorSelectionItem[],
	anchor: EditorSelectionItem | null = null,
): EditorSelectionSnapshot => ({selectedItems, anchor});

type Move = readonly [from: string | null, to: string | null];

const toPath = (id: string | null): SequenceNodePath | null =>
	id === null ? null : ['body', id];

const edit = (
	moves: readonly Move[],
	filePath = file,
): {nodePathRemappings: EditorSequenceNodePathRemapping[]} => ({
	nodePathRemappings: moves.map(([from, to]) => ({
		filePath,
		oldNodePath: toPath(from),
		newNodePath: toPath(to),
	})),
});

const cases: {
	readonly name: string;
	readonly selection: EditorSelectionSnapshot;
	readonly edits: ReturnType<typeof edit>[];
	/** `null`: the function returns the selection that was passed. */
	readonly expected: EditorSelectionSnapshot | null;
}[] = [
	{
		name: 'selected layers and the anchor follow their nodes',
		selection: select([layer('a'), layer('b')], layer('a')),
		edits: [
			edit([
				['a', 'b'],
				['b', 'c'],
			]),
		],
		expected: select([layer('b'), layer('c')], layer('b')),
	},
	{
		name: 'the anchor can move without a selected item',
		selection: select([layer('a')], layer('b')),
		edits: [edit([['b', 'c']])],
		expected: select([layer('a')], layer('c')),
	},
	{
		name: 'a removed node leaves the selection and the anchor',
		selection: select([layer('a'), layer('b')], layer('a')),
		edits: [edit([['a', null]])],
		expected: select([layer('b')], null),
	},
	{
		name: 'edits apply in order, the remappings of one edit do not chain',
		selection: select([layer('a')]),
		edits: [
			edit([
				['b', 'c'],
				['a', 'b'],
			]),
			edit([
				['a', 'x'],
				['b', 'd'],
			]),
		],
		expected: select([layer('d')]),
	},
	{
		name: 'a removed node does not come back in a later edit',
		selection: select([layer('a')]),
		edits: [edit([['a', null]]), edit([['a', 'b']])],
		expected: select([]),
	},
	{
		name: 'a new node at the path of a removed node is not selected',
		selection: select([layer('a'), layer('b')], layer('a')),
		edits: [edit([['a', null]]), edit([[null, 'a']])],
		expected: select([layer('b')], null),
	},
	{
		name: 'a node that moved to the path of a removed node is not selected',
		selection: select([layer('a')]),
		edits: [
			edit([
				['a', null],
				['b', 'a'],
			]),
		],
		expected: select([]),
	},
	{
		name: 'the first of two entries for one path wins',
		selection: select([layer('b'), layer('a')]),
		edits: [
			edit([
				['a', 'first'],
				['a', 'second'],
				['b', 'c'],
			]),
		],
		expected: select([layer('c'), layer('first')]),
	},
	{
		name: 'a guide stays next to a layer that moves',
		selection: select([guide, layer('a')], guide),
		edits: [edit([['a', 'b']])],
		expected: select([guide, layer('b')], guide),
	},
	{
		name: 'a guide alone is not affected',
		selection: select([guide], guide),
		edits: [edit([['a', 'b']])],
		expected: null,
	},
	{
		name: 'only the edited file is affected',
		selection: select([layer('a'), layer('a', otherFile)]),
		edits: [edit([['a', 'b']], otherFile)],
		expected: select([layer('a'), layer('b', otherFile)]),
	},
	{
		name: 'one edit can list several files',
		selection: select([layer('b'), layer('a'), layer('a', otherFile)]),
		edits: [
			{
				nodePathRemappings: [
					...edit([['a', 'b']]).nodePathRemappings,
					...edit([['a', 'c']], otherFile).nodePathRemappings,
					...edit([['b', 'd']]).nodePathRemappings,
				],
			},
		],
		expected: select([layer('d'), layer('b'), layer('c', otherFile)]),
	},
	{
		name: 'an edit of another file changes nothing',
		selection: select([layer('a')], layer('a')),
		edits: [edit([['a', 'b']], otherFile)],
		expected: null,
	},
	{
		name: 'an insertion changes nothing',
		selection: select([layer('a')]),
		edits: [edit([[null, 'a']])],
		expected: null,
	},
	{
		name: 'without edits nothing changes',
		selection: select([layer('a')], layer('a')),
		edits: [],
		expected: null,
	},
];

test.each(cases)('$name', ({selection, edits, expected}) => {
	const result = remapEditorSelection({selection, edits});
	if (expected === null) {
		expect(result).toBe(selection);
	} else {
		expect(result).toEqual(expected);
	}

	expect(
		remapEditorSelection({
			selection: structuredClone(selection),
			edits: structuredClone(edits),
		}),
	).toEqual(structuredClone(result));
});

test('other fields and untouched items are kept', () => {
	const untouched = layer('z');
	const result = remapEditorSelection({
		selection: select([prop('a'), untouched], prop('a')),
		edits: [edit([['a', 'b']])],
	});

	expect(result).toEqual(select([prop('b'), untouched], prop('b')));
	expect(result.selectedItems[1]).toBe(untouched);
});

test('an item that is listed with an unchanged path is replaced by an equal one', () => {
	const selection = select([layer('a'), layer('b')], layer('b'));
	const result = remapEditorSelection({
		selection,
		edits: [edit([['a', 'a']])],
	});

	expect(result).toEqual(selection);
	expect(result.selectedItems[0]).not.toBe(selection.selectedItems[0]);
	expect(result.selectedItems[1]).toBe(selection.selectedItems[1]);
});

test('every remapping is read once, however many items are selected', () => {
	const count = 200;
	let reads = 0;
	const nodePathRemappings = Array.from({length: count}, (_, i) => ({
		filePath: file,
		get oldNodePath() {
			reads++;
			return ['body', String(i)];
		},
		newNodePath: ['body', String(i + 1)],
	}));
	const items = Array.from({length: count}, (_, i) => layer(String(i)));

	const result = remapEditorSelection({
		selection: select(items, items[0]),
		edits: [{nodePathRemappings}],
	});

	expect(result.selectedItems).toEqual(
		items.map((_, i) => layer(String(i + 1))),
	);
	// One read to skip insertions and one to build the key.
	expect(reads).toBe(count * 2);
});

test('the controller applies an edit of several files and reports a listed node with the same path', () => {
	const {selection, remapSequenceNodePaths} = createEditorController();
	selection.setSelectedItems([layer('b'), layer('a'), layer('a', otherFile)]);
	const snapshots: EditorSelectionSnapshot[] = [];
	selection.subscribe(() => snapshots.push(selection.getSnapshot()));
	const move = (filePath: string, from: string, to: string) => ({
		filePath,
		oldNodePath: toPath(from),
		newNodePath: toPath(to),
	});

	remapSequenceNodePaths([
		move(file, 'a', 'b'),
		move(otherFile, 'a', 'c'),
		move(file, 'b', 'd'),
	]);
	const moved = select(
		[layer('d'), layer('b'), layer('c', otherFile)],
		layer('c', otherFile),
	);
	expect(snapshots).toEqual([moved]);

	remapSequenceNodePaths([move(file, 'b', 'b')]);
	expect(snapshots).toEqual([moved, moved]);
	expect(snapshots[1].selectedItems[1]).not.toBe(snapshots[0].selectedItems[1]);

	remapSequenceNodePaths([move(file, 'z', 'y')]);
	expect(snapshots).toHaveLength(2);
});

const createPreviewedController = () => {
	const controller = createEditorController();
	type Setters = Parameters<
		ReturnType<typeof getEditorControllerInternals>['setVisualModeSetters']
	>[0];
	type Fields = Readonly<Record<string, DragOverrideValue>>;
	let shown: Record<string, Fields> = {};
	const getKey = (nodePath: SequencePropsSubscriptionKey, effect: string) =>
		`${String(nodePath.nodePath[1])}${effect}`;
	const update = (
		updates: readonly {
			nodePath: SequencePropsSubscriptionKey;
			effectIndex?: number;
			update: (current: Fields) => Fields;
		}[],
	) => {
		const next = {...shown};
		for (const {nodePath, effectIndex, update: apply} of updates) {
			const key = getKey(
				nodePath,
				effectIndex === undefined ? '' : `.effects.${effectIndex}`,
			);
			const updated = apply(next[key] ?? {});
			if (Object.keys(updated).length > 0) {
				next[key] = updated;
			} else {
				delete next[key];
			}
		}

		shown = next;
	};

	getEditorControllerInternals(controller).setVisualModeSetters({
		setDragOverrides: (nodePath, key, override) =>
			update([
				{nodePath, update: (current) => ({...current, [key]: override})},
			]),
		setEffectDragOverrides: (nodePath, effectIndex, key, override) =>
			update([
				{
					nodePath,
					effectIndex,
					update: (current) => ({...current, [key]: override}),
				},
			]),
		updateDragOverridesBatch: update,
		updateEffectDragOverridesBatch: update,
		clearDragOverrides: (nodePath) => update([{nodePath, update: () => ({})}]),
		clearEffectDragOverrides: (nodePath, effectIndex) =>
			update([{nodePath, effectIndex, update: () => ({})}]),
	} as Partial<NonNullable<Setters>> as NonNullable<Setters>);
	return {controller, getShown: () => shown};
};

const optimisticValue = (id: string) => Internals.makeStaticDragOverride(id);

const moveNode = (from: string | null, to: string | null) => ({
	filePath: file,
	oldNodePath: toPath(from),
	newNodePath: toPath(to),
});

test('the controller moves optimistic values with their node and drops those of removed nodes', () => {
	const {controller, getShown} = createPreviewedController();
	controller.setSequenceNodePaths({
		a: info('a', file).sequenceSubscriptionKey,
		b: info('b', file).sequenceSubscriptionKey,
		c: info('c', file).sequenceSubscriptionKey,
	});
	const value = optimisticValue;
	controller.optimisticValues.set({
		nodePathInfo: info('a', file),
		effectIndex: null,
		key: 'style.opacity',
		value: value('a'),
	});
	controller.optimisticValues.set({
		nodePathInfo: info('a', file),
		effectIndex: 0,
		key: 'radius',
		value: value('a blur'),
	});
	controller.optimisticValues.set({
		nodePathInfo: info('b', file),
		effectIndex: null,
		key: 'style.opacity',
		value: value('b'),
	});
	controller.optimisticValues.set({
		nodePathInfo: info('c', file),
		effectIndex: null,
		key: 'style.opacity',
		value: value('c'),
	});
	controller.remapSequenceNodePaths([
		moveNode('a', 'b'),
		moveNode('b', 'a'),
		moveNode('c', null),
	]);
	expect(getShown()).toEqual({
		a: {'style.opacity': value('b')},
		b: {'style.opacity': value('a')},
		'b.effects.0': {radius: value('a blur')},
	});

	controller.optimisticValues.clear(info('b', file));
	expect(getShown()).toEqual({a: {'style.opacity': value('b')}});
});

test('an optimistic value follows its node through two inserts above it', () => {
	const {controller, getShown} = createPreviewedController();
	controller.setSequenceNodePaths({
		first: info('0', file).sequenceSubscriptionKey,
		last: info('1', file).sequenceSubscriptionKey,
	});
	controller.optimisticValues.set({
		nodePathInfo: info('1', file),
		effectIndex: null,
		key: 'style.opacity',
		value: optimisticValue('last'),
	});
	controller.optimisticValues.set({
		nodePathInfo: info('1', file),
		effectIndex: 0,
		key: 'radius',
		value: optimisticValue('last blur'),
	});

	controller.remapSequenceNodePaths([moveNode(null, '1'), moveNode('1', '2')]);
	controller.remapSequenceNodePaths([
		moveNode(null, '1'),
		moveNode('1', '2'),
		moveNode('2', '3'),
	]);
	expect(getShown()).toEqual({
		'3': {'style.opacity': optimisticValue('last')},
		'3.effects.0': {radius: optimisticValue('last blur')},
	});

	controller.optimisticValues.clear(info('3', file));
	expect(getShown()).toEqual({});
});
