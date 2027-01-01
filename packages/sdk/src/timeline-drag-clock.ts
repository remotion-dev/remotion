import type {EditorLayer} from './get-timeline-sequence-sort-key';

type Mapping = NonNullable<
	NonNullable<EditorLayer['sequence']['timelineClock']>['parent']
>;

// Pointer motion is measured in composition frames. Convert both ends of
// the drag using the clock captured at pointer-down, even during HMR.
export type ParentClock = number | {mapping: Mapping; anchor: number};

export const getParentClock = (
	track: EditorLayer,
	anchor: number,
): ParentClock => {
	const mapping = track.sequence.timelineClock?.parent;
	return mapping ? {mapping, anchor} : track.keyframePlaybackRate;
};

export const toParentDelta = (clock: ParentClock, delta: number) => {
	if (typeof clock === 'number') return delta * clock;
	return (
		clock.mapping.toLocal(clock.anchor + delta) -
		clock.mapping.toLocal(clock.anchor)
	);
};

export const toCompositionDelta = (clock: ParentClock, delta: number) => {
	if (typeof clock === 'number') return delta / clock;
	if (delta === 0) return 0;
	return (
		clock.mapping.toComposition(clock.mapping.toLocal(clock.anchor) + delta) -
		clock.anchor
	);
};
