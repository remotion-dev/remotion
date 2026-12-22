import {getTimelineDeletion} from '@remotion/sdk';
import type {PropStatuses} from 'remotion';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from '../../helpers/get-timeline-sequence-sort-key';
import {
	getProjectedEffectPropStatuses,
	projectEffectSequence,
} from '../../helpers/optimistic-effect-projection';
import {getSourceMutationRevision} from '../../helpers/source-mutation-queue';
import type {ConfirmationDialogFunction} from '../ConfirmationDialog-types';
import {deleteNodes} from '../delete-nodes-api';
import {showNotification} from '../Notifications/NotificationCenter';
import type {useDeleteKeyframes} from './call-delete-keyframe';
import {deleteEffectsFromSource} from './delete-effects-from-source';
import {deleteSelectedKeyframes} from './delete-selected-keyframe';
import type {
	TimelineSelection,
	useCurrentTimelineSelectionStateAsRef,
} from './TimelineSelection';

const confirmDeletingDuplicatedSequences = (
	duplicatedNodePathInfos: readonly SequenceNodePathInfo[],
	confirm: ConfirmationDialogFunction,
): Promise<boolean> => {
	if (duplicatedNodePathInfos.length === 0) {
		return Promise.resolve(true);
	}

	if (duplicatedNodePathInfos.length === 1) {
		const [nodePathInfo] = duplicatedNodePathInfos;
		return confirm({
			title: 'Delete sequence?',
			message:
				'This sequence is programmatically duplicated ' +
				nodePathInfo.numberOfSequencesWithThisNodePath +
				' times in the code. Deleting removes all instances. Continue?',
			confirmLabel: 'Delete',
		});
	}

	return confirm({
		title: 'Delete sequences?',
		message:
			duplicatedNodePathInfos.length +
			' selected sequences are programmatically duplicated in the code. Deleting removes all instances. Continue?',
		confirmLabel: 'Delete',
	});
};

export const deleteSequencesFromSource = async (
	{
		layers,
		needsConfirmation,
	}: {
		readonly layers: readonly SequenceNodePathInfo[];
		readonly needsConfirmation: readonly SequenceNodePathInfo[];
	},
	confirm: ConfirmationDialogFunction,
): Promise<boolean> => {
	if (!(await confirmDeletingDuplicatedSequences(needsConfirmation, confirm))) {
		return false;
	}

	const deletion = deleteNodes({
		nodes: layers.map((nodePathInfo) => {
			const nodePath = nodePathInfo.sequenceSubscriptionKey;

			return {
				fileName: nodePath.absolutePath,
				nodePath: nodePath.nodePath,
			};
		}),
	});
	const revision = getSourceMutationRevision();
	return deletion
		.then((result) => {
			if (!result.success) {
				showNotification(result.reason, 4000);
			}

			return result.success && revision === getSourceMutationRevision();
		})
		.catch((err) => {
			showNotification((err as Error).message, 4000);
			return false;
		});
};

export const deleteSelectedTimelineItems = ({
	selections,
	tracks,
	deleteKeyframes,
	clientId,
	confirm,
	propStatuses,
	timelinePosition,
	currentSelection,
}: {
	selections: readonly TimelineSelection[];
	currentSelection: ReturnType<
		typeof useCurrentTimelineSelectionStateAsRef
	> | null;
	readonly tracks: readonly EditorLayer[];
	deleteKeyframes: ReturnType<typeof useDeleteKeyframes>;
	clientId: string;
	confirm: ConfirmationDialogFunction;
	propStatuses: PropStatuses;
	timelinePosition: number;
}): Promise<boolean> | null => {
	const deletion = getTimelineDeletion({selectedItems: selections});
	if (!deletion.canDelete) {
		return null;
	}

	switch (deletion.type) {
		case 'keyframes': {
			const promise = deleteSelectedKeyframes({
				keyframes: [...deletion.keyframes],
				tracks,
				deleteKeyframes,
				clientId,
				propStatuses,
				timelinePosition,
			});
			return promise?.then(() => true) ?? null;
		}

		case 'layers':
			return deleteSequencesFromSource(deletion, confirm);
		case 'effects': {
			return deleteEffectsFromSource(
				selections,
				(source) => {
					const track = tracks.find(
						(item) =>
							item.nodePathInfo?.sequenceSubscriptionKey.absolutePath ===
								source.absolutePath &&
							JSON.stringify(
								item.nodePathInfo.sequenceSubscriptionKey.nodePath,
							) === JSON.stringify(source.nodePath),
					);
					if (!track) return null;
					return projectEffectSequence(
						track.sequence,
						source,
						null,
					).effects.map((_, effectIndex) => {
						// A copy that is still being saved has no status yet. Only an
						// effect that is known to be uneditable cannot be deleted.
						const status = getProjectedEffectPropStatuses({
							propStatuses,
							nodePath: source,
							effectIndex,
						});
						return {
							canDelete: !(
								status.type === 'cannot-update-effect' &&
								status.reason !== 'not-found'
							),
						};
					});
				},
				currentSelection,
			).then((result) => result.status === 'success');
		}

		default:
			throw new Error(
				`Unexpected timeline item deletion: ${deletion satisfies never}`,
			);
	}
};
