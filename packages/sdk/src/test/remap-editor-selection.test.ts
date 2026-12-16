import {expect, test} from 'bun:test';
import type {SequenceNodePath} from 'remotion';
import {createEditorController} from '../editor-controller';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import type {EditorSelectionItem, EditorSelectionSnapshot} from '../selection';
import {remapEditorSelection} from '../sequence-node-path-remapping';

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

const edit = (moves: readonly Move[], absolutePath = file) => ({
	files: [
		{
			absolutePath,
			remappings: moves.map(([from, to]) => ({
				oldNodePath: toPath(from),
				newNodePath: toPath(to),
			})),
		},
	],
});

const cases: {
	readonly name: string;
	readonly selection: EditorSelectionSnapshot;
	readonly edits: ReturnType<typeof edit>[];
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
];

test.each(cases)('$name', ({selection, edits, expected}) => {
	const result = remapEditorSelection(selection, edits);
	if (expected === null) {
		expect(result).toBeNull();
	} else {
		expect(result).toEqual(expected);
	}
});

test('other fields and untouched items are kept', () => {
	const untouched = layer('z');
	const result = remapEditorSelection(
		select([prop('a'), untouched], prop('a')),
		[edit([['a', 'b']])],
	);

	expect(result).toEqual(select([prop('b'), untouched], prop('b')));
	expect(result?.selectedItems[1]).toBe(untouched);
});

test('every remapping is read once, however many items are selected', () => {
	const count = 200;
	let reads = 0;
	const remappings = Array.from({length: count}, (_, i) => ({
		get oldNodePath() {
			reads++;
			return ['body', String(i)];
		},
		newNodePath: ['body', String(i + 1)],
	}));
	const items = Array.from({length: count}, (_, i) => layer(String(i)));

	const result = remapEditorSelection(select(items, items[0]), [
		{files: [{absolutePath: file, remappings}]},
	]);

	expect(result?.selectedItems).toEqual(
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
