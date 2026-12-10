import {
	Internals,
	type CanUpdateSequencePropStatus,
	type CanUpdateSequencePropStatusKeyframed,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
	type SequenceRegistrationControls,
} from 'remotion';

export type VolumeCallbackTiming = NonNullable<
	SequenceRegistrationControls['volumeCallbackTiming']
>;
type Segment = {from: number; end: number; source: number; rate: number};
type SequenceSegment = Segment & {
	cumulativeRate: number;
	startsAt: number;
	loopTimelineRate: number;
	extendedFrames: number;
};

const cache = new WeakMap<VolumeCallbackTiming, Segment[]>();

export const getVolumeCallbackSegments = (
	timing: VolumeCallbackTiming,
): readonly Segment[] => {
	const cached = cache.get(timing);
	if (cached) return cached;
	const ancestors = [];
	for (
		let node: VolumeCallbackTiming['sequence'] | null = timing.sequence;
		node;
		node = node.parent
	)
		ancestors.push(node);
	let segments: SequenceSegment[] = [
		{
			from: 0,
			end: timing.compositionDuration,
			source: 0,
			rate: 1,
			cumulativeRate: 1,
			startsAt: 0,
			extendedFrames: 0,
			loopTimelineRate: 1,
		},
	];
	for (const node of ancestors.reverse()) {
		if (node.type === 'freeze') {
			segments = segments.map((segment) => ({
				...segment,
				source: node.frame,
				rate: 0,
			}));
			continue;
		}

		const next: SequenceSegment[] = [];
		for (const parent of segments) {
			const first =
				parent.rate === 0
					? parent.from
					: Math.max(
							parent.from,
							parent.from + (node.from - parent.source) / parent.rate,
						);
			const end =
				parent.rate === 0
					? parent.end
					: Math.min(
							parent.end,
							parent.from +
								(node.from + node.duration - parent.source) / parent.rate,
						);
			const initial =
				parent.source + (first - parent.from) * parent.rate - node.from;
			if (
				first >= end ||
				(parent.rate === 0 && (initial < 0 || initial >= node.duration))
			)
				continue;
			const period = node.loopPeriod ?? Infinity;
			const cumulativeRate = parent.cumulativeRate * node.rate;
			const loopTimelineRate = node.isLoopComponent
				? parent.cumulativeRate
				: parent.loopTimelineRate;
			let iteration = Math.max(0, Math.floor(initial / period));
			for (let from = first; from < end; iteration++) {
				const offset = iteration === 0 ? 0 : iteration * period;
				const until =
					parent.rate === 0
						? end
						: Math.min(
								end,
								parent.from +
									(node.from + offset + period - parent.source) / parent.rate,
							);
				if (until > from) {
					const source =
						(parent.source +
							(from - parent.from) * parent.rate -
							node.from -
							offset) *
							node.rate +
						node.trimBefore;
					next.push({
						from,
						end: until,
						source,
						rate: parent.rate * node.rate,
						cumulativeRate,
						loopTimelineRate,
						startsAt: -(
							Math.max(0, -parent.startsAt - node.from - offset) * node.rate +
							node.trimBefore
						),
						extendedFrames:
							node.loopPeriod === null
								? parent.extendedFrames * node.rate
								: Internals.getExtendedVolumeFrameOffset(
										node.loopPeriod * node.rate,
										iteration,
										cumulativeRate,
										loopTimelineRate,
									),
					});
				}

				from = until;
			}
		}

		segments = next;
	}

	const result: Segment[] = [];
	for (const segment of segments) {
		const {from, end, rate, source, startsAt} = segment;
		const period = timing.mediaLoopPeriod;
		if (
			timing.behavior === 'extend' ||
			period === null ||
			!Number.isFinite(period)
		) {
			result.push({
				from,
				end,
				rate,
				source:
					source +
					startsAt +
					(timing.behavior === 'extend' ? segment.extendedFrames : 0),
			});
			continue;
		}

		if (period <= 0) continue;
		let iteration = Math.floor(source / period);
		for (let start = from; start < end; iteration++) {
			const local = source + (start - from) * rate;
			const until =
				rate === 0
					? end
					: Math.min(end, from + ((iteration + 1) * period - source) / rate);
			if (until > start) {
				result.push({
					from: start,
					end: until,
					source: Internals.getRepeatedVolumeFrame(
						local,
						startsAt,
						local - iteration * period,
					),
					rate,
				});
			}

			start = until;
		}
	}

	// Adjacent iterations of an extended curve can have one continuous clock.
	// Keep their authored easing segment selectable across the loop boundary.
	const continuous: Segment[] = [];
	for (const segment of result) {
		const previous = continuous.at(-1);
		if (
			previous &&
			previous.end === segment.from &&
			previous.rate === segment.rate &&
			Math.abs(
				previous.source +
					(segment.from - previous.from) * previous.rate -
					segment.source,
			) <=
				Number.EPSILON * Math.max(1, Math.abs(segment.source)) * 4
		) {
			previous.end = segment.end;
		} else {
			continuous.push(segment);
		}
	}

	cache.set(timing, continuous);
	return continuous;
};

export const getStudioSequencePropStatus = (
	statuses: PropStatuses,
	path: SequencePropsSubscriptionKey,
	key: string,
	timing: VolumeCallbackTiming | null,
): CanUpdateSequencePropStatus | null => {
	const source = statuses[Internals.makeSequencePropsSubscriptionKey(path)];
	if (
		key === 'volume' &&
		timing &&
		source?.canUpdate &&
		source.props[key]?.status === 'keyframed' &&
		source.props[key].keyframeSyntax === 'frame-callback'
	) {
		const status = Internals.evaluateSourcePropStatusesWithCallbacks(
			source.props,
			path.videoConfigValues,
		)[key];
		if (status.status === 'keyframed') {
			const mountedStatus = {...status, volumeCallbackTiming: timing};
			return mountedStatus;
		}
	}

	return Internals.getPropStatusesCtx(statuses, path)?.[key] ?? null;
};

export const getCallbackTiming = (
	status: CanUpdateSequencePropStatusKeyframed,
): VolumeCallbackTiming | null =>
	'volumeCallbackTiming' in status
		? (status.volumeCallbackTiming as VolumeCallbackTiming)
		: null;
