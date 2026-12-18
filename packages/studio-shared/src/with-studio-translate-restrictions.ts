import type {CanUpdateSequencePropSource} from 'remotion';

export const withStudioTranslateRestrictions = (
	props: Record<string, CanUpdateSequencePropSource>,
): Record<string, CanUpdateSequencePropSource> => {
	const status = props['style.translate'];
	if (
		status?.status === 'static' &&
		status.canKeyframe !== false &&
		typeof status.codeValue === 'string' &&
		status.codeValue.includes('%')
	) {
		return {...props, 'style.translate': {...status, canKeyframe: false}};
	}

	if (
		status?.status === 'keyframed' &&
		status.keyframes.some(
			({value}) => typeof value === 'string' && value.includes('%'),
		)
	) {
		return {...props, 'style.translate': {status: 'computed'}};
	}

	return props;
};
