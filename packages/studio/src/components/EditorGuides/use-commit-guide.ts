import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {recordGuideEdit} from '../../helpers/studio-history';
import {
	EditorShowGuidesRefContext,
	type Guide,
	loadGuidesList,
	persistGuidesList,
	replaceGuide,
} from '../../state/editor-guides';
import {
	type TimelineSelection,
	useCurrentTimelineSelectionStateAsRef,
} from '../Timeline/TimelineSelection';

export const useCommitGuide = () => {
	const guidesRef = useContext(EditorShowGuidesRefContext);
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const compositionManager = useContext(Internals.CompositionManagerRefContext);

	return useCallback(
		({
			guideId,
			guide,
			select,
		}: {
			guideId: string;
			guide: Guide | null;
			select: boolean;
		}) => {
			const state = guidesRef?.current;
			if (!state) return;
			const committed = loadGuidesList();
			const index = committed.findIndex((item) => item.id === guideId);
			const before = committed[index] ?? null;
			const affected = guide ?? before;
			const insertionIndex = index === -1 ? committed.length : index;
			const {setGuidesList} = state;
			if (
				affected === null ||
				(before?.position === guide?.position &&
					before?.show === guide?.show &&
					before?.orientation === guide?.orientation &&
					before?.compositionId === guide?.compositionId)
			) {
				setGuidesList((guides) =>
					replaceGuide(guides, guideId, before, insertionIndex),
				);
				return;
			}

			const {compositionId} = affected;
			const guideItem = {type: 'guide', guideId} as const;
			const guideSelection = [guideItem];
			const isThisGuide = (item: TimelineSelection) =>
				item.type === 'guide' && item.guideId === guideId;
			const selectionBefore =
				currentSelection.current.getSnapshot().selectedItems;
			const wasSelected = selectionBefore.some(isThisGuide);
			const apply = (
				saved: Guide[],
				next: Guide | null,
				selection: readonly TimelineSelection[] | null,
			) => {
				persistGuidesList(replaceGuide(saved, guideId, next, insertionIndex));
				setGuidesList((guides) =>
					replaceGuide(guides, guideId, next, insertionIndex),
				);

				const content = compositionManager.current.canvasContent;
				if (
					content?.type !== 'composition' ||
					content.compositionId !== compositionId
				)
					return;
				if (selection) {
					currentSelection.current.selectItems(selection);
					return;
				}

				if (
					next ||
					!currentSelection.current
						.getSnapshot()
						.selectedItems.some(isThisGuide)
				)
					return;

				const removed = saved.find((item) => item.id === guideId);
				if (!removed) return;
				const ordered = saved
					.filter(
						(item) =>
							item.compositionId === removed.compositionId &&
							item.orientation === removed.orientation &&
							(item.show || item.id === guideId),
					)
					.sort((a, b) => a.position - b.position);
				const removedIndex = ordered.findIndex((item) => item.id === guideId);
				const neighbor = ordered[removedIndex + 1] ?? ordered[removedIndex - 1];
				currentSelection.current.selectItems(
					neighbor ? [{type: 'guide', guideId: neighbor.id}] : [],
				);
			};

			const moveSelection =
				before && guide && wasSelected ? guideSelection : null;
			let undoSelection: readonly TimelineSelection[] | null = moveSelection;
			if (guide === null) undoSelection = guideSelection;
			if (before === null && select) undoSelection = selectionBefore;
			apply(committed, guide, select ? guideSelection : null);
			recordGuideEdit({
				getActionLabel: () => {
					if (before === null) return 'Add guide';
					if (guide === null) return 'Delete guide';
					if (before.show !== guide.show)
						return guide.show ? 'Show guide' : 'Hide guide';
					return 'Move guide';
				},
				undo: () => apply(loadGuidesList(), before, undoSelection),
				redo: () =>
					apply(
						loadGuidesList(),
						guide,
						select ? guideSelection : moveSelection,
					),
			});
		},
		[compositionManager, currentSelection, guidesRef],
	);
};
