import {expect, test} from 'bun:test';
import {
	createEditorSelectionController,
	getEditorSelectionItemKey,
	type EditorSelectionItem,
	type SequenceNodePathInfo,
} from '../index';

const makeNodePathInfo = (
	id: string,
	auxiliaryKeys: string[] = [],
): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath: '/src/Composition.tsx',
		effectKeys: [],
		nodePath: ['sequence', id],
		sequenceKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys,
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

test('stores Studio-compatible heterogeneous multi-selection state', () => {
	const controller = createEditorSelectionController();
	let updates = 0;
	const unsubscribe = controller.subscribe(() => {
		updates++;
	});
	const sequences: EditorSelectionItem[] = ['intro', 'title', 'outro'].map(
		(id) => ({type: 'sequence', nodePathInfo: makeNodePathInfo(id)}),
	);
	const sequenceProperty: EditorSelectionItem = {
		type: 'sequence-prop',
		nodePathInfo: makeNodePathInfo('intro', ['controls', 'style.opacity']),
		key: 'style.opacity',
	};
	const effectProperty: EditorSelectionItem = {
		type: 'sequence-effect-prop',
		nodePathInfo: makeNodePathInfo('intro', ['effects', '0', 'radius']),
		i: 0,
		key: 'radius',
	};
	const keyframe: EditorSelectionItem = {
		type: 'keyframe',
		nodePathInfo: makeNodePathInfo('intro', ['controls', 'style.opacity']),
		frame: 0,
	};
	const easing: EditorSelectionItem = {
		type: 'easing',
		nodePathInfo: makeNodePathInfo('intro', ['controls', 'style.opacity']),
		fromFrame: 0,
		toFrame: 30,
		segmentIndex: 0,
	};

	controller.select({
		item: sequences[0],
		mode: 'replace',
		allSelectableItems: sequences,
	});
	controller.select({
		item: sequences[2],
		mode: 'range',
		allSelectableItems: sequences,
	});
	expect(controller.getSnapshot()).toEqual({
		selectedItems: sequences,
		anchor: sequences[0],
	});
	controller.select({
		item: sequenceProperty,
		mode: 'replace',
		allSelectableItems: [sequenceProperty, effectProperty],
	});
	controller.select({
		item: effectProperty,
		mode: 'toggle',
		allSelectableItems: [sequenceProperty, effectProperty],
	});

	expect(controller.getSnapshot()).toEqual({
		selectedItems: [sequenceProperty, effectProperty],
		anchor: effectProperty,
	});

	controller.setSelectedItems([keyframe, easing]);
	expect(controller.getSnapshot()).toEqual({
		selectedItems: [keyframe, easing],
		anchor: easing,
	});

	controller.clear();
	expect(controller.getSnapshot()).toEqual({
		selectedItems: [],
		anchor: null,
	});
	expect(updates).toBe(6);
	unsubscribe();
});

test('looped easing items with the same segmentIndex select independently', () => {
	const nodePathInfo = makeNodePathInfo('intro', ['controls', 'style.opacity']);
	const easing = (
		fromFrame: number,
		toFrame: number,
	): Extract<EditorSelectionItem, {type: 'easing'}> => ({
		type: 'easing',
		nodePathInfo,
		fromFrame,
		toFrame,
		segmentIndex: 0,
	});
	const items = [easing(5, 25), easing(35, 55), easing(65, 85)];

	expect(getEditorSelectionItemKey(items[0])).not.toBe(
		getEditorSelectionItemKey(items[1]),
	);
	expect(getEditorSelectionItemKey(items[1])).not.toBe(
		getEditorSelectionItemKey(items[2]),
	);

	const controller = createEditorSelectionController();
	controller.select({
		item: items[0],
		mode: 'replace',
		allSelectableItems: items,
	});
	controller.select({
		item: items[2],
		mode: 'range',
		allSelectableItems: items,
	});
	expect(controller.getSnapshot()).toEqual({
		selectedItems: items,
		anchor: items[0],
	});

	controller.select({
		item: items[1],
		mode: 'toggle',
		allSelectableItems: items,
	});
	expect(controller.getSnapshot()).toEqual({
		selectedItems: [items[0], items[2]],
		anchor: items[1],
	});

	controller.select({
		item: items[2],
		mode: 'replace',
		allSelectableItems: items,
	});
	expect(controller.getSnapshot()).toEqual({
		selectedItems: [items[2]],
		anchor: items[2],
	});
});
