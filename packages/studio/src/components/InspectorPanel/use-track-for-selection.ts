import {EditorInternals} from '@remotion/sdk';
import {useContext, useMemo} from 'react';
import {Internals} from 'remotion';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import type {TimelineSelection} from '../Timeline/TimelineSelection';

const {findTrackForNodePathInfo} = EditorInternals;

export const useTrackForSelection = (selection: TimelineSelection | null) => {
	const sequences = Internals.useSequenceManagerSequences();
	const calculate = useTimelineCalculator();
	const {overrideIdToNodePathMappings} = useContext(
		Internals.OverrideIdsToNodePathsGettersContext,
	);

	return useMemo(() => {
		if (selection === null || selection.type === 'guide') {
			return null;
		}

		const {tracks} = calculate({
			sequences,
			overrideIdsToNodePaths: overrideIdToNodePathMappings,
		});
		return (
			findTrackForNodePathInfo({
				tracks,
				nodePathInfo: selection.nodePathInfo,
			}) ?? null
		);
	}, [calculate, overrideIdToNodePathMappings, selection, sequences]);
};
