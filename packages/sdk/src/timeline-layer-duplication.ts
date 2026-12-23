import type {SequenceNodePath} from 'remotion';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';

export type TimelineLayerDuplicationReason = 'nothing-selected';

export type TimelineLayerDuplication =
	| {
			readonly canDuplicate: true;
			/** Selected layers that are written once in the code. */
			readonly duplicate: readonly SequenceNodePathInfo[];
			/**
			 * Selected layers that the code renders more than once, for example
			 * in a `.map()`. Duplicating them inserts another copy of the element,
			 * so the application asks first.
			 */
			readonly needsConfirmation: readonly SequenceNodePathInfo[];
	  }
	| {
			readonly canDuplicate: false;
			/** Why no layer is duplicated. The application writes the text. */
			readonly reason: TimelineLayerDuplicationReason;
	  };

/**
 * The layers that the Duplicate action copies. If a layer is selected, layers
 * are duplicated and selected effects are ignored. If no layer is selected,
 * `reason` is `'nothing-selected'` and the application can duplicate the
 * selected effects with `getTimelineEffectDuplication()`.
 */
export const getTimelineLayerDuplication = ({
	selectedItems,
}: {
	readonly selectedItems: readonly EditorSelectionItem[];
}): TimelineLayerDuplication => {
	const nodePathInfos = selectedItems.flatMap((item) =>
		item.type === 'sequence' ? [item.nodePathInfo] : [],
	);
	if (nodePathInfos.length === 0) {
		return {canDuplicate: false, reason: 'nothing-selected'};
	}

	return {
		canDuplicate: true,
		duplicate: nodePathInfos.filter(
			(nodePathInfo) => nodePathInfo.numberOfSequencesWithThisNodePath <= 1,
		),
		needsConfirmation: nodePathInfos.filter(
			(nodePathInfo) => nodePathInfo.numberOfSequencesWithThisNodePath > 1,
		),
	};
};

/**
 * The selection items of copies that were just written, once the timeline
 * contains all of them. `null` while a copy is still missing from `layers`.
 * With `effectIndices`, the copies are effects: `effectIndices[i]` is the
 * position of the copy in the layer `nodes[i]`.
 */
export const getTimelineDuplicatedSelection = ({
	layers,
	nodes,
	effectIndices,
}: {
	readonly layers: readonly EditorLayer[];
	readonly nodes: readonly {
		readonly absolutePath: string;
		readonly nodePath: SequenceNodePath;
	}[];
	readonly effectIndices: readonly number[] | null;
}): EditorSelectionItem[] | null => {
	const targetKeys = new Set(
		nodes.map((node, index) =>
			JSON.stringify([
				node.absolutePath,
				node.nodePath,
				effectIndices?.[index] ?? null,
			]),
		),
	);
	const foundKeys = new Set<string>();
	const items = layers.flatMap((track): EditorSelectionItem[] => {
		if (track.nodePathInfo === null) {
			return [];
		}

		const {absolutePath, nodePath} = track.nodePathInfo.sequenceSubscriptionKey;
		if (effectIndices === null) {
			const key = JSON.stringify([absolutePath, nodePath, null]);
			if (!targetKeys.has(key)) return [];
			foundKeys.add(key);
			return [{type: 'sequence', nodePathInfo: track.nodePathInfo}];
		}

		const {nodePathInfo} = track;
		return [...new Set(effectIndices)].flatMap(
			(effectIndex): EditorSelectionItem[] => {
				const key = JSON.stringify([absolutePath, nodePath, effectIndex]);
				if (!targetKeys.has(key) || !track.sequence.effects[effectIndex])
					return [];
				foundKeys.add(key);
				return [
					{
						type: 'sequence-effect',
						i: effectIndex,
						nodePathInfo: {
							...nodePathInfo,
							auxiliaryKeys: ['effects', String(effectIndex)],
						},
					},
				];
			},
		);
	});
	if (foundKeys.size !== targetKeys.size) {
		return null;
	}

	return items;
};
