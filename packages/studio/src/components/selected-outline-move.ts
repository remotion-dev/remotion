import type {EditorSequencePropChange, getEditorLayerMove} from '@remotion/sdk';
import type {SequencePropsSubscriptionKey} from 'remotion';
import type {createCanvasDragPreview} from './canvas-drag-preview';
import {showNotification} from './Notifications/NotificationCenter';
import type {AddSequenceKeyframeChange} from './Timeline/call-add-keyframe';
import {
	saveSequencePropsWithResult,
	type SaveSequencePropChange,
} from './Timeline/save-sequence-prop';

export type SelectedOutlineMove = {
	readonly move: ReturnType<typeof getEditorLayerMove>;
	readonly clientId: string;
};

/** The key of an outline, or `null` for the selection. */
export type GetSelectedOutlineMove = (
	key: string | null,
) => SelectedOutlineMove | null;

// A position that is not in pixels does not move, but it still starts a drag
// and keeps the arrow keys from seeking.
export const canStartSelectedOutlineMove = ({
	reasons,
}: SelectedOutlineMove['move']): boolean =>
	reasons.some((reason) => reason === null || reason === 'not-in-pixels');

/** Returns `null` if the source of a layer is gone. */
export const getSelectedOutlineMoveSaveRequest = ({
	changes,
	getNodePath,
}: {
	readonly changes: readonly EditorSequencePropChange[];
	/** The current source location of a layer, which other edits can move. */
	readonly getNodePath: (
		nodePath: SequencePropsSubscriptionKey,
	) => SequencePropsSubscriptionKey | null;
}): {
	readonly changes: SaveSequencePropChange[];
	readonly addedKeyframes: AddSequenceKeyframeChange[];
} | null => {
	const staticChanges: SaveSequencePropChange[] = [];
	const addedKeyframes: AddSequenceKeyframeChange[] = [];
	for (const change of changes) {
		const originalNodePath = change.nodePathInfo.sequenceSubscriptionKey;
		const nodePath = getNodePath(originalNodePath);
		if (nodePath === null) {
			return null;
		}

		const base = {
			fileName: originalNodePath.absolutePath,
			nodePath,
			fieldKey: change.key,
			value: change.value,
			schema: change.schema,
		};
		if (change.type === 'keyframe') {
			addedKeyframes.push({...base, sourceFrame: change.frame});
		} else {
			staticChanges.push({
				...base,
				defaultValue:
					change.defaultValue === null
						? null
						: JSON.stringify(change.defaultValue),
			});
		}
	}

	return {changes: staticChanges, addedKeyframes};
};

export const saveSelectedOutlineMove = ({
	changes,
	clientId,
	preview,
}: {
	readonly changes: readonly EditorSequencePropChange[];
	readonly clientId: string;
	readonly preview: ReturnType<typeof createCanvasDragPreview>;
}): void => {
	const request =
		changes.length === 0
			? null
			: getSelectedOutlineMoveSaveRequest({
					changes,
					getNodePath: preview.getNodePath,
				});
	if (request === null) {
		preview.cancel();
		return;
	}

	saveSequencePropsWithResult({
		...request,
		movedKeyframes: null,
		setPropStatuses: preview.setPropStatuses,
		clientId,
		undoLabel: changes.length > 1 ? 'Move selected sequences' : 'Move sequence',
		redoLabel:
			changes.length > 1
				? 'Move selected sequences back'
				: 'Move sequence back',
	})
		.then((response) => {
			if (response && !response.canUpdate)
				throw new Error('The layer could not be updated. Try the edit again.');
			preview.acknowledge(response);
		})
		.catch((err) => {
			preview.fail();
			showNotification(
				`Could not save sequence props: ${
					err instanceof Error ? err.message : String(err)
				}`,
				4000,
			);
		});
};
