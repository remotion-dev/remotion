import {
	getTimelineEffectDuplication,
	getTimelineLayerDuplication,
	type TimelineEffectDuplication,
} from '@remotion/sdk';
import {useCallback, useMemo} from 'react';
import {Internals, type PropStatuses, type SequenceNodePath} from 'remotion';
import {canUseEffectOperations} from '../../helpers/browser-studio-operations';
import {
	beginDuplicatedElementSelection,
	cancelDuplicatedElementSelection,
	resolveDuplicatedElementSelection,
} from '../../helpers/duplicated-element-selection';
import type {SequenceNodePathInfo} from '../../helpers/get-timeline-sequence-sort-key';
import {
	getProjectedEffectPropStatuses,
	projectEffectPropStatuses,
} from '../../helpers/optimistic-effect-projection';
import {selectOptimisticEffects} from '../../helpers/optimistic-effect-selection';
import {subscribeToSequenceNodePathMutations} from '../../helpers/sequence-node-path-mutations';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';
import type {ConfirmationDialogFunction} from '../ConfirmationDialog-types';
import {duplicateNodes} from '../duplicate-nodes-api';
import {duplicateEffects} from '../effect-operations-api';
import {showNotification} from '../Notifications/NotificationCenter';
import type {TimelineSelection} from './TimelineSelection';

const pendingDuplications = new Set<{
	keys: Set<string>;
	nodes: {
		absolutePath: string;
		nodePath: SequenceNodePath;
		originalKey: string;
	}[];
}>();
const pendingDuplicationListeners = new Set<() => void>();

export type SequenceDuplicationResult =
	| {status: 'success'}
	| {status: 'already-pending'}
	| {status: 'cancelled'}
	| {status: 'error'; reason: string};

export const getPendingSequenceDuplications = () =>
	[...pendingDuplications].flatMap((pending) =>
		pending.nodes.map(({absolutePath, nodePath}) => ({absolutePath, nodePath})),
	);

const getDuplicationKey = (nodePathInfo: SequenceNodePathInfo): string => {
	const {absolutePath, nodePath} = nodePathInfo.sequenceSubscriptionKey;
	return JSON.stringify([absolutePath, nodePath]);
};

export const isSequenceDuplicationPending = (
	nodePathInfo: SequenceNodePathInfo,
): boolean => {
	const key = getDuplicationKey(nodePathInfo);
	return [...pendingDuplications].some((pending) => pending.keys.has(key));
};

const subscribeToPendingDuplications = (listener: () => void) => {
	pendingDuplicationListeners.add(listener);
	return () => {
		pendingDuplicationListeners.delete(listener);
	};
};

export const useIsDuplicatingSequence = (
	nodePathInfo: SequenceNodePathInfo,
): boolean => {
	const key = useMemo(() => getDuplicationKey(nodePathInfo), [nodePathInfo]);
	const getSnapshot = useCallback(
		() => [...pendingDuplications].some((pending) => pending.keys.has(key)),
		[key],
	);
	return useSyncExternalStore(
		subscribeToPendingDuplications,
		getSnapshot,
		getSnapshot,
	);
};

const confirmDuplicatingProgrammaticallyDuplicatedSequences = (
	nodePathInfos: readonly SequenceNodePathInfo[],
	confirm: ConfirmationDialogFunction,
): Promise<boolean> => {
	if (nodePathInfos.length === 0) {
		return Promise.resolve(true);
	}

	if (nodePathInfos.length === 1) {
		const [nodePathInfo] = nodePathInfos;
		return confirm({
			title: 'Duplicate sequence?',
			message:
				'This sequence is programmatically duplicated ' +
				nodePathInfo.numberOfSequencesWithThisNodePath +
				' times in the code. Duplicating inserts another copy. Continue?',
			confirmLabel: 'Duplicate',
		});
	}

	return confirm({
		title: 'Duplicate sequences?',
		message:
			nodePathInfos.length +
			' selected sequences are programmatically duplicated in the code. Duplicating inserts another copy of each. Continue?',
		confirmLabel: 'Duplicate',
	});
};

