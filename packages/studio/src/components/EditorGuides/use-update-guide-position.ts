import {useCallback, useContext} from 'react';
import {EditorShowGuidesRefContext} from '../../state/editor-guides';
import {useCommitGuide} from './use-commit-guide';

export const useUpdateGuidePosition = () => {
	const guidesRef = useContext(EditorShowGuidesRefContext);
	const commitGuide = useCommitGuide();
	return useCallback(
		({
			guideId,
			position,
			persist,
		}: {
			guideId: string;
			position: number;
			persist: boolean;
		}) => {
			const state = guidesRef?.current;
			const guide = state?.guidesListRef.current.find(
				(item) => item.id === guideId,
			);
			if (!state || !guide) return;
			const next = {...guide, position: Math.round(position), show: true};
			if (persist) {
				commitGuide({guideId, guide: next, select: false});
			} else {
				state.setGuidesList((guides) =>
					guides.map((item) => (item.id === guideId ? next : item)),
				);
			}
		},
		[commitGuide, guidesRef],
	);
};
