import {EditorInternals} from '@remotion/sdk';

export type LayerKeyframeTiming = NonNullable<
	ReturnType<typeof EditorInternals.getLayerKeyframeTiming>
>;
export const {
	getLayerKeyframeTiming,
	getKeyframeRanges,
	getStudioSequencePropStatus,
	isCallbackKey,
	withKeyframeTiming,
}: typeof EditorInternals = EditorInternals;
