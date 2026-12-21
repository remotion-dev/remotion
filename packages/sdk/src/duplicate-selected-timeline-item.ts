import type {DuplicateEffectRequest} from '@remotion/studio-shared';
import type {SequenceNodePath, SequencePropsSubscriptionKey} from 'remotion';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';

type TimelineSelection = EditorSelectionItem;

export const getDuplicationKey = (
	nodePathInfo: SequenceNodePathInfo,
): string => {
	const {absolutePath, nodePath} = nodePathInfo.sequenceSubscriptionKey;
	return JSON.stringify([absolutePath, nodePath]);
};

export const getSequenceDuplicationPartition = (
	nodePathInfos: readonly SequenceNodePathInfo[],
): {
	programmaticallyDuplicated: SequenceNodePathInfo[];
	regular: SequenceNodePathInfo[];
} => {
	const programmaticallyDuplicated = nodePathInfos.filter(
		(nodePathInfo) => nodePathInfo.numberOfSequencesWithThisNodePath > 1,
	);
	const regular = nodePathInfos.filter(
		(nodePathInfo) => nodePathInfo.numberOfSequencesWithThisNodePath <= 1,
	);
	return {programmaticallyDuplicated, regular};
};

export const getSequenceDuplicationNodes = ({
	pendingNodes,
	regular,
	programmaticallyDuplicated,
	shouldDuplicateProgrammaticSequences,
}: {
	pendingNodes: readonly {
		absolutePath: string;
		nodePath: SequenceNodePath;
		originalKey: string;
	}[];
	regular: readonly SequenceNodePathInfo[];
	programmaticallyDuplicated: readonly SequenceNodePathInfo[];
	shouldDuplicateProgrammaticSequences: boolean;
}): {fileName: string; nodePath: SequenceNodePath}[] => {
	const toDuplicate = [...regular];
	if (shouldDuplicateProgrammaticSequences) {
		toDuplicate.push(...programmaticallyDuplicated);
	}

	const selectedKeys = new Set(toDuplicate.map(getDuplicationKey));
	return pendingNodes
		.filter((node) => selectedKeys.has(node.originalKey))
		.map(({absolutePath, nodePath}) => ({fileName: absolutePath, nodePath}));
};

export const isDuplicatableSequenceRowSelection = (
	selection: TimelineSelection,
): selection is TimelineSelection & {
	type: 'sequence';
} => selection.type === 'sequence';

export const isDuplicatableEffectSelection = (
	selection: TimelineSelection,
): selection is TimelineSelection & {
	type: 'sequence-effect';
} => selection.type === 'sequence-effect';

export const getEffectDuplicationRequest = ({
	selectedEffects,
	canDuplicateEffect,
}: {
	selectedEffects: readonly (TimelineSelection & {type: 'sequence-effect'})[];
	canDuplicateEffect: (
		nodePath: SequencePropsSubscriptionKey,
		effectIndex: number,
	) => boolean;
}): {
	effects: (TimelineSelection & {type: 'sequence-effect'})[];
	request: DuplicateEffectRequest;
} => {
	const effects = selectedEffects.filter((effect) =>
		canDuplicateEffect(effect.nodePathInfo.sequenceSubscriptionKey, effect.i),
	);
	return {
		effects,
		request: effects.map((effect) => {
			const nodePath = effect.nodePathInfo.sequenceSubscriptionKey;
			return {
				fileName: nodePath.absolutePath,
				sequenceNodePath: nodePath,
				effectIndex: effect.i,
			};
		}),
	};
};

export type SelectedTimelineItemsDuplication =
	| {
			type: 'sequences';
			nodePathInfos: SequenceNodePathInfo[];
	  }
	| {
			type: 'effects';
			effects: (TimelineSelection & {type: 'sequence-effect'})[];
	  };

export const getSelectedTimelineItemsDuplication = ({
	selections,
	canUseEffectOperations,
}: {
	selections: readonly TimelineSelection[];
	canUseEffectOperations: boolean;
}): SelectedTimelineItemsDuplication | null => {
	const sequenceSelections = selections.filter(
		isDuplicatableSequenceRowSelection,
	);
	if (sequenceSelections.length > 0) {
		return {
			type: 'sequences',
			nodePathInfos: sequenceSelections.map(
				(selection) => selection.nodePathInfo,
			),
		};
	}

	const effectSelections = selections.filter(isDuplicatableEffectSelection);
	if (effectSelections.length === 0 || !canUseEffectOperations) {
		return null;
	}

	return {type: 'effects', effects: effectSelections};
};

export const getDuplicatedElementSelectionItems = ({
	timeline,
	nodes,
	effectIndices,
}: {
	timeline: readonly EditorLayer[];
	nodes: readonly {absolutePath: string; nodePath: SequenceNodePath}[];
	effectIndices: readonly number[] | null;
}): TimelineSelection[] | null => {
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
	const items = timeline.flatMap((track): TimelineSelection[] => {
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
			(effectIndex): TimelineSelection[] => {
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
