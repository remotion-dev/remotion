import type {
	CanUpdateSequencePropSource,
	CanUpdateSequencePropStatus,
	VideoConfigValues,
} from 'remotion';
import {Internals} from 'remotion';

/**
 * Evaluates the `props` that `getNodeProps()` from @remotion/codemods returns,
 * so that source values such as `fps * 2` become numbers. The other functions
 * of this package accept the resulting statuses.
 */
export const getEditorPropStatuses = ({
	props,
	videoConfig,
}: {
	readonly props: Record<string, CanUpdateSequencePropSource>;
	/** The video config of the element. Without it, values that depend on it are reported as `computed`. */
	readonly videoConfig: VideoConfigValues | null;
}): Record<string, CanUpdateSequencePropStatus> => {
	return Internals.evaluateSourcePropStatuses(props, videoConfig);
};
