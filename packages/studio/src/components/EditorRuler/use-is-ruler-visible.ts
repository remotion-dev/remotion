import {useContext} from 'react';
import {Internals} from 'remotion';
import {getCanvasFileType} from '../../helpers/get-preview-file-type';
import {EditorShowRulersContext} from '../../state/editor-rulers';

export const useIsRulerVisible = () => {
	const {canvasContent, currentAssetMetadata} = useContext(
		Internals.CompositionManager,
	);
	const {editorShowRulers} = useContext(EditorShowRulersContext);

	return (
		editorShowRulers &&
		(canvasContent?.type === 'composition' ||
			(currentAssetMetadata !== null &&
				getCanvasFileType(canvasContent) === 'video'))
	);
};
