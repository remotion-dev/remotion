import {useContext, useMemo} from 'react';
import {Internals} from 'remotion';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {useCompactSeries} from './use-compact-series';

export const useTimelineModel = () => {
	const sequences = Internals.useSequenceManagerSequences();
	const compactSeries = useCompactSeries();
	const {canvasContent, compositions} = useContext(
		Internals.CompositionManager,
	);
	const videoConfig = Internals.useUnsafeVideoConfig();
	const {overrideIdToNodePathMappings} = useContext(
		Internals.OverrideIdsToNodePathsGettersContext,
	);

	const calculate = useTimelineCalculator();
	const calculation = useMemo(
		() =>
			calculate({
				sequences: videoConfig === null ? [] : sequences,
				overrideIdsToNodePaths: overrideIdToNodePathMappings,
				compositions,
				showConnectedCompositionChildren: compactSeries,
			}),
		[
			calculate,
			compactSeries,
			compositions,
			overrideIdToNodePathMappings,
			sequences,
			videoConfig,
		],
	);
	return {calculation, canvasContent, compactSeries, sequences, videoConfig};
};
