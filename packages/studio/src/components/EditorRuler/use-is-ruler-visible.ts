import {useContext} from 'react';
import {Internals} from 'remotion';
import {useCanvasFileType} from '../../helpers/detect-asset';
import {EditorShowRulersContext} from '../../state/editor-rulers';

export const useIsRulerVisible = () => {
	const {canvasContent, currentAssetMetadata} = useContext(
		Internals.CompositionManager,
	);
	const {editorShowRulers} = useContext(EditorShowRulersContext);
	const fileType = useCanvasFileType(canvasContent);

	return (
		editorShowRulers &&
		(canvasContent?.type === 'composition' ||
			(currentAssetMetadata !== null && fileType === 'video'))
	);
};
