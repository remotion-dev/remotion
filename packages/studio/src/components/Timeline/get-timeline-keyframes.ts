import {EditorInternals} from '@remotion/sdk';
export type {KeyframeSourceFrame} from '@remotion/sdk';
export const {
	getCallbackKeyframeAtDisplayFrame,
	getKeyframeSourceFrame,
	getEasingSegmentIndex,
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframePlaybackRate,
	getKeyframeSegments,
	resolveKeyframeSourceFrame,
}: typeof EditorInternals = EditorInternals;
