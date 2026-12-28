/** Why a trimmed edge cannot go farther. The application writes the text. */
export type TimelineTrimLimitReason =
	| 'keyframe-constraint'
	| 'computed-keyframes'
	| 'computed-value'
	| 'unknown-media-duration'
	| 'minimum-duration'
	| 'transition-limit'
	| 'source-start'
	| 'source-end'
	| 'parent-edge'
	| 'composition-edge'
	| 'adjacent-clip'
	| 'content-end'
	| 'trim-limit';

export const getTimelineTrimLimitReason = (
	value: number,
	candidates: readonly (readonly [number, TimelineTrimLimitReason | null])[],
): TimelineTrimLimitReason | null => {
	if (!Number.isFinite(value)) {
		return null;
	}

	return (
		candidates.find(
			([limit, reason]) =>
				reason !== null &&
				Number.isFinite(limit) &&
				Math.abs(value - limit) <=
					Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(limit)) * 8,
		)?.[1] ?? 'trim-limit'
	);
};
