import {EditorInternals} from '@remotion/sdk';
import {useCallback, useContext, useRef} from 'react';
import {Internals} from 'remotion';
import {canUseEffectOperations} from '../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../helpers/calculate-timeline';
import type {SequenceNodePathInfo} from '../helpers/get-timeline-sequence-sort-key';
import {SidebarContext} from '../state/sidebar';
import {OverrideIdToNodePathMappingsRefContext} from './SequencePropsSubscriptionProvider';
import {useCurrentTimelineSelectionStateAsRef} from './Timeline/TimelineSelection';

const {getSelectEffectsItem} = EditorInternals;

export const useSelectEffects = () => {
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const sidebar = useContext(SidebarContext);
	const calculateTimeline = useTimelineCalculator();
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const mappingsRef = useContext(OverrideIdToNodePathMappingsRefContext);
	const sidebarRef = useRef(sidebar);
	sidebarRef.current = sidebar;

	return useCallback(
		(nodePathInfo: SequenceNodePathInfo) => {
			const {tracks} = calculateTimeline({
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: mappingsRef.current,
			});
			const item = getSelectEffectsItem({
				canSelect: currentSelection.current.canSelect,
				canUseEffectOperations: canUseEffectOperations(),
				layers: tracks,
				nodePathInfo,
			});
			if (item === null) return false;

			currentSelection.current.selectItems([item], {reveal: true});

			if (sidebarRef.current.sidebarCollapsedStateRight === 'collapsed') {
				sidebarRef.current.setSidebarCollapsedState({
					left: null,
					right: 'expanded',
				});
			} else if (
				sidebarRef.current.sidebarCollapsedStateRight === 'responsive'
			) {
				sidebarRef.current.setRightSidebarTemporaryExpansion(true);
			}

			return true;
		},
		[calculateTimeline, currentSelection, mappingsRef, sequencesRef],
	);
};
