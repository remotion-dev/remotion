import type {
	CanUpdateSequencePropSource,
	CanUpdateSequencePropStatus,
	VideoConfigValues,
} from 'remotion';
import {Internals} from 'remotion';

/**
 * Converts the props that `getNodeProps()` from @remotion/codemods reports
 * into the statuses that the keyframe functions accept. Frames and values
 * written as expressions such as `fps * 2` become numbers.
 */
export const getEditorPropStatuses = ({
	props,
	videoConfig,
}: {
	readonly props: Record<string, CanUpdateSequencePropSource>;
	/** Of the composition that the sequence is rendered in. */
	readonly videoConfig: VideoConfigValues | null;
}): Record<string, CanUpdateSequencePropStatus> =>
	Internals.evaluateSourcePropStatuses(props, videoConfig);