export const duplicateSequencesFromSource = async (
	nodePathInfos: readonly SequenceNodePathInfo[],
	confirm: ConfirmationDialogFunction,
	targetTabId: string | null = null,
): Promise<SequenceDuplicationResult> => {
	const keys = nodePathInfos.map(getDuplicationKey);
	if (
		[...pendingDuplications].some((operation) =>
			keys.some((key) => operation.keys.has(key)),
		)
	) {
		return {status: 'already-pending'};
	}

	const pending = {
		keys: new Set(keys),
		nodes: nodePathInfos.map(({sequenceSubscriptionKey}, index) => ({
			absolutePath: sequenceSubscriptionKey.absolutePath,
			nodePath: sequenceSubscriptionKey.nodePath,
			originalKey: keys[index],
		})),
	};
	const selectionRequest = beginDuplicatedElementSelection(targetTabId);
	let copied = false;
	pendingDuplications.add(pending);
	const unsubscribeFromMutations = subscribeToSequenceNodePathMutations(
		(mutation) => {
			const remappingsByFile = new Map(
				mutation.files.map((file) => {
					const remappings = new Map<
						string,
						(typeof file.remappings)[number]
					>();
					for (const remapping of file.remappings) {
						if (remapping.oldNodePath === null) {
							continue;
						}

						const oldPath = JSON.stringify(remapping.oldNodePath);
						if (!remappings.has(oldPath)) {
							remappings.set(oldPath, remapping);
						}
					}

					return [file.absolutePath, remappings];
				}),
			);
			pending.nodes = pending.nodes.flatMap((node) => {
				const remapping = remappingsByFile
					.get(node.absolutePath)
					?.get(JSON.stringify(node.nodePath));
				if (!remapping) {
					return [node];
				}

				if (remapping.newNodePath === null) {
					return [];
				}

				// Keep the old key guarded until the refreshed tree replaces it.
				pending.keys.add(
					JSON.stringify([node.absolutePath, remapping.newNodePath]),
				);
				return [{...node, nodePath: remapping.newNodePath}];
			});
			for (const listener of pendingDuplicationListeners) {
				listener();
			}
		},
	);

	for (const listener of pendingDuplicationListeners) {
		listener();
	}

	let notification: ReturnType<typeof showNotification> | null = null;
	try {
		const duplication = getTimelineLayerDuplication({
			selectedItems: nodePathInfos.map((nodePathInfo) => ({
				type: 'sequence' as const,
				nodePathInfo,
			})),
		});
		const {duplicate, needsConfirmation} = duplication.canDuplicate
			? duplication
			: {duplicate: [], needsConfirmation: []};
		const shouldDuplicateProgrammaticSequences =
			await confirmDuplicatingProgrammaticallyDuplicatedSequences(
				needsConfirmation,
				confirm,
			);
		const toDuplicate = [...duplicate];
		if (shouldDuplicateProgrammaticSequences) {
			toDuplicate.push(...needsConfirmation);
		}

		const selectedKeys = new Set(toDuplicate.map(getDuplicationKey));
		const nodes = pending.nodes
			.filter((node) => selectedKeys.has(node.originalKey))
			.map(({absolutePath, nodePath}) => ({fileName: absolutePath, nodePath}));
		if (nodes.length === 0) {
			return {status: 'cancelled'};
		}

		notification = showNotification('Duplicating...', null);
		const result = await duplicateNodes({nodes});
		if (!result.success) {
			showNotification(result.reason, 4000);
			return {status: 'error', reason: result.reason};
		}

		copied = true;
		resolveDuplicatedElementSelection(
			selectionRequest,
			result.nodePathMutation.mutationId,
			result.duplicatedNodes,
			null,
		);

		return {status: 'success'};
	} catch (err) {
		const reason = (err as Error).message;
		showNotification(reason, 4000);
		return {status: 'error', reason};
	} finally {
		if (!copied) {
			cancelDuplicatedElementSelection(selectionRequest);
		}

		notification?.dismiss();
		unsubscribeFromMutations();
		pendingDuplications.delete(pending);

		for (const listener of pendingDuplicationListeners) {
			listener();
		}
	}
};

export const isDuplicatableEffectSelection = (
	selection: TimelineSelection,
): selection is TimelineSelection & {
	type: 'sequence-effect';
} => selection.type === 'sequence-effect';

