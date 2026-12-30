import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	getEditorSelectionItemKey,
	getTimelineSelectionFromNodePathInfo,
	type EditorSelectionItem,
} from './selection';

export type TimelineDeletionReason =
	| 'nothing-selected'
	| 'mixed-selection'
	| 'not-deletable';

export type TimelineDeletion =
	| {
			readonly canDelete: true;
			readonly type: 'keyframes';
			/** The selected keyframes. Selected easings are not deleted. */
			readonly keyframes: readonly {
				readonly nodePathInfo: SequenceNodePathInfo;
				readonly frame: number;
			}[];
	  }
	| {
			readonly canDelete: true;
			/** Layers, or markers, which are deleted the same way. */
			readonly type: 'layers';
			readonly layers: readonly SequenceNodePathInfo[];
			/**
			 * The layers of `layers` that the code renders more than once, for
			 * example in a `.map()`. Deleting them removes every instance, so the
			 * application asks first. If the user declines, nothing is deleted.
			 */
			readonly needsConfirmation: readonly SequenceNodePathInfo[];
	  }
	| {
			readonly canDelete: true;
			/** Delete the selected effects with `getTimelineEffectDeletion()`. */
			readonly type: 'effects';
	  }
	| {
			readonly canDelete: false;
			/** Why nothing is deleted. The application writes the text. */
			readonly reason: TimelineDeletionReason;
	  };

const isSequenceRowSelection = (
	selection: EditorSelectionItem,
): selection is EditorSelectionItem & {
	type: 'sequence';
} => selection.type === 'sequence';

const isKeyframeSelection = (
	selection: EditorSelectionItem,
): selection is EditorSelectionItem & {
	type: 'keyframe';
} => selection.type === 'keyframe';

const getSequenceSelectionAfterDeletingEffect = (
	selection: EditorSelectionItem,
): EditorSelectionItem | null => {
	if (
		selection.type !== 'sequence-effect' &&
		selection.type !== 'sequence-all-effects'
	) {
		return null;
	}

	return {
		type: 'sequence',
		nodePathInfo: {
			...selection.nodePathInfo,
			auxiliaryKeys: [],
		},
	};
};

/**
 * The selection after the selected items were deleted: the property of each
 * deleted keyframe, and nothing after deleting layers.
 */
export const getTimelineSelectionAfterDeletion = ({
	selectedItems,
}: {
	readonly selectedItems: readonly EditorSelectionItem[];
}): readonly EditorSelectionItem[] => {
	const nextSelections = new Map<string, EditorSelectionItem>();

	for (const selection of selectedItems) {
		if (selection.type === 'easing') {
			continue;
		}

		const nextSelection =
			selection.type === 'keyframe'
				? getTimelineSelectionFromNodePathInfo(selection.nodePathInfo)
				: getSequenceSelectionAfterDeletingEffect(selection);
		if (!nextSelection) {
			return [];
		}

		nextSelections.set(getEditorSelectionItemKey(nextSelection), nextSelection);
	}

	return Array.from(nextSelections.values());
};

const areSelectionsOnlyOfType = (
	selections: readonly EditorSelectionItem[],
	type: EditorSelectionItem['type'],
): boolean => selections.every((selection) => selection.type === type);

const assertTimelineSelectionsHaveSameType = (
	selections: readonly EditorSelectionItem[],
): void => {
	const firstSelection = selections[0];
	if (!firstSelection) {
		return;
	}

	for (const selection of selections) {
		if (selection.type !== firstSelection.type) {
			throw new Error(
				`Assertion failed: Cannot delete timeline selections of different types (${firstSelection.type}, ${selection.type})`,
			);
		}
	}
};

const containsOnlyKeyframesAndEasings = (
	selections: readonly EditorSelectionItem[],
): boolean =>
	selections.every(
		(selection) => selection.type === 'keyframe' || selection.type === 'easing',
	);

const getLayerDeletion = (
	layers: SequenceNodePathInfo[],
): TimelineDeletion => ({
	canDelete: true,
	type: 'layers',
	layers,
	needsConfirmation: layers.filter(
		(nodePathInfo) => nodePathInfo.numberOfSequencesWithThisNodePath > 1,
	),
});

/**
 * What the Delete key deletes. Keyframes, layers, markers and effects are
 * each deleted only if the selection contains nothing else; keyframes may
 * come with easings.
 */
export const getTimelineDeletion = ({
	selectedItems,
}: {
	readonly selectedItems: readonly EditorSelectionItem[];
}): TimelineDeletion => {
	const firstSelection = selectedItems[0];
	if (!firstSelection) {
		return {canDelete: false, reason: 'nothing-selected'};
	}

	if (containsOnlyKeyframesAndEasings(selectedItems)) {
		const keyframes = selectedItems.filter(isKeyframeSelection);
		if (keyframes.length === 0) {
			return {canDelete: false, reason: 'not-deletable'};
		}

		return {
			canDelete: true,
			type: 'keyframes',
			keyframes: keyframes.map((selection) => ({
				nodePathInfo: selection.nodePathInfo,
				frame: selection.frame,
			})),
		};
	}

	if (!areSelectionsOnlyOfType(selectedItems, firstSelection.type)) {
		return {canDelete: false, reason: 'mixed-selection'};
	}

	assertTimelineSelectionsHaveSameType(selectedItems);

	switch (firstSelection.type) {
		case 'guide':
			return {canDelete: false, reason: 'not-deletable'};
		case 'sequence':
			return getLayerDeletion(
				selectedItems
					.filter(isSequenceRowSelection)
					.map((selection) => selection.nodePathInfo),
			);
		case 'marker':
			return getLayerDeletion(
				selectedItems.flatMap((selection) =>
					selection.type === 'marker' ? [selection.nodePathInfo] : [],
				),
			);
		case 'sequence-effect':
		case 'sequence-all-effects': {
			return {canDelete: true, type: 'effects'};
		}

		case 'keyframe':
		case 'marker-prop':
		case 'sequence-prop':
		case 'sequence-effect-prop':
		case 'easing':
			return {canDelete: false, reason: 'not-deletable'};
		default:
			throw new Error(
				`Unexpected timeline selection type: ${firstSelection satisfies never}`,
			);
	}
};
