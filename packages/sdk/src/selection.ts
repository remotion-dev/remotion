import {useState} from 'react';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {useSyncExternalStore} from './use-sync-external-store';

export type EditorSelectionItem =
	| {
			readonly type: 'guide';
			readonly guideId: string;
	  }
	| {
			readonly type: 'sequence';
			readonly nodePathInfo: SequenceNodePathInfo;
	  }
	| {
			readonly type: 'marker';
			readonly nodePathInfo: SequenceNodePathInfo;
	  }
	| {
			readonly type: 'marker-prop';
			readonly nodePathInfo: SequenceNodePathInfo;
			readonly key: 'children';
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

export type EditorSelectionSnapshot = {
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly anchor: EditorSelectionItem | null;
};

export type EditorSelectionMode = 'replace' | 'range' | 'toggle';

export type EditorSelectionInteraction = {
	readonly mode: EditorSelectionMode;
};

export type EditorSelectionSelectOptions = {
	readonly item: EditorSelectionItem;
	readonly mode: EditorSelectionMode;
	readonly allSelectableItems: readonly EditorSelectionItem[];
};

export const EMPTY_CANVAS_SELECTION: EditorSelectionSnapshot = {
	selectedItems: [],
	anchor: null,
};

export const getEditorNodePathInfoKey = (info: SequenceNodePathInfo): string =>
	[
		`${info.sequenceSubscriptionKey.absolutePath}:${JSON.stringify(
			info.sequenceSubscriptionKey.nodePath,
		)}:${info.sequenceSubscriptionKey.sequenceKeys.join('\0')}`,
		info.auxiliaryKeys.join('.'),
		info.index,
	].join('.');

export const getEditorSequenceSelectionKey = (
	nodePathInfo: SequenceNodePathInfo,
): string => getEditorNodePathInfoKey({...nodePathInfo, auxiliaryKeys: []});

export const isMarkerSelection = (item: EditorSelectionItem) =>
	item.type === 'marker' || item.type === 'marker-prop';

export const getOwningMarker = (
	item: Extract<EditorSelectionItem, {type: 'marker' | 'marker-prop'}>,
): Extract<EditorSelectionItem, {type: 'marker'}> =>
	item.type === 'marker'
		? item
		: {type: 'marker', nodePathInfo: item.nodePathInfo};

export const getEditorSelectionItemKey = (
	item: EditorSelectionItem,
): string => {
	switch (item.type) {
		case 'guide':
			return `guide.${item.guideId}`;
		case 'sequence':
			return `${getEditorSequenceSelectionKey(item.nodePathInfo)}.sequence`;
		case 'marker':
			return `${getEditorSequenceSelectionKey(item.nodePathInfo)}.marker`;
		case 'marker-prop':
			return `${getEditorSequenceSelectionKey(item.nodePathInfo)}.marker-prop.${item.key}`;
		case 'sequence-prop':
			return `${getEditorSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-prop.${item.key}`;
		case 'sequence-all-effects':
			return `${getEditorSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-all-effects`;
		case 'sequence-effect':
			return `${getEditorSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-effect.${item.i}`;
		case 'sequence-effect-prop':
			return `${getEditorSequenceSelectionKey(
				item.nodePathInfo,
			)}.sequence-effect-prop.${item.i}.${item.key}`;
		case 'keyframe':
			return `${getEditorNodePathInfoKey(item.nodePathInfo)}.keyframe.${
				item.frame
			}`;
		case 'easing':
			return `${getEditorNodePathInfoKey(item.nodePathInfo)}.easing.${
				item.segmentIndex
			}`;
		default:
			throw new Error(
				`Unexpected editor selection type: ${item satisfies never}`,
			);
	}
};

const getEditorSelectionType = (item: EditorSelectionItem) => item.type;

const areEditorSelectionTypesCompatible = (
	firstType: EditorSelectionItem['type'],
	secondType: EditorSelectionItem['type'],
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

const isEditorSelectionCompatibleWithType = (
	item: EditorSelectionItem,
	type: EditorSelectionItem['type'],
) => areEditorSelectionTypesCompatible(getEditorSelectionType(item), type);

const getEditorSelectionAnchor = (
	selectedItems: readonly EditorSelectionItem[],
	previousAnchor: EditorSelectionItem | null,
	targetType: EditorSelectionItem['type'],
) => {
	if (previousAnchor && getEditorSelectionType(previousAnchor) === targetType) {
		return previousAnchor;
	}

	for (let i = selectedItems.length - 1; i >= 0; i--) {
		const candidate = selectedItems[i];
		if (getEditorSelectionType(candidate) === targetType) {
			return candidate;
		}
	}

	return null;
};

const getEditorRangeSelection = ({
	anchor,
	clickedItem,
	allSelectableItems,
}: {
	readonly anchor: EditorSelectionItem;
	readonly clickedItem: EditorSelectionItem;
	readonly allSelectableItems: readonly EditorSelectionItem[];
}): readonly EditorSelectionItem[] => {
	const anchorKey = getEditorSelectionItemKey(anchor);
	const clickedKey = getEditorSelectionItemKey(clickedItem);
	const orderedOfType = allSelectableItems.filter(
		(item) => getEditorSelectionType(item) === clickedItem.type,
	);
	const anchorIndex = orderedOfType.findIndex(
		(item) => getEditorSelectionItemKey(item) === anchorKey,
	);
	const clickedIndex = orderedOfType.findIndex(
		(item) => getEditorSelectionItemKey(item) === clickedKey,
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

export const getEditorSelectionAfterInteraction = ({
	currentState,
	clickedItem,
	interaction,
	allSelectableItems,
}: {
	readonly currentState: EditorSelectionSnapshot;
	readonly clickedItem: EditorSelectionItem;
	readonly interaction: EditorSelectionInteraction;
	readonly allSelectableItems: readonly EditorSelectionItem[];
}): EditorSelectionSnapshot => {
	const {mode} = interaction;
	let {selectedItems, anchor: previousAnchor} = currentState;
	const clickedType = getEditorSelectionType(clickedItem);
	if (clickedType === 'guide') {
		return {
			selectedItems: [clickedItem],
			anchor: clickedItem,
		};
	}

	// Extending a marker selection acts on the marker that owns the comment.
	if (clickedType === 'marker' && mode !== 'replace') {
		if (previousAnchor?.type === 'marker-prop') {
			previousAnchor = getOwningMarker(previousAnchor);
		}

		selectedItems = selectedItems.map((item) =>
			item.type === 'marker-prop' ? getOwningMarker(item) : item,
		);
	}

	const nextAnchor = getEditorSelectionAnchor(
		selectedItems,
		previousAnchor,
		clickedType,
	);
	const clickedKey = getEditorSelectionItemKey(clickedItem);

	if (mode === 'range' && nextAnchor) {
		return {
			selectedItems: getEditorRangeSelection({
				anchor: nextAnchor,
				clickedItem,
				allSelectableItems,
			}),
			anchor: nextAnchor,
		};
	}

	if (mode === 'toggle') {
		const compatibleItems = selectedItems.filter((item) =>
			isEditorSelectionCompatibleWithType(item, clickedType),
		);
		const existingKeySet = new Set(
			compatibleItems.map(getEditorSelectionItemKey),
		);
		if (existingKeySet.has(clickedKey)) {
			const toggledSelection = compatibleItems.filter(
				(item) => getEditorSelectionItemKey(item) !== clickedKey,
			);
			return {
				selectedItems: toggledSelection,
				anchor: toggledSelection.length === 0 ? null : clickedItem,
			};
		}

		const selectableOrderMap = new Map(
			allSelectableItems
				.filter((item) =>
					isEditorSelectionCompatibleWithType(item, clickedType),
				)
				.map(
					(item, index) => [getEditorSelectionItemKey(item), index] as const,
				),
		);
		const extendedSelection = [...compatibleItems, clickedItem].sort((a, b) => {
			return (
				(selectableOrderMap.get(getEditorSelectionItemKey(a)) ?? 0) -
				(selectableOrderMap.get(getEditorSelectionItemKey(b)) ?? 0)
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

export type EditorSelectionController = {
	readonly getSnapshot: () => EditorSelectionSnapshot;
	readonly subscribe: (listener: () => void) => () => void;
	readonly select: (options: EditorSelectionSelectOptions) => void;
	readonly setSelectedItems: (items: readonly EditorSelectionItem[]) => void;
	readonly setSnapshot: (snapshot: EditorSelectionSnapshot) => void;
	readonly clear: () => void;
};

export const createEditorSelectionController =
	(): EditorSelectionController => {
		let snapshot = EMPTY_CANVAS_SELECTION;
		const listeners = new Set<() => void>();

		const setSnapshot = (nextSnapshot: EditorSelectionSnapshot) => {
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
			select: ({item, mode, allSelectableItems}) => {
				setSnapshot(
					getEditorSelectionAfterInteraction({
						currentState: snapshot,
						clickedItem: item,
						interaction: {mode},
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
			clear: () => setSnapshot(EMPTY_CANVAS_SELECTION),
		};
	};

export const useEditorSelectionController = (): EditorSelectionController => {
	const [controller] = useState(createEditorSelectionController);
	return controller;
};

export const useEditorSelection = (
	controller: EditorSelectionController,
): EditorSelectionSnapshot => {
	return useSyncExternalStore(
		controller.subscribe,
		controller.getSnapshot,
		controller.getSnapshot,
	);
};

const parseEffectIndex = (effectIndex: string): number | null => {
	const parsed = Number(effectIndex);
	if (!Number.isInteger(parsed) || parsed < 0) {
		return null;
	}

	return parsed;
};

export const getTimelineSelectionFromNodePathInfo = (
	nodePathInfo: SequenceNodePathInfo | null,
): EditorSelectionItem | null => {
	if (nodePathInfo === null) {
		return null;
	}

	const {auxiliaryKeys} = nodePathInfo;
	if (auxiliaryKeys.length === 0) {
		return {type: 'sequence', nodePathInfo};
	}

	if (auxiliaryKeys.length === 2 && auxiliaryKeys[0] === 'controls') {
		return {type: 'sequence-prop', nodePathInfo, key: auxiliaryKeys[1]};
	}

	if (auxiliaryKeys.length === 1 && auxiliaryKeys[0] === 'effects') {
		return {type: 'sequence-all-effects', nodePathInfo};
	}

	if (auxiliaryKeys[0] === 'effects') {
		const effectIndex = parseEffectIndex(auxiliaryKeys[1]);
		if (effectIndex === null) {
			return null;
		}

		if (auxiliaryKeys.length === 2) {
			return {type: 'sequence-effect', nodePathInfo, i: effectIndex};
		}

		if (auxiliaryKeys.length === 3) {
			return {
				type: 'sequence-effect-prop',
				nodePathInfo,
				i: effectIndex,
				key: auxiliaryKeys[2],
			};
		}
	}

	return null;
};
