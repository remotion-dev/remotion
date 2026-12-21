import type {SequenceNodePath} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	getEditorSelectionItemKey,
	getTimelineSelectionFromNodePathInfo,
	type EditorSelectionItem,
} from './selection';

type TimelineSelection = EditorSelectionItem;

export const getDuplicatedNodePathInfos = (
	nodePathInfos: readonly SequenceNodePathInfo[],
): SequenceNodePathInfo[] =>
	nodePathInfos.filter(
		(nodePathInfo) => nodePathInfo.numberOfSequencesWithThisNodePath > 1,
	);

export const getSequenceDeletionNodes = (
	nodePathInfos: readonly SequenceNodePathInfo[],
): {fileName: string; nodePath: SequenceNodePath}[] =>
	nodePathInfos.map((nodePathInfo) => {
		const nodePath = nodePathInfo.sequenceSubscriptionKey;

		return {
			fileName: nodePath.absolutePath,
			nodePath: nodePath.nodePath,
		};
	});

const isSequenceRowSelection = (
	selection: TimelineSelection,
): selection is TimelineSelection & {
	type: 'sequence';
} => selection.type === 'sequence';

const isKeyframeSelection = (
	selection: TimelineSelection,
): selection is TimelineSelection & {
	type: 'keyframe';
} => selection.type === 'keyframe';

const getSequenceSelectionAfterDeletingEffect = (
	selection: TimelineSelection,
): TimelineSelection | null => {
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

export const getTimelineSelectionAfterDeletingItems = ({
	selections,
}: {
	readonly selections: readonly TimelineSelection[];
}): readonly TimelineSelection[] => {
	const nextSelections = new Map<string, TimelineSelection>();

	for (const selection of selections) {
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
	selections: readonly TimelineSelection[],
	type: TimelineSelection['type'],
): boolean => selections.every((selection) => selection.type === type);

const assertTimelineSelectionsHaveSameType = (
	selections: readonly TimelineSelection[],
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
	selections: readonly TimelineSelection[],
): boolean =>
	selections.every(
		(selection) => selection.type === 'keyframe' || selection.type === 'easing',
	);

export type SelectedTimelineItemsDeletion =
	| {
			type: 'keyframes';
			keyframes: {nodePathInfo: SequenceNodePathInfo; frame: number}[];
	  }
	| {
			type: 'sequences';
			nodePathInfos: SequenceNodePathInfo[];
	  }
	| {
			type: 'effects';
			selections: readonly TimelineSelection[];
	  };

export const getSelectedTimelineItemsDeletion = ({
	selections,
}: {
	selections: readonly TimelineSelection[];
}): SelectedTimelineItemsDeletion | null => {
	const firstSelection = selections[0];
	if (!firstSelection) {
		return null;
	}

	if (containsOnlyKeyframesAndEasings(selections)) {
		const keyframes = selections.filter(isKeyframeSelection);
		if (keyframes.length === 0) {
			return null;
		}

		return {
			type: 'keyframes',
			keyframes: keyframes.map((selection) => ({
				nodePathInfo: selection.nodePathInfo,
				frame: selection.frame,
			})),
		};
	}

	if (!areSelectionsOnlyOfType(selections, firstSelection.type)) {
		return null;
	}

	assertTimelineSelectionsHaveSameType(selections);

	switch (firstSelection.type) {
		case 'guide':
			return null;
		case 'sequence':
			return {
				type: 'sequences',
				nodePathInfos: selections
					.filter(isSequenceRowSelection)
					.map((selection) => selection.nodePathInfo),
			};
		case 'marker':
			return {
				type: 'sequences',
				nodePathInfos: selections.flatMap((selection) =>
					selection.type === 'marker' ? [selection.nodePathInfo] : [],
				),
			};
		case 'sequence-effect':
		case 'sequence-all-effects': {
			return {type: 'effects', selections};
		}

		case 'keyframe':
		case 'sequence-prop':
		case 'sequence-effect-prop':
		case 'easing':
			return null;
		default:
			throw new Error(
				`Unexpected timeline selection type: ${firstSelection satisfies never}`,
			);
	}
};