const getEffectDuplication = (
	selectedItems: readonly TimelineSelection[],
	propStatuses: PropStatuses,
): TimelineEffectDuplication =>
	getTimelineEffectDuplication({
		selectedItems,
		getEffects: (nodePath) => {
			const status = projectEffectPropStatuses(propStatuses, nodePath)[
				Internals.makeSequencePropsSubscriptionKey(nodePath)
			];
			// The shown effects include copies that are still being saved and
			// have no status yet.
			const count = Math.max(
				status?.canUpdate ? status.effects.length : 0,
				Internals.OptimisticEffects.getItems(nodePath, null).length,
			);
			return Array.from({length: count}, (_, effectIndex) => {
				const effectStatus = getProjectedEffectPropStatuses({
					propStatuses,
					nodePath,
					effectIndex,
				});
				// Only an effect that is known to be uneditable is left out.
				return {
					canDuplicate: !(
						effectStatus.type === 'cannot-update-effect' &&
						effectStatus.reason !== 'not-found'
					),
				};
			});
		},
	});

const duplicateEffectsOfDuplication = (
	duplication: TimelineEffectDuplication,
): Promise<void> => {
	if (!duplication.canDuplicate) {
		return Promise.resolve();
	}

	const {effects} = duplication;
	const chains = new Map(
		effects.map(({nodePathInfo}) => {
			const nodePath = nodePathInfo.sequenceSubscriptionKey;
			return [
				JSON.stringify([nodePath.absolutePath, nodePath.nodePath]),
				{
					nodePathInfo,
					before: new Set(
						Internals.OptimisticEffects.getItems(nodePath, null).map(
							(item) => item.id,
						),
					),
				},
			];
		}),
	);
	const selectionRequest = beginDuplicatedElementSelection(null);
	const promise = duplicateEffects(
		effects.map(({nodePathInfo, effectIndex}) => {
			const nodePath = nodePathInfo.sequenceSubscriptionKey;
			return {
				fileName: nodePath.absolutePath,
				sequenceNodePath: nodePath,
				effectIndex,
			};
		}),
	);
	const inserted = [...chains.values()].flatMap(({nodePathInfo, before}) =>
		Internals.OptimisticEffects.getItems(
			nodePathInfo.sequenceSubscriptionKey,
			null,
		)
			.filter((item) => !before.has(item.id))
			.map((item) => ({nodePathInfo, id: item.id})),
	);
	if (inserted.length > 0) {
		cancelDuplicatedElementSelection(selectionRequest);
		selectOptimisticEffects(inserted, true);
	}

	return promise
		.then((result) => {
			if (!result.success) {
				cancelDuplicatedElementSelection(selectionRequest);
				showNotification(result.reason, 4000);
				return;
			}

			if (inserted.length === 0)
				resolveDuplicatedElementSelection(
					selectionRequest,
					result.nodePathMutation.mutationId,
					result.duplicatedEffects,
					result.duplicatedEffects.map((effect) => effect.effectIndex),
				);
		})
		.catch((error) => {
			cancelDuplicatedElementSelection(selectionRequest);
			showNotification(
				error instanceof Error ? error.message : String(error),
				4000,
			);
		});
};

export const duplicateEffectsFromSource = (
	selectedEffects: readonly (TimelineSelection & {type: 'sequence-effect'})[],
	propStatuses: PropStatuses,
): Promise<void> =>
	duplicateEffectsOfDuplication(
		getEffectDuplication(selectedEffects, propStatuses),
	);

export const duplicateSelectedTimelineItems = ({
	selections,
	confirm,
	propStatuses,
}: {
	selections: readonly TimelineSelection[];
	confirm: ConfirmationDialogFunction;
	propStatuses: PropStatuses;
}): Promise<void | SequenceDuplicationResult> | null => {
	if (getTimelineLayerDuplication({selectedItems: selections}).canDuplicate) {
		return duplicateSequencesFromSource(
			selections.flatMap((selection) =>
				selection.type === 'sequence' ? [selection.nodePathInfo] : [],
			),
			confirm,
		);
	}

	if (!canUseEffectOperations()) {
		return null;
	}

	const effectDuplication = getEffectDuplication(selections, propStatuses);
	if (
		!effectDuplication.canDuplicate &&
		effectDuplication.reason === 'nothing-selected'
	) {
		return null;
	}

	return duplicateEffectsOfDuplication(effectDuplication);
};
