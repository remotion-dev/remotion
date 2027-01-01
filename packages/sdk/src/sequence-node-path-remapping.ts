import type {
	OverrideIdToNodePaths,
	SequenceNodePath,
	SequencePropsSubscriptionKey,
} from 'remotion';
import type {EditorSelectionItem, EditorSelectionSnapshot} from './selection';

/**
 * How a source edit moved a JSX node, as returned by the mutations of
 * `@remotion/codemods` in `nodePathRemappings`. A `null` old path is an
 * insertion, a `null` new path a removal.
 */
export type EditorSequenceNodePathRemapping = {
	/** The edited file, matching `absolutePath` of the registered node paths. */
	readonly filePath: string;
	readonly oldNodePath: SequenceNodePath | null;
	readonly newNodePath: SequenceNodePath | null;
};

export const findRemapping = (
	key: SequencePropsSubscriptionKey,
	remappings: readonly EditorSequenceNodePathRemapping[],
) => {
	const nodePath = JSON.stringify(key.nodePath);
	return (
		remappings.find(
			(remapping) =>
				remapping.filePath === key.absolutePath &&
				remapping.oldNodePath !== null &&
				JSON.stringify(remapping.oldNodePath) === nodePath,
		) ?? null
	);
};

/**
 * Override IDs belong to mounted React instances. Fast Refresh reuses an
 * instance at a path that still exists after the edit, so its ID then refers
 * to whichever node is at that path. Only IDs whose path disappeared follow
 * their node to its new path, or are dropped when the node was removed.
 */
export const remapOverrideIdToNodePaths = (
	nodePaths: OverrideIdToNodePaths,
	remappings: readonly EditorSequenceNodePathRemapping[],
): OverrideIdToNodePaths | null => {
	let changed = false;
	const next: OverrideIdToNodePaths = {};
	for (const [overrideId, key] of Object.entries(nodePaths)) {
		const remapping = findRemapping(key, remappings);
		const nodePath = JSON.stringify(key.nodePath);
		const pathStillExists = remappings.some(
			(candidate) =>
				candidate.filePath === key.absolutePath &&
				candidate.newNodePath !== null &&
				JSON.stringify(candidate.newNodePath) === nodePath,
		);
		if (remapping === null || pathStillExists) {
			next[overrideId] = key;
			continue;
		}

		changed = true;
		if (remapping.newNodePath !== null) {
			next[overrideId] = {...key, nodePath: remapping.newNodePath};
		}
	}

	return changed ? next : null;
};

const getRemappingKey = (filePath: string, nodePath: SequenceNodePath) =>
	JSON.stringify([filePath, nodePath]);

/**
 * The selection after source edits that moved or removed JSX nodes. The edits
 * are applied in order. Pass one entry per edit: the node paths of an edit
 * refer to the source after the edit before it, so two edits cannot share one
 * list.
 *
 * Returns `selection` itself when no edit lists a selected node. An item whose
 * node is listed with an unchanged path is replaced by an equal one, so that
 * subscribers that compare by identity notice the edit.
 */
export const remapEditorSelection = ({
	selection,
	edits,
}: {
	readonly selection: EditorSelectionSnapshot;
	readonly edits: readonly {
		readonly nodePathRemappings: readonly EditorSequenceNodePathRemapping[];
	}[];
}): EditorSelectionSnapshot => {
	const newNodePathsByEdit: Map<string, SequenceNodePath | null>[] = [];
	const getNewNodePaths = (editIndex: number) => {
		const existing = newNodePathsByEdit[editIndex];
		if (existing) {
			return existing;
		}

		const newNodePaths = new Map<string, SequenceNodePath | null>();
		for (const remapping of edits[editIndex].nodePathRemappings) {
			if (remapping.oldNodePath === null) {
				continue;
			}

			const key = getRemappingKey(remapping.filePath, remapping.oldNodePath);
			if (!newNodePaths.has(key)) {
				newNodePaths.set(key, remapping.newNodePath);
			}
		}

		newNodePathsByEdit[editIndex] = newNodePaths;
		return newNodePaths;
	};

	const remapItem = (
		item: EditorSelectionItem | null,
	): EditorSelectionItem | null => {
		if (item === null || item.type === 'guide') {
			return item;
		}

		const {sequenceSubscriptionKey} = item.nodePathInfo;
		let {nodePath} = sequenceSubscriptionKey;
		let wasRemapped = false;

		for (let i = 0; i < edits.length; i++) {
			const newNodePath = getNewNodePaths(i).get(
				getRemappingKey(sequenceSubscriptionKey.absolutePath, nodePath),
			);
			if (newNodePath === null) {
				return null;
			}

			if (newNodePath !== undefined) {
				wasRemapped = true;
				nodePath = newNodePath;
			}
		}

		if (!wasRemapped) {
			return item;
		}

		return {
			...item,
			nodePathInfo: {
				...item.nodePathInfo,
				sequenceSubscriptionKey: {
					...sequenceSubscriptionKey,
					nodePath,
				},
			},
		};
	};

	const selectedItems = selection.selectedItems
		.map(remapItem)
		.filter((item): item is EditorSelectionItem => item !== null);
	const anchor = remapItem(selection.anchor);

	if (
		anchor === selection.anchor &&
		selectedItems.length === selection.selectedItems.length &&
		selectedItems.every(
			(item, index) => item === selection.selectedItems[index],
		)
	) {
		return selection;
	}

	return {selectedItems, anchor};
};
