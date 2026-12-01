import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {useSyncExternalStore} from './use-sync-external-store';

export type CanvasSelectionItem =
	| {
			readonly type: 'sequence';
			readonly nodePathInfo: SequenceNodePathInfo;
	  }
	| {
			readonly type: 'sequence-prop';
			readonly nodePathInfo: SequenceNodePathInfo;
			readonly key: string;
	  }
	| {
			readonly type: 'sequence-all-effects';
			readonly nodePathInfo: SequenceNodePathInfo;
	  }
	| {
			readonly type: 'sequence-effect';
			readonly nodePathInfo: SequenceNodePathInfo;
			readonly i: number;
	  }
	| {
			readonly type: 'sequence-effect-prop';
			readonly nodePathInfo: SequenceNodePathInfo;
			readonly i: number;
			readonly key: string;
	  }
	| {
			readonly type: 'keyframe';
			readonly nodePathInfo: SequenceNodePathInfo;
			readonly frame: number;
	  }
	| {
			readonly type: 'easing';
			readonly nodePathInfo: SequenceNodePathInfo;
			readonly fromFrame: number;
			readonly toFrame: number;
			readonly segmentIndex: number;
	  };

type SelectionSnapshot<Item> = {
	readonly selectedItems: readonly Item[];
	readonly anchor: Item | null;
};

export type CanvasSelectionSnapshot = SelectionSnapshot<CanvasSelectionItem>;

export type CanvasSelectionInteraction = {
	readonly shiftKey: boolean;
	readonly toggleKey: boolean;
};

export const EMPTY_CANVAS_SELECTION: CanvasSelectionSnapshot = {
	selectedItems: [],
	anchor: null,
};

const getCanvasNodePathInfoKey = (info: SequenceNodePathInfo): string =>
	[
		`${info.sequenceSubscriptionKey.absolutePath}:${JSON.stringify(
			info.sequenceSubscriptionKey.nodePath,
		)}:${info.sequenceSubscriptionKey.sequenceKeys.join('\0')}`,
		info.auxiliaryKeys.join('.'),
		info.index,
	].join('.');

export const getCanvasSequenceSelectionKey = (
	nodePathInfo: SequenceNodePathInfo,
): string => getCanvasNodePathInfoKey({...nodePathInfo, auxiliaryKeys: []});

export const getCanvasSelectionItemKey = (
	item: CanvasSelectionItem,
): string => {
	switch (item.type) {
		case 'sequence':
			return `${getCanvasSequenceSelectionKey(item.nodePathInfo)}.sequence`;
		case 'sequence-prop':
			return `${getCanvasSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-prop.${item.key}`;
		case 'sequence-all-effects':
			return `${getCanvasSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-all-effects`;
		case 'sequence-effect':
			return `${getCanvasSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-effect.${item.i}`;
		case 'sequence-effect-prop':
			return `${getCanvasSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-effect-prop.${item.i}.${item.key}`;
		case 'keyframe':
			return `${getCanvasNodePathInfoKey(item.nodePathInfo)}.keyframe.${
				item.frame
			}`;
		case 'easing':
			return `${getCanvasNodePathInfoKey(item.nodePathInfo)}.easing.${
				item.segmentIndex
			}`;
		default:
			throw new Error(
				`Unexpected Canvas selection type: ${item satisfies never}`,
			);
	}
};

const getCanvasSelectionType = (item: CanvasSelectionItem) => item.type;

const areCanvasSelectionTypesCompatible = (
	firstType: CanvasSelectionItem['type'],
	secondType: CanvasSelectionItem['type'],
): boolean => {
	if (firstType === secondType) {
		return true;
	}

	return (
		(firstType === 'sequence-prop' && secondType === 'sequence-effect-prop') ||
		(firstType === 'sequence-effect-prop' && secondType === 'sequence-prop') ||
		(firstType === 'keyframe' && secondType === 'easing') ||
		(firstType === 'easing' && secondType === 'keyframe')
	);
};

const isCanvasSelectionCompatibleWithType = (
	item: CanvasSelectionItem,
	type: CanvasSelectionItem['type'],
) => areCanvasSelectionTypesCompatible(getCanvasSelectionType(item), type);

const getCanvasSelectionAnchor = (
	selectedItems: readonly CanvasSelectionItem[],
	previousAnchor: CanvasSelectionItem | null,
	targetType: CanvasSelectionItem['type'],
) => {
	if (previousAnchor && getCanvasSelectionType(previousAnchor) === targetType) {
		return previousAnchor;
	}

	for (let i = selectedItems.length - 1; i >= 0; i--) {
		const candidate = selectedItems[i];
		if (getCanvasSelectionType(candidate) === targetType) {
			return candidate;
		}
	}

	return null;
};

