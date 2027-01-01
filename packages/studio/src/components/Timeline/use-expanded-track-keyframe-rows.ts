import type {EditorKeyframe} from '@remotion/sdk';
import {useCallback, useContext, useMemo} from 'react';
import {Internals, type TSequence} from 'remotion';
import type {SequenceNodePathInfo} from '../../helpers/get-timeline-sequence-sort-key';
import {
	buildTimelineTree,
	flattenVisibleTreeNodes,
	getTreeRowHeight,
	type TimelineTreeNode,
} from '../../helpers/timeline-layout';
import {
	timelineNodePathInfoToKey,
	timelineNodePathInfoToStableKey,
} from '../../helpers/timeline-node-path-key';
import {ExpandedTracksGetterContext} from '../ExpandedTracksProvider';
import {
	getNodeCanEditEasing,
	getNodeHasKeyframes,
	getNodeKeyframes,
} from './get-node-keyframes';
import {
	filterTimelineExpandedTree,
	getSelectedTimelineExpandedRowKeys,
	isTimelineExpandedNodeSelected,
} from './timeline-expanded-filter';
import {useTimelineRefs} from './timeline-refs';
import {useTimelineSelection} from './TimelineSelection';
import {useTimelineStructureSelector} from './use-timeline-structure-selector';

export type ExpandedTrackKeyframeRow = {
	readonly height: number;
	readonly keyframes: EditorKeyframe[];
	readonly canEditEasing: boolean;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly rowKey: string;
};

const areTimelineTreeLayoutsEqual = (
	first: TimelineTreeNode[],
	second: TimelineTreeNode[],
): boolean => {
	if (first.length !== second.length) {
		return false;
	}

	return first.every((firstNode, index) => {
		const secondNode = second[index];
		if (
			firstNode.kind !== secondNode.kind ||
			timelineNodePathInfoToKey(firstNode.nodePathInfo) !==
				timelineNodePathInfoToKey(secondNode.nodePathInfo)
		) {
			return false;
		}

		if (firstNode.kind === 'group' && secondNode.kind === 'group') {
			return areTimelineTreeLayoutsEqual(
				firstNode.children,
				secondNode.children,
			);
		}

		if (firstNode.kind !== 'field' || secondNode.kind !== 'field') {
			return false;
		}

		if (firstNode.field === null || secondNode.field === null) {
			return firstNode.field === secondNode.field;
		}

		return (
			firstNode.keyframeTiming === secondNode.keyframeTiming &&
			firstNode.field.kind === secondNode.field.kind &&
			firstNode.field.key === secondNode.field.key &&
			firstNode.field.typeName === secondNode.field.typeName &&
			firstNode.field.rowHeight === secondNode.field.rowHeight &&
			(firstNode.field.kind !== 'effect-field' ||
				(secondNode.field.kind === 'effect-field' &&
					firstNode.field.effectIndex === secondNode.field.effectIndex))
		);
	});
};

export const useExpandedTrackKeyframeRows = ({
	sequence,
	nodePathInfo,
	keyframeDisplayOffset,
	keyframePlaybackRate,
}: {
	sequence: TSequence;
	nodePathInfo: SequenceNodePathInfo;
	keyframeDisplayOffset: number;
	keyframePlaybackRate: number;
}): {
	readonly rows: ExpandedTrackKeyframeRow[];
	readonly expandedHeight: number;
} => {
	const {getCurrentFrame} = useTimelineRefs();

	const optimisticEffects = Internals.useOptimisticEffects(
		nodePathInfo.sequenceSubscriptionKey,
	);
	const {getIsExpanded} = useContext(ExpandedTracksGetterContext);
	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const {getDragOverrides, getEffectDragOverrides} = useContext(
		Internals.VisualModeDragOverridesContext,
	);
	const {selectedItems} = useTimelineSelection();
	const selectTree = useCallback(
		(runtimeValues: Readonly<Record<string, unknown>>) =>
			buildTimelineTree({
				optimisticEffects,
				sequence,
				nodePathInfo,
				getDragOverrides,
				getEffectDragOverrides,
				propStatuses,
				includeTextContent: false,
				includeSourceControls: false,
				includeInspectorOnlyFields: false,
				runtimeValues,
			}),
		[
			optimisticEffects,
			sequence,
			propStatuses,
			getDragOverrides,
			getEffectDragOverrides,
			nodePathInfo,
		],
	);
	const tree = useTimelineStructureSelector({
		controls: sequence.controls,
		selector: selectTree,
		isEqual: areTimelineTreeLayoutsEqual,
	});

	const selectedRowKeys = useMemo(
		() => getSelectedTimelineExpandedRowKeys(selectedItems),
		[selectedItems],
	);

	const filteredTree = useMemo(
		() =>
			filterTimelineExpandedTree({
				nodes: tree,
				shouldShowNode: (node) =>
					isTimelineExpandedNodeSelected({
						nodePathInfo: node.nodePathInfo,
						selectedRowKeys,
					}) ||
					getNodeHasKeyframes({
						node,
						nodePath: nodePathInfo.sequenceSubscriptionKey,
						propStatuses,
						getDragOverrides,
						getEffectDragOverrides,
					}),
			}),
		[
			getDragOverrides,
			getEffectDragOverrides,
			nodePathInfo.sequenceSubscriptionKey,
			propStatuses,
			selectedRowKeys,
			tree,
		],
	);

	const flat = useMemo(
		() => flattenVisibleTreeNodes({nodes: filteredTree, getIsExpanded}),
		[filteredTree, getIsExpanded],
	);

	const expandedHeight = useMemo(() => {
		const totalRowsHeight = flat.reduce(
			(sum, {node}) => sum + getTreeRowHeight(node),
			0,
		);
		const separators = Math.max(0, flat.length - 1);
		return totalRowsHeight + separators;
	}, [flat]);

	const nodeKeyframes = useMemo(
		() =>
			new Map(
				flat.map(({node}) => [
					timelineNodePathInfoToKey(node.nodePathInfo),
					getNodeKeyframes({
						node,
						nodePath: nodePathInfo.sequenceSubscriptionKey,
						propStatuses,
						keyframeDisplayOffset,
						keyframePlaybackRate,
						getDragOverrides,
						getEffectDragOverrides,
						timelinePosition: getCurrentFrame(),
					}),
				]),
			),
		[
			flat,
			getDragOverrides,
			getEffectDragOverrides,
			keyframeDisplayOffset,
			keyframePlaybackRate,
			nodePathInfo.sequenceSubscriptionKey,
			propStatuses,
			getCurrentFrame,
		],
	);

	const rows = useMemo(
		(): ExpandedTrackKeyframeRow[] =>
			flat.map(({node}) => {
				const rowKey = timelineNodePathInfoToKey(node.nodePathInfo);
				return {
					height: getTreeRowHeight(node),
					keyframes: nodeKeyframes.get(rowKey) ?? [],
					canEditEasing: getNodeCanEditEasing({
						node,
						nodePath: nodePathInfo.sequenceSubscriptionKey,
						propStatuses,
					}),
					rowKey: timelineNodePathInfoToStableKey(node.nodePathInfo),
					nodePathInfo: node.nodePathInfo,
				};
			}),
		[propStatuses, flat, nodePathInfo.sequenceSubscriptionKey, nodeKeyframes],
	);

	return {rows, expandedHeight};
};
