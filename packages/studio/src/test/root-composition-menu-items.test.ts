import {expect, test} from 'bun:test';
import {getRootCompositionMenuItems} from '../components/root-composition-menu-items';
import type {CompositionSortOrder} from '../state/folders';
import type {ModalState} from '../state/modals';

test('root composition menu creates compositions and folders at the root', () => {
	const selectedModals: (ModalState | null)[] = [];
	const {creationItems} = getRootCompositionMenuItems({
		connectionStatus: 'connected',
		readOnlyStudio: false,
		setSelectedModal: (modal) => {
			if (typeof modal === 'function') {
				selectedModals.push(modal(null));
				return;
			}

			selectedModals.push(modal);
		},
		compositionSortOrder: 'registration',
		setCompositionSortOrder: () => undefined,
	});

	const newComposition = creationItems.find(
		(item) => item.id === 'new-root-composition',
	);
	const newFolder = creationItems.find((item) => item.id === 'new-root-folder');

	if (newComposition?.type !== 'item' || newFolder?.type !== 'item') {
		throw new Error('Expected root creation menu items');
	}

	newComposition.onClick(newComposition.id, null);
	newFolder.onClick(newFolder.id, null);

	expect(selectedModals).toEqual([
		{
			type: 'new-comp',
			folderName: null,
			parentName: null,
			stack: null,
			canvasCapture: null,
			openTimeline: null,
		},
		{type: 'new-folder', parentName: null, stack: null},
	]);
});

test('root creation menu is disabled in read-only Studio', () => {
	const {creationItems} = getRootCompositionMenuItems({
		connectionStatus: 'connected',
		readOnlyStudio: true,
		setSelectedModal: () => undefined,
		compositionSortOrder: 'registration',
		setCompositionSortOrder: () => undefined,
	});

	expect(
		creationItems.every(
			(item) => item.type === 'item' && item.disabled === true,
		),
	).toBe(true);
});

test('root creation menu is disabled while the preview server is disconnected', () => {
	const {creationItems} = getRootCompositionMenuItems({
		connectionStatus: 'disconnected',
		readOnlyStudio: false,
		setSelectedModal: () => undefined,
		compositionSortOrder: 'registration',
		setCompositionSortOrder: () => undefined,
	});

	expect(
		creationItems.every(
			(item) => item.type === 'item' && item.disabled === true,
		),
	).toBe(true);
});

test('root composition menu switches the sort order and is usable read-only', () => {
	const sortOrders: CompositionSortOrder[] = [];
	const {allItems, sortItems} = getRootCompositionMenuItems({
		connectionStatus: 'disconnected',
		readOnlyStudio: true,
		setSelectedModal: () => undefined,
		compositionSortOrder: 'registration',
		setCompositionSortOrder: (sortOrder) => sortOrders.push(sortOrder),
	});

	expect(allItems.map((item) => item.id)).toEqual([
		'new-root-composition',
		'new-root-folder',
		'sort-compositions-divider',
		'sort-compositions-header',
		'sort-compositions-registration',
		'sort-compositions-alphabetical',
	]);

	for (const item of sortItems) {
		if (item.type !== 'item') {
			continue;
		}

		item.onClick(item.id, null);
	}

	expect(sortOrders).toEqual(['registration', 'alphabetical']);
});