const getCanvasRangeSelection = ({
	anchor,
	clickedItem,
	allSelectableItems,
}: {
	readonly anchor: CanvasSelectionItem;
	readonly clickedItem: CanvasSelectionItem;
	readonly allSelectableItems: readonly CanvasSelectionItem[];
}): readonly CanvasSelectionItem[] => {
	const anchorKey = getCanvasSelectionItemKey(anchor);
	const clickedKey = getCanvasSelectionItemKey(clickedItem);
	const orderedOfType = allSelectableItems.filter(
		(item) => getCanvasSelectionType(item) === clickedItem.type,
	);
	const anchorIndex = orderedOfType.findIndex(
		(item) => getCanvasSelectionItemKey(item) === anchorKey,
	);
	const clickedIndex = orderedOfType.findIndex(
		(item) => getCanvasSelectionItemKey(item) === clickedKey,
	);

	if (anchorIndex === -1 || clickedIndex === -1) {
		return [clickedItem];
	}

	const [from, to] =
		anchorIndex < clickedIndex
			? [anchorIndex, clickedIndex]
			: [clickedIndex, anchorIndex];
	return orderedOfType.slice(from, to + 1);
};

export const getCanvasSelectionAfterInteraction = ({
	currentState,
	clickedItem,
	interaction,
	allSelectableItems,
}: {
	readonly currentState: CanvasSelectionSnapshot;
	readonly clickedItem: CanvasSelectionItem;
	readonly interaction: CanvasSelectionInteraction;
	readonly allSelectableItems: readonly CanvasSelectionItem[];
}): CanvasSelectionSnapshot => {
	const {selectedItems, anchor: previousAnchor} = currentState;
	const clickedType = getCanvasSelectionType(clickedItem);
	const nextAnchor = getCanvasSelectionAnchor(
		selectedItems,
		previousAnchor,
		clickedType,
	);
	const clickedKey = getCanvasSelectionItemKey(clickedItem);

	if (interaction.shiftKey && nextAnchor) {
		return {
			selectedItems: getCanvasRangeSelection({
				anchor: nextAnchor,
				clickedItem,
				allSelectableItems,
			}),
			anchor: nextAnchor,
		};
	}

	if (interaction.toggleKey) {
		const compatibleItems = selectedItems.filter((item) =>
			isCanvasSelectionCompatibleWithType(item, clickedType),
		);
		const existingKeySet = new Set(
			compatibleItems.map(getCanvasSelectionItemKey),
		);
		if (existingKeySet.has(clickedKey)) {
			const toggledSelection = compatibleItems.filter(
				(item) => getCanvasSelectionItemKey(item) !== clickedKey,
			);
			return {
				selectedItems: toggledSelection,
				anchor: toggledSelection.length === 0 ? null : clickedItem,
			};
		}

		const selectableOrderMap = new Map(
			allSelectableItems
				.filter((item) =>
					isCanvasSelectionCompatibleWithType(item, clickedType),
				)
				.map(
					(item, index) => [getCanvasSelectionItemKey(item), index] as const,
				),
		);
		const extendedSelection = [...compatibleItems, clickedItem].sort((a, b) => {
			return (
				(selectableOrderMap.get(getCanvasSelectionItemKey(a)) ?? 0) -
				(selectableOrderMap.get(getCanvasSelectionItemKey(b)) ?? 0)
			);
		});
		return {
			selectedItems: extendedSelection,
			anchor: clickedItem,
		};
	}

	return {
		selectedItems: [clickedItem],
		anchor: clickedItem,
	};
};

type SelectionController<Item> = {
	readonly getSnapshot: () => SelectionSnapshot<Item>;
	readonly subscribe: (listener: () => void) => () => void;
	readonly select: (
		item: Item,
		interaction: CanvasSelectionInteraction,
		allSelectableItems: readonly Item[],
	) => void;
	readonly setSelectedItems: (items: readonly Item[]) => void;
	readonly setSnapshot: (snapshot: SelectionSnapshot<Item>) => void;
	readonly clear: () => void;
};

export type CanvasSelectionController =
	SelectionController<CanvasSelectionItem>;

export const createSelectionController = <Item>(
	empty: SelectionSnapshot<Item>,
	getSelectionAfterInteraction: (options: {
		readonly currentState: SelectionSnapshot<Item>;
		readonly clickedItem: Item;
		readonly interaction: CanvasSelectionInteraction;
		readonly allSelectableItems: readonly Item[];
	}) => SelectionSnapshot<Item>,
): SelectionController<Item> => {
	let snapshot = empty;
	const listeners = new Set<() => void>();

	const setSnapshot = (nextSnapshot: SelectionSnapshot<Item>) => {
		snapshot = nextSnapshot;
		for (const listener of listeners) {
			listener();
		}
	};

	return {
		getSnapshot: () => snapshot,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		select: (item, interaction, allSelectableItems) => {
			setSnapshot(
				getSelectionAfterInteraction({
					currentState: snapshot,
					clickedItem: item,
					interaction,
					allSelectableItems,
				}),
			);
		},
		setSelectedItems: (items) => {
			setSnapshot({
				selectedItems: items,
				anchor: items.at(-1) ?? null,
			});
		},
		setSnapshot,
		clear: () => setSnapshot(empty),
	};
};

export const createCanvasSelectionController = (): CanvasSelectionController =>
	createSelectionController(
		EMPTY_CANVAS_SELECTION,
		getCanvasSelectionAfterInteraction,
	);

export const useCanvasSelection = (
	controller: CanvasSelectionController,
): CanvasSelectionSnapshot => {
	return useSyncExternalStore(
		controller.subscribe,
		controller.getSnapshot,
		controller.getSnapshot,
	);
};
