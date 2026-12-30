// Chromium keeps a fade in its own layer during the initial delay
// and fully opaque stretches of the active interval. A CSS fade past its end can paint in flow,
// while a paused script effect with forwards fill still contributes.
export const hasApplicableAnimation = (
	element: Element,
	matches: (keyframe: ComputedKeyframe) => boolean,
) => {
	return element.getAnimations().some((animation) => {
		const {effect} = animation;
		if (
			!(effect instanceof KeyframeEffect) ||
			effect.target !== element ||
			effect.pseudoElement
		)
			return false;
		const {
			localTime,
			delay = 0,
			activeDuration,
			progress,
			endTime,
		} = effect.getComputedTiming();
		// Scroll and view timelines report percentages instead of milliseconds.
		// Use the browser's resolved progress when the timing units differ.
		const applies =
			animation instanceof CSSAnimation &&
			typeof localTime === 'number' &&
			typeof activeDuration === 'number' &&
			typeof endTime === 'number'
				? localTime < Math.min(endTime, delay + activeDuration)
				: progress !== null;
		return applies && effect.getKeyframes().some(matches);
	});
};
