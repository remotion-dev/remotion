import {EditorInternals} from '@remotion/sdk';

export type {PointerSessionEndReason} from '@remotion/sdk';

export const {
	isPointerSessionRelease,
	observePointerRelease,
	startCapturedPointerSession,
	startDeferredCapturedPointerSession,
}: typeof EditorInternals = EditorInternals;
