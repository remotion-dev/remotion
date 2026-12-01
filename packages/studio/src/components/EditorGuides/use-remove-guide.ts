import {useCallback} from 'react';
import {useCommitGuide} from './use-commit-guide';

export const useRemoveGuide = () => {
	const commitGuide = useCommitGuide();
	return useCallback(
		(guideId: string) => commitGuide({guideId, guide: null, select: false}),
		[commitGuide],
	);
};
