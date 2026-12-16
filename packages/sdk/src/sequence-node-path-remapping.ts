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

const findRemapping = (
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

type EditorSequenceNodePathEdit = {
	readonly files: readonly {
		readonly absolutePath: string;
		readonly remappings: readonly Pick<
			EditorSequenceNodePathRemapping,
			'oldNodePath' | 'newNodePath'
		>[];
	}[];
};

export const groupRemappingsByFile = (
	remappings: readonly EditorSequenceNodePathRemapping[],
): EditorSequenceNodePathEdit => {
	const byFile = new Map<string, EditorSequenceNodePathRemapping[]>();
	for (const remapping of remappings) {
		const file = byFile.get(remapping.filePath);
		if (file === undefined) {
			byFile.set(remapping.filePath, [remapping]);
		} else {
			file.push(remapping);
		}
	}

	return {
		files: [...byFile].map(([absolutePath, fileRemappings]) => ({
			absolutePath,
			remappings: fileRemappings,
		})),
	};
};

/**
 * The selection after the edits, applied in order, or `null` when no edit
 * lists a selected node. A node that is listed with an unchanged path gets a
 * new item as well: subscribers compare by identity to notice the edit.
 */
export const remapEditorSelection = (
	snapshot: EditorSelectionSnapshot,
	edits: readonly EditorSequenceNodePathEdit[],
): EditorSelectionSnapshot | null => {
	const remappingIndexes = new Map<
		EditorSequenceNodePathEdit['files'][number],
		{
			nextIndex: number;
			byOldPath: Map<
				string,
				EditorSequenceNodePathEdit['files'][number]['remappings'][number]
			>;
		}
	>();
	const remapItem = (
		item: EditorSelectionItem | null,
	): EditorSelectionItem | null => {
		if (item === null || item.type === 'guide') {
			return item;
		}

		const {sequenceSubscriptionKey} = item.nodePathInfo;
		let {nodePath} = sequenceSubscriptionKey;
		let wasRemapped = false;

		for (const edit of edits) {
			const file = edit.files.find(
				(candidate) =>
					candidate.absolutePath === sequenceSubscriptionKey.absolutePath,
			);
			if (!file) {
				continue;
			}

			const nodePathString = JSON.stringify(nodePath);
			let index = remappingIndexes.get(file);
			if (index === undefined) {
				index = {nextIndex: 0, byOldPath: new Map()};
				remappingIndexes.set(file, index);
			}

			let remapping = index.byOldPath.get(nodePathString);
			// Share each scanned prefix across selected items and the anchor.
			while (
				remapping === undefined &&
				index.nextIndex < file.remappings.length
			) {
				const candidate = file.remappings[index.nextIndex++];
				if (candidate.oldNodePath === null) {
					continue;
				}

				const oldPath = JSON.stringify(candidate.oldNodePath);
				// Keep the original first-match behavior for duplicate paths.
				if (!index.byOldPath.has(oldPath)) {
					index.byOldPath.set(oldPath, candidate);
				}

				if (oldPath === nodePathString) {
					remapping = candidate;
				}
			}

			if (!remapping) {
				continue;
			}

			wasRemapped = true;
			if (remapping.newNodePath === null) {
				return null;
			}

			nodePath = remapping.newNodePath;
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

	const selectedItems = snapshot.selectedItems
		.map(remapItem)
		.filter((item): item is EditorSelectionItem => item !== null);
	const anchor = remapItem(snapshot.anchor);

	if (
		selectedItems.some(
			(item, index) => item !== snapshot.selectedItems[index],
		) ||
		selectedItems.length !== snapshot.selectedItems.length ||
		anchor !== snapshot.anchor
	) {
		return {selectedItems, anchor};
	}

	return null;
};
