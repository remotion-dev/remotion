import {findEditorLayers} from './find-layers';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';

// The source key of a layer changes with its effects, while the selection keeps
// the key from when it was made.
export const withCurrentSourceKeys = (
	selections: readonly EditorSelectionItem[],
	tracks: readonly EditorLayer[],
): EditorSelectionItem[] =>
	selections.map((selection) => {
		if (selection.type === 'guide') return selection;

		const [track] = findEditorLayers({
			layers: tracks,
			nodePathInfos: [selection.nodePathInfo],
		});
		return track?.nodePathInfo
			? {
					...selection,
					nodePathInfo: {
						...selection.nodePathInfo,
						sequenceSubscriptionKey: track.nodePathInfo.sequenceSubscriptionKey,
					},
				}
			: selection;
	});
