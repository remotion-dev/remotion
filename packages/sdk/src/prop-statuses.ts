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
	includeCallbackKeyframes,
}: {
	readonly props: Record<string, CanUpdateSequencePropSource>;
	/** The video config of the element. Without it, values that depend on it are reported as `computed`. */
	readonly videoConfig: VideoConfigValues | null;
	/**
	 * Whether keyframes inside a callback, such as `volume={(f) => interpolate(f, ...)}`,
	 * are reported as `keyframed` instead of `computed`. Their frames are in the clock of
	 * the callback, so pass the full `EditorLayer` as `track` to the keyframe functions.
	 */
	readonly includeCallbackKeyframes: boolean;
}): Record<string, CanUpdateSequencePropStatus> => {
	return includeCallbackKeyframes
		? Internals.evaluateSourcePropStatusesWithCallbacks(props, videoConfig)
		: Internals.evaluateSourcePropStatuses(props, videoConfig);
};
