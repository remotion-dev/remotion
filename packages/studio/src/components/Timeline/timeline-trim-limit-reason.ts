import type {TimelineTrimLimitReason} from '@remotion/sdk';

export const timelineTrimLimitReasonTexts: Record<
	TimelineTrimLimitReason,
	string
> = {
	'keyframe-constraint': 'Keyframe constraint',
	'computed-keyframes': 'Computed keyframes',
	'computed-value': 'Computed value',
	'unknown-media-duration': 'Unknown media duration',
	'minimum-duration': 'Minimum duration',
	'transition-limit': 'Transition limit',
	'source-start': 'Source start',
	'source-end': 'Source end',
	'parent-edge': 'Parent edge',
	'composition-edge': 'Composition edge',
	'adjacent-clip': 'Adjacent clip',
	'content-end': 'Content end',
	'trim-limit': 'Trim limit',
};

export const getVisibleTimelineTrimLimitReason = (
	reason: TimelineTrimLimitReason | null,
): TimelineTrimLimitReason | null => {
	return reason === 'keyframe-constraint' ||
		reason === 'computed-keyframes' ||
		reason === 'computed-value' ||
		reason === 'unknown-media-duration' ||
		reason === 'transition-limit'
		? reason
		: null;
};
