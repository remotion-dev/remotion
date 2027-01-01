import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {getEditorSequenceSelectionKey} from './selection';

/**
 * The layers that the node path infos refer to, for example those of selection
 * items. The result has one entry per info, in the same order, which is `null`
 * if the info is `null` or no layer matches.
 */
export const findEditorLayers = <
	T extends {readonly nodePathInfo: SequenceNodePathInfo | null},
>({
	layers,
	nodePathInfos,
}: {
	readonly layers: readonly T[];
	readonly nodePathInfos: readonly (SequenceNodePathInfo | null)[];
}): (T | null)[] => {
	const layersByKey = new Map<string, T>();
	let nextIndex = 0;

	return nodePathInfos.map((nodePathInfo) => {
		if (nodePathInfo === null) {
			return null;
		}

		const key = getEditorSequenceSelectionKey(nodePathInfo);
		// Only read as many layers as needed, and each of them once.
		while (!layersByKey.has(key) && nextIndex < layers.length) {
			const layer = layers[nextIndex++];
			if (layer.nodePathInfo === null) {
				continue;
			}

			const layerKey = getEditorSequenceSelectionKey(layer.nodePathInfo);
			if (!layersByKey.has(layerKey)) {
				layersByKey.set(layerKey, layer);
			}
		}

		return layersByKey.get(key) ?? null;
	});
};
