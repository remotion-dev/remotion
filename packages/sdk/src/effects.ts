import type {DeleteEffectRequestItem} from '@remotion/studio-shared';
import type {
	EffectDefinition,
	Internals,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {findEditorLayers} from './find-layers';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';
import {timelineSequenceNodePathToKey} from './timeline-sequence-node-path-to-key';

export const canApplyEffects = (
	sequence: TSequence,
	nodePathInfo: SequenceNodePathInfo | null,
): boolean =>
	nodePathInfo !== null &&
	sequence.type !== 'audio' &&
	!sequence.marker &&
	sequence.timelineTrack?.role !== 'transition';

export const getSelectEffectsItem = ({
	canSelect,
	canUseEffectOperations,
	layers,
	nodePathInfo,
}: {
	readonly canSelect: boolean;
	readonly canUseEffectOperations: boolean;
	readonly layers: readonly EditorLayer[];
	readonly nodePathInfo: SequenceNodePathInfo;
}): EditorSelectionItem | null => {
	if (!canSelect || !canUseEffectOperations) {
		return null;
	}

	const [track] = findEditorLayers({
		layers,
		nodePathInfos: [nodePathInfo],
	});
	if (!track || !canApplyEffects(track.sequence, nodePathInfo)) return null;

	return {
		type: 'sequence-all-effects',
		nodePathInfo: {...nodePathInfo, auxiliaryKeys: ['effects']},
	};
};

export type EffectDeletionTarget = {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly effectIndices: readonly number[];
	readonly effects: readonly EffectDefinition<unknown>[];
};

export type EffectDeletionRequest =
	| {status: 'success'; request: DeleteEffectRequestItem[]}
	| {status: 'error'; reason: string};

export const getDeleteEffectsFromSourceRequest = ({
	targets,
	canUseEffectOperations,
	canSelect,
}: {
	readonly targets: readonly EffectDeletionTarget[];
	readonly canUseEffectOperations: boolean;
	readonly canSelect: boolean | null;
}): EffectDeletionRequest => {
	if (!canUseEffectOperations || (canSelect !== null && !canSelect))
		return {status: 'error', reason: 'Effect editing is unavailable'};
	const grouped = new Map<string, EffectDeletionTarget>();
	for (const target of targets) {
		if (target.effectIndices.length === 0) {
			continue;
		}

		if (
			target.effectIndices.some(
				(index) =>
					!Number.isInteger(index) ||
					index < 0 ||
					index >= target.effects.length,
			)
		)
			return {
				status: 'error',
				reason: 'The effect could not be found. Try the edit again.',
			};
		const key = JSON.stringify([
			target.nodePath.absolutePath,
			target.nodePath.nodePath,
		]);
		const existing = grouped.get(key);
		grouped.set(key, {
			...target,
			effectIndices: [
				...new Set([
					...(existing?.effectIndices ?? []),
					...target.effectIndices,
				]),
			],
		});
	}

	if (grouped.size === 0)
		return {status: 'error', reason: 'No effects were selected'};
	const request = [...grouped.values()].flatMap(({nodePath, effectIndices}) =>
		effectIndices.map((effectIndex) => ({
			type: 'single-effect' as const,
			fileName: nodePath.absolutePath,
			sequenceNodePath: nodePath,
			effectIndex,
		})),
	);
	return {status: 'success', request};
};

const isSequenceEffectSelection = (
	selection: EditorSelectionItem,
): selection is EditorSelectionItem & {
	type: 'sequence-effect';
} => selection.type === 'sequence-effect';

const isSequenceAllEffectsSelection = (
	selection: EditorSelectionItem,
): selection is EditorSelectionItem & {
	type: 'sequence-all-effects';
} => selection.type === 'sequence-all-effects';

export const getEffectDeletionTargetsFromSelection = ({
	selections,
	tracks,
	projectEffectSequence,
	canDeleteEffect,
}: {
	readonly selections: readonly EditorSelectionItem[];
	readonly tracks: readonly EditorLayer[];
	readonly projectEffectSequence: (
		sequence: EditorLayer['sequence'],
		nodePath: SequencePropsSubscriptionKey,
	) => {readonly effects: readonly EffectDefinition<unknown>[]};
	readonly canDeleteEffect: (
		nodePath: SequencePropsSubscriptionKey,
		effectIndex: number,
	) => boolean;
}): EffectDeletionTarget[] =>
	selections
		.filter(
			(item) =>
				isSequenceEffectSelection(item) || isSequenceAllEffectsSelection(item),
		)
		.flatMap((selection) => {
			const source = selection.nodePathInfo.sequenceSubscriptionKey;
			const track = tracks.find(
				(item) =>
					item.nodePathInfo?.sequenceSubscriptionKey.absolutePath ===
						source.absolutePath &&
					JSON.stringify(item.nodePathInfo.sequenceSubscriptionKey.nodePath) ===
						JSON.stringify(source.nodePath),
			);
			if (!track) return [];
			const sequence = projectEffectSequence(track.sequence, source);
			return [
				{
					nodePath: source,
					effects: sequence.effects,
					effectIndices: (selection.type === 'sequence-effect'
						? [selection.i]
						: sequence.effects.map((_, index) => index)
					).filter((effectIndex) => canDeleteEffect(source, effectIndex)),
				},
			];
		});

export const getTimelineEffectItemActions = ({
	previewConnected,
	canMutateEffects,
	effectStatus,
	source,
}: {
	readonly previewConnected: boolean;
	readonly canMutateEffects: boolean;
	readonly effectStatus: ReturnType<typeof Internals.getEffectPropStatusesCtx>;
	readonly source: string;
}): {deleteDisabled: boolean; canReorder: boolean} => {
	const deleteDisabled =
		!previewConnected ||
		!canMutateEffects ||
		effectStatus.type !== 'can-update-effect' ||
		!source;

	const canReorder =
		previewConnected &&
		canMutateEffects &&
		effectStatus.type === 'can-update-effect' &&
		Boolean(source);

	return {deleteDisabled, canReorder};
};

export const getTimelineEffectItemDragIndices = ({
	selectedItems,
	nodePathKey,
	effectIndex,
}: {
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly nodePathKey: string;
	readonly effectIndex: number;
}): number[] => {
	const selectedIndices = selectedItems.flatMap((item) =>
		item.type === 'sequence-effect' &&
		timelineSequenceNodePathToKey(item.nodePathInfo.sequenceSubscriptionKey) ===
			nodePathKey
			? [item.i]
			: [],
	);
	return selectedIndices.includes(effectIndex)
		? [...new Set(selectedIndices)].sort((a, b) => a - b)
		: [effectIndex];
};
