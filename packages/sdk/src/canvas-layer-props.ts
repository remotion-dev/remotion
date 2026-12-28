import type {CanUpdateSequencePropStatus, TSequence} from 'remotion';
import {Internals} from 'remotion';
import {getSelectedOutlineActiveSchema} from './active-schema';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './keyframe-frames';
import {
	getKeyframeRanges,
	getLayerKeyframeTiming,
	withKeyframeTiming,
} from './keyframe-ranges';
import type {EditorOptimisticValue} from './optimistic-value';
import type {EditorSequencePropStatusResolver} from './sequence-props-change';

export type CanvasLayerInput = Pick<
	EditorLayer,
	'nodePathInfo' | 'keyframeDisplayOffset' | 'keyframePlaybackRate'
> & {
	readonly sequence: Pick<TSequence, 'controls'>;
};

export type CanvasLayerOptimisticValuesResolver =
	| ((
			nodePathInfo: SequenceNodePathInfo,
	  ) => Record<string, EditorOptimisticValue>)
	| null;

export const getCanvasLayerProps = ({
	layer: {nodePathInfo, keyframeDisplayOffset, keyframePlaybackRate, sequence},
	frame,
	keys,
	getSequencePropStatuses,
	getOptimisticValues,
}: {
	readonly layer: CanvasLayerInput;
	readonly frame: number;
	readonly keys: readonly string[];
	readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
	readonly getOptimisticValues: CanvasLayerOptimisticValuesResolver;
}) => {
	const {controls} = sequence;
	if (nodePathInfo === null || controls === null) {
		return null;
	}

	const sourcePropStatuses = getSequencePropStatuses(nodePathInfo, keys);
	const evaluatedPropStatuses =
		sourcePropStatuses === null
			? undefined
			: Internals.evaluateSourcePropStatuses(
					sourcePropStatuses,
					controls.videoConfigValues,
				);
	const keyframeTiming = getLayerKeyframeTiming(sequence as TSequence);
	const propStatuses: Record<string, CanUpdateSequencePropStatus> | undefined =
		evaluatedPropStatuses && keyframeTiming
			? Object.fromEntries(
					Object.entries(evaluatedPropStatuses).map(([key, status]) => [
						key,
						withKeyframeTiming(status, keyframeTiming),
					]),
				)
			: evaluatedPropStatuses;
	const firstKeyframedStatus = Object.values(propStatuses ?? {}).find(
		(status) => status.status === 'keyframed',
	);
	const localFrame =
		firstKeyframedStatus && getKeyframeRanges(firstKeyframedStatus)
			? getKeyframeLocalFrame(
					getKeyframeSourceFrame({
						displayFrame: frame,
						keyframeDisplayOffset,
						keyframePlaybackRate,
						propStatus: firstKeyframedStatus,
					}),
					firstKeyframedStatus,
				)
			: (frame - keyframeDisplayOffset) * keyframePlaybackRate;
	const optimisticValues = getOptimisticValues?.(nodePathInfo) ?? {};
	const runtimeValues = controls.runtimeValues.getSnapshot();
	const activeSchema = getSelectedOutlineActiveSchema({
		schema: controls.schema,
		currentRuntimeValueDotNotation: runtimeValues,
		dragOverrides: optimisticValues,
		propStatus: propStatuses,
		frame: localFrame,
	});

	return {
		nodePathInfo,
		controls,
		propStatuses,
		keyframeDisplayOffset: getKeyframeDisplayOffset({
			propStatus: firstKeyframedStatus ?? null,
			keyframeDisplayOffset,
			keyframePlaybackRate,
		}),
		localFrame,
		optimisticValues,
		runtimeValues,
		activeSchema,
	};
};
