import type {ReorderSequencePosition} from '@remotion/studio-shared';
import {Internals} from 'remotion';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';
import {areEditorSequenceNodesJsxSiblings} from './sequence-jsx-siblings';
import {getEditorSequenceReorderSelection} from './sequence-reorder';

export const getSeriesReorderSources = <Item extends EditorLayer>({
	items,
	itemId,
	selectedItems,
}: {
	items: readonly Item[];
	itemId: string | undefined;
	selectedItems: readonly EditorSelectionItem[];
}): {
	siblings: Item[];
	sourceInfos: readonly SequenceNodePathInfo[];
	sourceIndexes: number[];
	fileName: string;
	candidates: {item: Item; index: number}[];
	sources: Item[];
} | null => {
	const draggedItem = items.find((item) => item.sequence.id === itemId);
	if (
		!draggedItem?.nodePathInfo ||
		draggedItem.sequence.controls?.componentIdentity !==
			'dev.remotion.remotion.Series.Sequence'
	) {
		return null;
	}

	const siblings = items.filter(
		(item) =>
			item.sequence.parent === draggedItem.sequence.parent &&
			item.sequence.controls?.componentIdentity ===
				'dev.remotion.remotion.Series.Sequence',
	);
	const sourceInfos = getEditorSequenceReorderSelection({
		draggedItem: {type: 'sequence', nodePathInfo: draggedItem.nodePathInfo},
		selectedItems,
	});
	const sourceKeys = sourceInfos.map((info) =>
		Internals.makeSequencePropsSubscriptionKey(info.sequenceSubscriptionKey),
	);
	const sourceIndexes = sourceKeys.map((key) =>
		siblings.findIndex(
			(item) =>
				item.nodePathInfo !== null &&
				Internals.makeSequencePropsSubscriptionKey(
					item.nodePathInfo.sequenceSubscriptionKey,
				) === key,
		),
	);
	const fileName =
		draggedItem.nodePathInfo.sequenceSubscriptionKey.absolutePath;
	if (
		sourceIndexes.some((index) => index === -1) ||
		sourceInfos.some(
			(info) =>
				info.numberOfSequencesWithThisNodePath !== 1 ||
				info.sequenceSubscriptionKey.absolutePath !== fileName,
		)
	) {
		return null;
	}

	const candidates = siblings.flatMap((item, index) =>
		sourceIndexes.includes(index) ? [] : [{item, index}],
	);
	const sources = siblings.filter((_, index) => sourceIndexes.includes(index));

	return {siblings, sourceInfos, sourceIndexes, fileName, candidates, sources};
};

export const getSeriesReorderDropTarget = <Item extends EditorLayer>({
	seamIndex,
	siblings,
	sourceInfos,
	sourceIndexes,
	candidates,
	sources,
}: {
	seamIndex: number;
	siblings: readonly Item[];
	sourceInfos: readonly SequenceNodePathInfo[];
	sourceIndexes: readonly number[];
	candidates: readonly {item: Item; index: number}[];
	sources: readonly Item[];
}): {
	item: Item | null;
	position: ReorderSequencePosition;
	changesOrder: boolean;
} | null => {
	const insertionIndex =
		seamIndex - sourceIndexes.filter((index) => index < seamIndex).length;
	const reordered = candidates.map(({item}) => item);
	reordered.splice(insertionIndex, 0, ...sources);
	// Series only permits an unlimited duration on its final clip.
	if (
		reordered
			.slice(0, -1)
			.some(
				(item) =>
					item.sequence.controls?.runtimeValues.getSnapshot()
						.durationInFrames === Infinity,
			)
	) {
		return null;
	}

	const changesOrder = reordered.some(
		(item, index) => item !== siblings[index],
	);
	const next = candidates[insertionIndex];
	const candidate = next ?? candidates.at(-1);
	const candidateNodePathInfo = candidate?.item.nodePathInfo;
	if (
		changesOrder &&
		(!candidateNodePathInfo ||
			candidateNodePathInfo.numberOfSequencesWithThisNodePath !== 1 ||
			sourceInfos.some(
				(info) =>
					!areEditorSequenceNodesJsxSiblings({
						source: info.sequenceSubscriptionKey,
						target: candidateNodePathInfo.sequenceSubscriptionKey,
					}),
			))
	) {
		return null;
	}

	return {
		item: candidate?.item ?? null,
		position: next ? 'before' : 'after',
		changesOrder,
	};
};
