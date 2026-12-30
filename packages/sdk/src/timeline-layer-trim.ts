import {stringifySequenceSubscriptionKey} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropSource,
	CanUpdateSequencePropsResponseTrue,
	InteractivitySchema,
	PlaybackRate,
	PropStatuses,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {EditorOptimisticValuesSetOptions} from './editor-controller';
import {findEditorLayers} from './find-layers';
import {getTimelineSequenceNaturalDuration} from './get-timeline-sequence-natural-duration';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {
	getEffectiveSequenceTimingValues,
	getTimelineSequenceTimingLimits,
	getTransitionSeriesDurationLimits,
	getTrimPlaybackRate,
	type TimelineSequenceTimingLimits,
} from './get-timeline-sequence-timing-limits';
import {
	getEditorSequenceSelectionKey,
	type EditorSelectionItem,
} from './selection';
import {
	getTimelineLayerTrimEndReason,
	getTimelineLayerTrimStartReason,
	isCascadingSequence,
	isTimelineSequenceLeftEdgeDraggable,
	type TimelineLayerTrimReason,
} from './sequence-actions';
import type {EditorSequencePropChange} from './sequence-props-change';
import {
	getParentClock,
	toCompositionDelta,
	toParentDelta,
	type ParentClock,
} from './timeline-drag-clock';
import {
	getTimelineTrimLimitReason,
	type TimelineTrimLimitReason,
} from './timeline-trim-limit-reason';
import {normalizeNumber} from './translate-value';

/** The length of a video or audio layer and how far its end can go, in frames of the composition. */
export type TimelineSequenceMediaDurationDragLimits = {
	readonly initialDuration: number;
	readonly maximumDuration: number;
};

// `durationInFrames` is measured in the child clock, so parent-frame drags are
// converted through `playbackRate`.
export type TimelineSequenceEndField = {
	readonly fieldKey: 'durationInFrames';
	readonly trimBefore: number;
	readonly playbackRate: PlaybackRate;
};

type TimelineSequenceDurationDragTargetBase = {
	readonly parentPlaybackRate: ParentClock;
	readonly fileName: string;
	readonly initialDuration: number;
	readonly maximumDuration: number;
	readonly minimumDuration: number;
	readonly minimumDurationReason: TimelineTrimLimitReason;
	readonly maximumDurationReason: TimelineTrimLimitReason;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly schema: InteractivitySchema;
	readonly endField: TimelineSequenceEndField;
};

export type TimelineSequenceDurationDragTarget =
	| TimelineSequenceDurationDragTargetBase
	| (TimelineSequenceDurationDragTargetBase & {
			readonly naturalDuration: number;
			readonly initiallyExplicit: boolean;
	  });

type TimelineSequenceDurationDragChange = {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	value: unknown;
	defaultValue: string | null;
	schema: InteractivitySchema;
};

export const getTimelineSequenceEndField = ({
	sequence,
	runtimeValues,
}: {
	readonly sequence: TSequence;
	readonly runtimeValues: Readonly<Record<string, unknown>>;
}): TimelineSequenceEndField => {
	const playbackRate =
		sequence.playbackRateCurve?.rate ??
		getTrimPlaybackRate({sequence, runtimeValues});
	const trimBefore =
		typeof runtimeValues.trimBefore === 'number' ? runtimeValues.trimBefore : 0;
	return {fieldKey: 'durationInFrames', trimBefore, playbackRate};
};

export const getTimelineSequenceEndFieldValue = ({
	endField,
	durationInFrames,
}: {
	readonly endField: TimelineSequenceEndField;
	readonly durationInFrames: number;
}) => {
	// Written to code, so drop floating point noise from the rate
	// conversion, e.g. 21.099999999999998 for a 1.1 playback rate.
	return normalizeNumber(
		NoReactInternals.getPlaybackPosition(
			endField.playbackRate,
			durationInFrames,
		),
	);
};

export const getTimelineSequenceDurationDragValue = ({
	initialDuration,
	deltaFrames,
	maximumDuration,
	minimumDuration = 1,
}: {
	readonly initialDuration: number;
	readonly deltaFrames: number;
	readonly maximumDuration: number;
	readonly minimumDuration?: number;
}) =>
	Math.min(
		maximumDuration,
		Math.max(minimumDuration, initialDuration + deltaFrames),
	);

const getTimelineSequenceDurationDragChanges = ({
	targets,
	deltaFrames,
}: {
	readonly targets: readonly TimelineSequenceDurationDragTarget[];
	readonly deltaFrames: number;
}): TimelineSequenceDurationDragChange[] => {
	return targets.flatMap((target) => {
		const nextValue = getTimelineSequenceDurationDragValue({
			initialDuration: target.initialDuration,
			deltaFrames: toParentDelta(target.parentPlaybackRate, deltaFrames),
			maximumDuration: target.maximumDuration,
			minimumDuration: target.minimumDuration,
		});

		const restoreInferredDuration =
			'naturalDuration' in target && nextValue === target.naturalDuration;
		if (
			deltaFrames === 0 ||
			(restoreInferredDuration && !target.initiallyExplicit) ||
			(!restoreInferredDuration && nextValue === target.initialDuration)
		) {
			return [];
		}

		return [
			{
				fileName: target.fileName,
				nodePath: target.nodePath,
				fieldKey: target.endField.fieldKey,
				value: restoreInferredDuration
					? undefined
					: getTimelineSequenceEndFieldValue({
							endField: target.endField,
							durationInFrames: nextValue,
						}),
				defaultValue: null,
				schema: target.schema,
			},
		];
	});
};

type TimelineSequenceEndTrimTarget = {
	readonly target: TimelineSequenceDurationDragTarget;
	readonly nodePathInfo: SequenceNodePathInfo;
	/** The end of the layer in the timeline when the trim starts, in frames of the composition. */
	readonly timelineEnd: number;
};

const getTimelineSequenceEndTrimTargets = ({
	draggedNodePathInfo,
	getMediaDurationDragLimits,
	selectedItems,
	sequences,
	tracks,
	propStatuses,
	timelineDurationInFrames,
	getMediaDurationInSeconds,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly getMediaDurationDragLimits:
		| ((
				nodePathInfo: SequenceNodePathInfo,
		  ) => TimelineSequenceMediaDurationDragLimits | null)
		| null;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: readonly TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames: number;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}):
	| {readonly targets: TimelineSequenceEndTrimTarget[]}
	| {
			readonly reason: TimelineLayerTrimReason;
			readonly nodePathInfo: SequenceNodePathInfo;
	  } => {
	const draggedSelectionKey =
		getEditorSequenceSelectionKey(draggedNodePathInfo);
	const selectedSequenceItems = selectedItems.filter(
		(item): item is EditorSelectionItem & {type: 'sequence'} =>
			item.type === 'sequence',
	);
	const draggedItemIsSelected = selectedSequenceItems.some(
		(item) =>
			getEditorSequenceSelectionKey(item.nodePathInfo) === draggedSelectionKey,
	);

	if (
		draggedItemIsSelected &&
		selectedSequenceItems.length !== selectedItems.length
	) {
		return {reason: 'mixed-selection', nodePathInfo: draggedNodePathInfo};
	}

	const targetNodePathInfos =
		draggedItemIsSelected && selectedSequenceItems.length > 1
			? selectedSequenceItems.map((item) => item.nodePathInfo)
			: [draggedNodePathInfo];
	const targets = new Map<string, TimelineSequenceEndTrimTarget>();
	const targetTracks = findEditorLayers({
		layers: tracks,
		nodePathInfos: targetNodePathInfos,
	});

	for (const [index, nodePathInfo] of targetNodePathInfos.entries()) {
		const track = targetTracks[index];
		const originalSequence = track
			? sequences.find((sequence) => sequence.id === track.sequence.id)
			: null;
		if (!track || !track.nodePathInfo || !originalSequence) {
			return {reason: 'not-linked-to-source', nodePathInfo};
		}

		const nodePath = track.nodePathInfo.sequenceSubscriptionKey;
		const trimReason = getTimelineLayerTrimEndReason({
			track: {
				sequence: originalSequence,
				nodePathInfo: track.nodePathInfo,
			},
			propStatuses:
				Internals.getPropStatusesCtx(propStatuses, nodePath) ?? null,
		});
		if (trimReason !== null) {
			return {reason: trimReason, nodePathInfo: track.nodePathInfo};
		}

		const {controls} = originalSequence;
		if (!controls) {
			return {
				reason: 'not-linked-to-source',
				nodePathInfo: track.nodePathInfo,
			};
		}

		const endField = getTimelineSequenceEndField({
			sequence: originalSequence,
			runtimeValues: getEffectiveSequenceTimingValues({
				sequence: originalSequence,
				propStatus:
					Internals.getPropStatusesCtx(propStatuses, nodePath) ?? null,
			}),
		});

		const key = stringifySequenceSubscriptionKey(nodePath);
		if (!targets.has(key)) {
			// A looped media item repeats its source, so its natural length does
			// not cap the duration.
			const isMedia =
				(originalSequence.type === 'audio' ||
					originalSequence.type === 'video') &&
				!originalSequence.loopDisplay;
			const mediaDurationDragLimits =
				isMedia && getMediaDurationDragLimits
					? getMediaDurationDragLimits(nodePathInfo)
					: null;
			if (isMedia && getMediaDurationDragLimits && !mediaDurationDragLimits) {
				return {
					reason: 'unknown-media-duration',
					nodePathInfo: track.nodePathInfo,
				};
			}

			const timingLimits = getTimelineSequenceTimingLimits({
				getMediaDurationInSeconds,
				propStatuses,
				movingSequenceIds: null,
				track,
				tracks,
				sequences,
				timelineDurationInFrames,
			});
			const {minimumDuration} = timingLimits;
			const visibleEnd = Math.min(
				track.sequence.from + track.sequence.duration,
				timelineDurationInFrames,
			);
			const startClock = getParentClock(track, track.cascadedStart);
			const visibleDuration = toParentDelta(
				startClock,
				visibleEnd - track.cascadedStart,
			);
			const initialDuration = mediaDurationDragLimits
				? toParentDelta(startClock, mediaDurationDragLimits.initialDuration)
				: originalSequence.autoDuration
					? visibleDuration
					: Math.min(originalSequence.duration, visibleDuration);
			const naturalDuration = getTimelineSequenceNaturalDuration({
				sequence: originalSequence,
				sequences,
			});
			let parentDurationLimit = Infinity;
			if (naturalDuration !== null) {
				let ancestor: TSequence | undefined = originalSequence;
				while (ancestor) {
					const parentId: string | null = ancestor.parent;
					ancestor = sequences.find((candidate) => candidate.id === parentId);
					if (ancestor) {
						const parentTrack = tracks.find(
							(candidate) => candidate.sequence.id === parentId,
						);
						if (parentTrack) {
							parentDurationLimit = Math.min(
								parentDurationLimit,
								toParentDelta(
									startClock,
									parentTrack.sequence.from +
										parentTrack.sequence.duration -
										track.cascadedStart,
								),
							);
						}
					}
				}
			}

			const mediaMaximumDuration = mediaDurationDragLimits
				? Math.max(
						initialDuration,
						toParentDelta(startClock, mediaDurationDragLimits.maximumDuration),
					)
				: Infinity;
			const compositionMaximumDuration = toParentDelta(
				startClock,
				timelineDurationInFrames - track.cascadedStart,
			);
			const naturalMaximumDuration =
				naturalDuration !== null && naturalDuration >= minimumDuration
					? naturalDuration
					: Infinity;
			const constrainedMaximumDuration = Math.min(
				timingLimits.maximumDuration,
				mediaMaximumDuration,
				compositionMaximumDuration,
				naturalMaximumDuration,
				parentDurationLimit,
			);
			const maximumDuration = Math.max(
				minimumDuration,
				constrainedMaximumDuration,
			);

			targets.set(key, {
				nodePathInfo: track.nodePathInfo,
				timelineEnd: visibleEnd,
				target: {
					parentPlaybackRate: getParentClock(track, visibleEnd),
					fileName: nodePath.absolutePath,
					initialDuration,
					maximumDuration,
					minimumDurationReason: timingLimits.limitReasons.minimumDuration,
					maximumDurationReason: getTimelineTrimLimitReason(maximumDuration, [
						[
							timingLimits.maximumDuration,
							timingLimits.limitReasons.maximumDuration,
						],
						[mediaMaximumDuration, 'source-end'],
						[compositionMaximumDuration, 'composition-edge'],
						[naturalMaximumDuration, 'content-end'],
						[parentDurationLimit, 'parent-edge'],
					]),
					...(naturalDuration !== null && maximumDuration === naturalDuration
						? {
								naturalDuration,
								initiallyExplicit: !originalSequence.autoDuration,
							}
						: {}),
					// Include frames hidden by ancestors and retain one visible timeline frame.
					minimumDuration,
					nodePath,
					schema: controls.schema,
					endField,
				},
			});
		}
	}

	return {targets: [...targets.values()]};
};

export const getTimelineSequenceDurationDragTargets = ({
	draggedNodePathInfo,
	draggedSequenceMediaDurationDragLimits,
	selectedSequenceMediaDurationDragLimits,
	...options
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly draggedSequenceMediaDurationDragLimits: TimelineSequenceMediaDurationDragLimits | null;
	readonly selectedSequenceMediaDurationDragLimits: ReadonlyMap<
		string,
		TimelineSequenceMediaDurationDragLimits | null
	> | null;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: readonly TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames: number;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}): TimelineSequenceDurationDragTarget[] | null => {
	const draggedSelectionKey =
		getEditorSequenceSelectionKey(draggedNodePathInfo);
	const result = getTimelineSequenceEndTrimTargets({
		...options,
		draggedNodePathInfo,
		getMediaDurationDragLimits: (nodePathInfo) => {
			const selectionKey = getEditorSequenceSelectionKey(nodePathInfo);
			return selectionKey === draggedSelectionKey
				? draggedSequenceMediaDurationDragLimits
				: (selectedSequenceMediaDurationDragLimits?.get(selectionKey) ?? null);
		},
	});
	return 'reason' in result ? null : result.targets.map(({target}) => target);
};

export type TimelineSequenceLeftEdgeDragTarget = {
	readonly parentPlaybackRate: ParentClock;
	readonly fileName: string;
	readonly initialDuration: number;
	readonly initialFrom: number;
	readonly initialTrimBefore: number;
	readonly minimumDuration: number;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly playbackRate: PlaybackRate;
	readonly positionField: 'from' | null;
	// Series trims resize the previous clip; positioned Track clips roll both edges.
	readonly ripplePrevious: TimelineSequenceDurationDragTarget | null;
	// A cascading roll preserves the incoming source out by moving its source in.
	readonly rollingDuration: TimelineSequenceDurationDragTarget | null;
	readonly sourceOnlyLimits: {
		// Negative offsets use the hidden prefix by moving the child's start.
		readonly minimumSourceOffset: number;
		readonly maximumSourceOffset: number;
		readonly minimumReason: TimelineTrimLimitReason;
		readonly maximumReason: TimelineTrimLimitReason;
		readonly adjustDuration: boolean;
		readonly requiresExplicitDuration: boolean;
	} | null;
	readonly timingLimits: TimelineSequenceTimingLimits | null;
	readonly schema: InteractivitySchema;
};

const canUpdateDurationInFrames = ({
	propStatuses,
	nodePath,
}: {
	readonly propStatuses: PropStatuses;
	readonly nodePath: SequencePropsSubscriptionKey;
}) => {
	const status = Internals.getPropStatusesCtx(propStatuses, nodePath)
		?.durationInFrames?.status;

	return status === 'static';
};

const canUpdateFrom = ({
	propStatuses,
	nodePath,
}: {
	readonly propStatuses: PropStatuses;
	readonly nodePath: SequencePropsSubscriptionKey;
}) => {
	const status = Internals.getPropStatusesCtx(propStatuses, nodePath)?.from
		?.status;

	return status === 'static';
};

export const canUpdateTrimBefore = ({
	propStatuses,
	nodePath,
}: {
	readonly propStatuses: PropStatuses;
	readonly nodePath: SequencePropsSubscriptionKey;
}) => {
	const status = Internals.getPropStatusesCtx(propStatuses, nodePath)
		?.trimBefore?.status;

	return status === 'static';
};

export const getTimelineSequenceLeftEdgeDragDelta = ({
	initialDuration,
	initialTrimBefore,
	deltaFrames,
	playbackRate,
	minimumDuration = 1,
}: {
	readonly initialDuration: number;
	readonly initialTrimBefore: number;
	readonly deltaFrames: number;
	readonly playbackRate: PlaybackRate;
	readonly minimumDuration?: number;
}) => {
	const minDeltaFrames = NoReactInternals.getPlaybackDuration(
		playbackRate,
		-initialTrimBefore,
		0,
	);
	const maxDeltaFrames = initialDuration - minimumDuration;

	return Math.max(minDeltaFrames, Math.min(deltaFrames, maxDeltaFrames));
};

export const getTimelineSequenceLeftEdgeDragValues = ({
	initialDuration,
	initialFrom,
	initialTrimBefore,
	deltaFrames,
	playbackRate,
	minimumDuration = 1,
	trimBeforeOnly = false,
}: {
	readonly initialDuration: number;
	readonly initialFrom: number;
	readonly initialTrimBefore: number;
	readonly deltaFrames: number;
	readonly playbackRate: PlaybackRate;
	readonly minimumDuration?: number;
	readonly trimBeforeOnly?: boolean;
}) => {
	const clampedDeltaFrames = trimBeforeOnly
		? Math.max(
				NoReactInternals.getPlaybackDuration(
					playbackRate,
					-initialTrimBefore,
					0,
				),
				-deltaFrames,
			)
		: getTimelineSequenceLeftEdgeDragDelta({
				initialDuration,
				initialTrimBefore,
				deltaFrames,
				playbackRate,
				minimumDuration,
			});

	return {
		durationInFrames: trimBeforeOnly
			? initialDuration
			: initialDuration - clampedDeltaFrames,
		from: trimBeforeOnly ? initialFrom : initialFrom + clampedDeltaFrames,
		// Division and multiplication by playbackRate may not cancel exactly.
		trimBefore:
			clampedDeltaFrames ===
			NoReactInternals.getPlaybackDuration(playbackRate, -initialTrimBefore, 0)
				? 0
				: normalizeNumber(
						initialTrimBefore +
							NoReactInternals.getPlaybackPosition(
								playbackRate,
								clampedDeltaFrames,
							),
					),
	};
};

export const getTimelineSequenceLeftEdgeDragValuesForTarget = ({
	target,
	deltaFrames,
	trimBeforeOnly,
}: {
	readonly target: TimelineSequenceLeftEdgeDragTarget;
	readonly deltaFrames: number;
	readonly trimBeforeOnly: boolean;
}) => {
	if (deltaFrames === 0) {
		return {
			durationInFrames: target.initialDuration,
			from: target.initialFrom,
			trimBefore: target.initialTrimBefore,
		};
	}

	if (trimBeforeOnly && target.sourceOnlyLimits) {
		const limits = target.sourceOnlyLimits;
		const sourceOffset = Math.max(
			limits.minimumSourceOffset,
			Math.min(
				limits.maximumSourceOffset,
				target.initialTrimBefore -
					NoReactInternals.getPlaybackPosition(
						target.playbackRate,
						toParentDelta(target.parentPlaybackRate, deltaFrames),
					),
			),
		);
		const fromShift = Math.max(
			0,
			NoReactInternals.getPlaybackDuration(
				target.playbackRate,
				-sourceOffset,
				target.initialDuration,
			),
		);
		return {
			from: target.initialFrom + fromShift,
			durationInFrames:
				target.initialDuration - (limits.adjustDuration ? fromShift : 0),
			trimBefore: normalizeNumber(Math.max(0, sourceOffset)),
		};
	}

	if (target.rollingDuration && target.ripplePrevious) {
		const outgoing = target.ripplePrevious;
		// The incoming source out and timeline end stay fixed. Its duration limits
		// for a fixed source in do not apply when duration and source in move together.
		const appliedDelta = Math.max(
			toCompositionDelta(
				outgoing.parentPlaybackRate,
				outgoing.minimumDuration - outgoing.initialDuration,
			),
			toCompositionDelta(
				target.parentPlaybackRate,
				NoReactInternals.getPlaybackDuration(
					target.playbackRate,
					-target.initialTrimBefore,
					0,
				),
			),
			Math.min(
				deltaFrames,
				toCompositionDelta(
					outgoing.parentPlaybackRate,
					outgoing.maximumDuration - outgoing.initialDuration,
				),
				toCompositionDelta(
					target.parentPlaybackRate,
					target.initialDuration - target.minimumDuration,
				),
			),
		);
		return {
			durationInFrames:
				target.initialDuration -
				toParentDelta(target.parentPlaybackRate, appliedDelta),
			from:
				target.initialFrom +
				toParentDelta(target.parentPlaybackRate, appliedDelta),
			trimBefore: normalizeNumber(
				Math.max(
					0,
					target.initialTrimBefore +
						NoReactInternals.getPlaybackPosition(
							target.playbackRate,
							toParentDelta(target.parentPlaybackRate, appliedDelta),
						),
				),
			),
		};
	}

	// Track rolling edits share one delta so neither edge can clamp independently.
	const previous = target.positionField !== null ? target.ripplePrevious : null;
	const sharedDeltaFrames = previous
		? Math.max(
				toCompositionDelta(
					previous.parentPlaybackRate,
					previous.minimumDuration - previous.initialDuration,
				),
				Math.min(
					toCompositionDelta(
						previous.parentPlaybackRate,
						previous.maximumDuration - previous.initialDuration,
					),
					deltaFrames,
				),
			)
		: deltaFrames;
	const localDeltaFrames = toParentDelta(
		target.parentPlaybackRate,
		sharedDeltaFrames,
	);
	// Only trims that started inside the parent are constrained to its start.
	// Other source-only and cascading trims do not change `from`.
	let clampedDeltaFrames =
		!trimBeforeOnly && target.positionField !== null && target.initialFrom >= 0
			? Math.max(-target.initialFrom, localDeltaFrames)
			: localDeltaFrames;

	// A left trim keeps the right edge fixed. Apply keyframe duration bounds
	// separately from spatial/source end bounds, which constrain the right edge.
	if (target.timingLimits) {
		clampedDeltaFrames = trimBeforeOnly
			? Math.min(
					NoReactInternals.getPlaybackDuration(
						target.playbackRate,
						target.initialTrimBefore - target.timingLimits.minimumTrimBefore,
						target.initialDuration,
					),
					Math.max(
						NoReactInternals.getPlaybackDuration(
							target.playbackRate,
							target.initialTrimBefore - target.timingLimits.maximumTrimBefore,
							target.initialDuration,
						),
						clampedDeltaFrames,
					),
				)
			: Math.min(
					target.initialDuration -
						target.timingLimits.keyframes.minimumDuration,
					Math.max(
						target.initialDuration -
							target.timingLimits.keyframes.maximumDuration,
						target.positionField === null
							? -Infinity
							: target.timingLimits.minimumFrom - target.initialFrom,
						clampedDeltaFrames,
					),
				);
	}

	return getTimelineSequenceLeftEdgeDragValues({
		initialDuration: target.initialDuration,
		initialFrom: target.initialFrom,
		initialTrimBefore: target.initialTrimBefore,
		deltaFrames: clampedDeltaFrames,
		playbackRate: target.playbackRate,
		minimumDuration: target.minimumDuration,
		trimBeforeOnly,
	});
};

export const getTimelineSequenceLeftEdgeDragChanges = ({
	targets,
	deltaFrames,
	trimBeforeOnly = false,
}: {
	readonly targets: readonly TimelineSequenceLeftEdgeDragTarget[];
	readonly deltaFrames: number;
	readonly trimBeforeOnly?: boolean;
}): TimelineSequenceDurationDragChange[] => {
	return targets.flatMap((target) => {
		const nextValues = getTimelineSequenceLeftEdgeDragValuesForTarget({
			target,
			deltaFrames,
			trimBeforeOnly,
		});
		const changes: TimelineSequenceDurationDragChange[] = [];
		if (target.ripplePrevious && !trimBeforeOnly) {
			const previous = target.ripplePrevious;
			const appliedDelta =
				target.positionField === null && target.rollingDuration === null
					? deltaFrames
					: toCompositionDelta(
							target.parentPlaybackRate,
							nextValues.from - target.initialFrom,
						);
			const nextDuration = getTimelineSequenceDurationDragValue({
				initialDuration: previous.initialDuration,
				deltaFrames: toParentDelta(previous.parentPlaybackRate, appliedDelta),
				maximumDuration: previous.maximumDuration,
				minimumDuration: previous.minimumDuration,
			});
			if (nextDuration !== previous.initialDuration) {
				changes.push({
					fileName: previous.fileName,
					nodePath: previous.nodePath,
					fieldKey: previous.endField.fieldKey,
					value: getTimelineSequenceEndFieldValue({
						endField: previous.endField,
						durationInFrames: nextDuration,
					}),
					defaultValue: null,
					schema: previous.schema,
				});
			}

			if (target.positionField === null && target.rollingDuration === null) {
				return changes;
			}
		}

		if (
			target.positionField !== null &&
			nextValues.from !== target.initialFrom
		) {
			changes.push({
				fileName: target.fileName,
				nodePath: target.nodePath,
				fieldKey: target.positionField,
				value: nextValues.from,
				defaultValue: '0',
				schema: target.schema,
			});
		}

		if (
			nextValues.durationInFrames !== target.initialDuration ||
			(trimBeforeOnly &&
				target.sourceOnlyLimits?.requiresExplicitDuration &&
				(nextValues.from !== target.initialFrom ||
					nextValues.trimBefore !== target.initialTrimBefore))
		) {
			changes.push({
				fileName: target.fileName,
				nodePath: target.nodePath,
				fieldKey: 'durationInFrames',
				value: normalizeNumber(
					NoReactInternals.getPlaybackPosition(
						target.playbackRate,
						nextValues.durationInFrames,
					),
				),
				defaultValue: null,
				schema: target.schema,
			});
		}

		if (nextValues.trimBefore !== target.initialTrimBefore) {
			changes.push({
				fileName: target.fileName,
				nodePath: target.nodePath,
				fieldKey: 'trimBefore',
				value: nextValues.trimBefore,
				defaultValue: '0',
				schema: target.schema,
			});
		}

		return changes;
	});
};

type TimelineSequenceStartTrimTarget = {
	readonly target: TimelineSequenceLeftEdgeDragTarget;
	readonly nodePathInfo: SequenceNodePathInfo;
};

const getTimelineSequenceStartTrimTargets = ({
	draggedNodePathInfo,
	selectedItems,
	sequences,
	tracks,
	propStatuses,
	timelineDurationInFrames,
	trimBeforeOnly,
	getMediaDurationInSeconds,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: readonly TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames: number;
	readonly trimBeforeOnly: boolean;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}):
	| {readonly targets: TimelineSequenceStartTrimTarget[]}
	| {
			readonly reason: TimelineLayerTrimReason;
			readonly nodePathInfo: SequenceNodePathInfo;
	  } => {
	const draggedSelectionKey =
		getEditorSequenceSelectionKey(draggedNodePathInfo);
	const selectedSequenceItems = selectedItems.filter(
		(item): item is EditorSelectionItem & {type: 'sequence'} =>
			item.type === 'sequence',
	);
	const draggedItemIsSelected = selectedSequenceItems.some(
		(item) =>
			getEditorSequenceSelectionKey(item.nodePathInfo) === draggedSelectionKey,
	);

	if (
		draggedItemIsSelected &&
		selectedSequenceItems.length !== selectedItems.length
	) {
		return {reason: 'mixed-selection', nodePathInfo: draggedNodePathInfo};
	}

	const [draggedTrack] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [draggedNodePathInfo],
	});
	const targetNodePathInfos =
		!trimBeforeOnly &&
		draggedTrack &&
		isCascadingSequence(draggedTrack.sequence)
			? [draggedNodePathInfo]
			: draggedItemIsSelected && selectedSequenceItems.length > 1
				? selectedSequenceItems.map((item) => item.nodePathInfo)
				: [draggedNodePathInfo];
	const targets = new Map<string, TimelineSequenceStartTrimTarget>();
	const targetTracks = findEditorLayers({
		layers: tracks,
		nodePathInfos: targetNodePathInfos,
	});

	for (const [index, nodePathInfo] of targetNodePathInfos.entries()) {
		const track = targetTracks[index];
		const originalSequence = track
			? sequences.find((sequence) => sequence.id === track.sequence.id)
			: null;
		if (!track || !track.nodePathInfo || !originalSequence) {
			return {reason: 'not-linked-to-source', nodePathInfo};
		}

		const nodePath = track.nodePathInfo.sequenceSubscriptionKey;
		const startReason = getTimelineLayerTrimStartReason({
			track: {
				sequence: originalSequence,
				nodePathInfo: track.nodePathInfo,
			},
			propStatuses:
				Internals.getPropStatusesCtx(propStatuses, nodePath) ?? null,
		});
		if (!isTimelineSequenceLeftEdgeDraggable(originalSequence)) {
			return {
				reason: startReason ?? 'unsupported-layer-type',
				nodePathInfo: track.nodePathInfo,
			};
		}

		const trimsMedia =
			originalSequence.type === 'audio' || originalSequence.type === 'video';
		if (
			trimBeforeOnly &&
			!trimsMedia &&
			!isCascadingSequence(originalSequence)
		) {
			return {
				reason: 'unsupported-layer-type',
				nodePathInfo: track.nodePathInfo,
			};
		}

		const trimReason = trimBeforeOnly
			? canUpdateTrimBefore({propStatuses, nodePath})
				? null
				: 'trim-before-not-static'
			: startReason;
		if (trimReason !== null) {
			return {reason: trimReason, nodePathInfo: track.nodePathInfo};
		}

		const positionField = isCascadingSequence(originalSequence) ? null : 'from';

		const {controls} = originalSequence;
		if (!controls) {
			return {
				reason: 'not-linked-to-source',
				nodePathInfo: track.nodePathInfo,
			};
		}

		const key = stringifySequenceSubscriptionKey(nodePath);
		if (!targets.has(key)) {
			const runtimeValues = getEffectiveSequenceTimingValues({
				sequence: originalSequence,
				propStatus:
					Internals.getPropStatusesCtx(propStatuses, nodePath) ?? null,
			});
			const sequencePropStatuses = Internals.getPropStatusesCtx(
				propStatuses,
				nodePath,
			);
			const trimBeforeStatus = sequencePropStatuses?.trimBefore;
			const ownTrimBefore =
				trimBeforeStatus?.status === 'static' &&
				typeof trimBeforeStatus.codeValue === 'number'
					? trimBeforeStatus.codeValue
					: typeof runtimeValues.trimBefore === 'number'
						? runtimeValues.trimBefore
						: 0;
			const playbackRate =
				originalSequence.playbackRateCurve?.rate ??
				getTrimPlaybackRate({
					sequence: originalSequence,
					runtimeValues,
				});
			const durationStatus = sequencePropStatuses?.durationInFrames;
			const runtimeDuration =
				durationStatus?.status === 'static' &&
				typeof durationStatus.codeValue === 'number'
					? durationStatus.codeValue
					: runtimeValues.durationInFrames;
			const hasExplicitDuration =
				typeof runtimeDuration === 'number' && Number.isFinite(runtimeDuration);
			// The handle is at the visible start, which can be later than the
			// child's own start when an ancestor clips it. Include those hidden
			// frames in the trim so the visible edge follows the pointer.
			const startClock = getParentClock(track, track.cascadedStart);
			const hiddenStartInParentFrames =
				!trimBeforeOnly && positionField === 'from'
					? toParentDelta(startClock, track.sequence.from - track.cascadedStart)
					: 0;
			const timingLimits = getTimelineSequenceTimingLimits({
				getMediaDurationInSeconds,
				propStatuses,
				movingSequenceIds: null,
				track,
				tracks,
				sequences,
				timelineDurationInFrames,
			});
			let sourceOnlyLimits: TimelineSequenceLeftEdgeDragTarget['sourceOnlyLimits'] =
				null;
			if (trimBeforeOnly && trimsMedia && positionField === 'from') {
				const hiddenPrefix = Math.max(
					0,
					toParentDelta(startClock, track.sequence.from - track.cascadedStart),
				);
				const visibleEnd = toParentDelta(
					startClock,
					track.sequence.from + track.sequence.duration - track.cascadedStart,
				);
				const initialDuration = hasExplicitDuration
					? timingLimits.initialDuration
					: visibleEnd;
				// Parent bounds constrain the visible window, not the source inside it.
				const minimumTrimBefore = Math.min(
					ownTrimBefore,
					Math.max(
						0,
						ownTrimBefore +
							(timingLimits.keyframes.minimumDuration - initialDuration) *
								originalSequence.sequencePlaybackRate,
					),
				);
				const endsAtParentBoundary =
					track.sequence.from + track.sequence.duration >=
					Math.min(
						track.parentVisibleEnd ?? Infinity,
						timelineDurationInFrames,
					);
				const adjustDuration =
					(hasExplicitDuration || !endsAtParentBoundary) &&
					canUpdateDurationInFrames({propStatuses, nodePath});
				const canShiftFrom =
					canUpdateFrom({propStatuses, nodePath}) &&
					(endsAtParentBoundary || adjustDuration);
				const maximumFromShift = canShiftFrom
					? Math.min(
							hiddenPrefix,
							adjustDuration
								? Math.max(
										0,
										initialDuration -
											timingLimits.keyframes.minimumDuration -
											NoReactInternals.getPlaybackDuration(
												playbackRate,
												ownTrimBefore,
												initialDuration,
											),
									)
								: Infinity,
						)
					: 0;
				const mediaDurationInSeconds = getMediaDurationInSeconds(
					originalSequence.src,
				);
				const fps = controls.videoConfigValues?.fps;
				const sourceEnd = Math.min(
					mediaDurationInSeconds !== null && fps
						? Math.ceil(mediaDurationInSeconds * fps)
						: Infinity,
					typeof runtimeValues.trimAfter === 'number'
						? runtimeValues.trimAfter
						: Infinity,
				);
				const maximumSourceOffsetFromEnd =
					originalSequence.loopDisplay || runtimeValues.loop === true
						? Infinity
						: sourceEnd -
							NoReactInternals.getPlaybackPosition(playbackRate, visibleEnd);
				sourceOnlyLimits = {
					minimumSourceOffset:
						minimumTrimBefore > 0
							? minimumTrimBefore
							: -NoReactInternals.getPlaybackPosition(
									playbackRate,
									maximumFromShift,
								),
					maximumSourceOffset: Math.max(
						ownTrimBefore,
						Math.min(
							timingLimits.maximumTrimBefore,
							maximumSourceOffsetFromEnd,
						),
					),
					minimumReason:
						minimumTrimBefore > 0
							? (timingLimits.keyframes.minimumReason ?? 'keyframe-constraint')
							: hiddenPrefix > 0 && !canShiftFrom
								? 'computed-value'
								: maximumFromShift < hiddenPrefix
									? 'keyframe-constraint'
									: 'source-start',
					maximumReason:
						maximumSourceOffsetFromEnd <= timingLimits.maximumTrimBefore
							? 'source-end'
							: timingLimits.limitReasons.maximumTrimBefore,
					adjustDuration,
					requiresExplicitDuration:
						!hasExplicitDuration && !endsAtParentBoundary,
				};
			}

			if (!trimBeforeOnly && positionField === 'from') {
				// This handle edits the visible edge, not the compressed negative-time
				// gutter. Moving clips may preserve authored clipping, but trimming
				// cannot extend the visible edge behind its parent's visible start.
				const minimumVisibleFrom =
					originalSequence.from +
					toParentDelta(
						startClock,
						track.parentVisibleStart - track.cascadedStart,
					);
				if (minimumVisibleFrom > timingLimits.minimumFrom) {
					timingLimits.minimumFrom = minimumVisibleFrom;
					timingLimits.limitReasons.minimumFrom =
						originalSequence.parent === null
							? 'composition-edge'
							: 'parent-edge';
				}
			}

			const target: TimelineSequenceLeftEdgeDragTarget = {
				parentPlaybackRate: getParentClock(track, track.sequence.from),
				fileName: nodePath.absolutePath,
				initialDuration:
					(originalSequence.autoDuration || (trimsMedia && !hasExplicitDuration)
						? toParentDelta(
								startClock,
								Math.min(
									track.sequence.from + track.sequence.duration,
									timelineDurationInFrames,
								) - track.cascadedStart,
							)
						: hasExplicitDuration
							? timingLimits.initialDuration
							: originalSequence.duration) - hiddenStartInParentFrames,
				initialFrom:
					positionField === 'from'
						? originalSequence.from + hiddenStartInParentFrames
						: 0,
				initialTrimBefore:
					(trimBeforeOnly
						? ownTrimBefore
						: trimsMedia
							? (originalSequence.trimBefore ??
								Math.max(
									0,
									// The media start already includes frames hidden by ancestors.
									originalSequence.startMediaFrom -
										NoReactInternals.getPlaybackPosition(
											playbackRate,
											hiddenStartInParentFrames,
										),
								))
							: (originalSequence.trimBefore ?? 0)) +
					NoReactInternals.getPlaybackPosition(
						playbackRate,
						hiddenStartInParentFrames,
					),
				minimumDuration: getTransitionSeriesDurationLimits({
					sequence: originalSequence,
					sequences,
				}).minimum,
				nodePath,
				playbackRate,
				positionField,
				ripplePrevious: null,
				rollingDuration: null,
				sourceOnlyLimits,
				timingLimits,
				schema: controls.schema,
			};
			targets.set(key, {target, nodePathInfo: track.nodePathInfo});
		}
	}

	return {targets: [...targets.values()]};
};

export const getTimelineSequenceLeftEdgeDragTargets = ({
	timelineDurationInFrames = Infinity,
	trimBeforeOnly = false,
	...options
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: readonly TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames?: number;
	readonly trimBeforeOnly?: boolean;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}): TimelineSequenceLeftEdgeDragTarget[] | null => {
	const result = getTimelineSequenceStartTrimTargets({
		...options,
		timelineDurationInFrames,
		trimBeforeOnly,
	});
	return 'reason' in result ? null : result.targets.map(({target}) => target);
};

export const getTimelineSequenceLeftEdgeDragPreview = ({
	target,
	deltaFrames,
	trimBeforeOnly,
}: {
	readonly target: TimelineSequenceLeftEdgeDragTarget;
	readonly deltaFrames: number;
	readonly trimBeforeOnly: boolean;
}) => {
	const nextValues = getTimelineSequenceLeftEdgeDragValuesForTarget({
		target,
		deltaFrames,
		trimBeforeOnly,
	});
	// Probe both directions through the same clamp, including source-only
	// trims and parent/neighbor bounds. No separate limit math to drift.
	const targetIsAtLimit = [-1, 1].some((direction) => {
		const adjacent = getTimelineSequenceLeftEdgeDragValuesForTarget({
			target,
			deltaFrames:
				deltaFrames + toCompositionDelta(target.parentPlaybackRate, direction),
			trimBeforeOnly,
		});
		return (
			adjacent.durationInFrames === nextValues.durationInFrames &&
			adjacent.from === nextValues.from &&
			adjacent.trimBefore === nextValues.trimBefore
		);
	});

	return {nextValues, targetIsAtLimit};
};

export const getTimelineSequenceLeftEdgeDragLimitReason = ({
	target,
	nextValues,
}: {
	readonly target: TimelineSequenceLeftEdgeDragTarget;
	readonly nextValues: ReturnType<
		typeof getTimelineSequenceLeftEdgeDragValuesForTarget
	>;
}): TimelineTrimLimitReason => {
	const limits = target.timingLimits;
	const durationReason = getTimelineTrimLimitReason(
		nextValues.durationInFrames,
		[
			[
				limits?.keyframes.minimumDuration ?? NaN,
				limits?.keyframes.minimumReason ?? null,
			],
			[
				limits?.keyframes.maximumDuration ?? NaN,
				limits?.keyframes.maximumReason ?? null,
			],
			[
				target.minimumDuration,
				target.minimumDuration > 1 ? 'transition-limit' : 'minimum-duration',
			],
		],
	);
	if (durationReason !== 'trim-limit') {
		return durationReason;
	}

	if (nextValues.trimBefore === 0) {
		return 'source-start';
	}

	return getTimelineTrimLimitReason(nextValues.from, [
		[limits?.minimumFrom ?? NaN, limits?.limitReasons.minimumFrom ?? null],
	]);
};

export const getTimelineSequenceLeftEdgeDragAppliedDelta = ({
	target,
	deltaFrames,
}: {
	readonly target: TimelineSequenceLeftEdgeDragTarget;
	readonly deltaFrames: number;
}) => {
	const values = getTimelineSequenceLeftEdgeDragValuesForTarget({
		target,
		deltaFrames,
		trimBeforeOnly: false,
	});
	return toCompositionDelta(
		target.parentPlaybackRate,
		values.from - target.initialFrom,
	);
};

type TimelineLayerTrimValue = EditorOptimisticValuesSetOptions & {
	readonly value: {readonly type: 'static'; readonly value: number};
};

type TimelineLayerTrimPropChange = EditorSequencePropChange & {
	readonly type: 'static';
};

/** Where the edge of the trimmed layers is for one position of the pointer. It contains only plain data. */
export type TimelineLayerTrimResult = {
	/**
	 * How far the dragged edge moves, in composition frames, after the limits.
	 * The start of a clip in a `<Series>` or `<TransitionSeries>` stays, and its content moves by this distance instead.
	 */
	readonly delta: number;
	/** The composition frame where the dragged layer ends if it stops at the end of its content. Always `null` for the start. */
	readonly snapFrame: number | null;
	/**
	 * Why layers stop, in the order of the layers. At the end, each layer adds its minimum reason, then its maximum reason.
	 * At the start, each layer that is at a limit adds one reason.
	 */
	readonly limitReasons: readonly TimelineTrimLimitReason[];
	/** The values to preview, for `controller.optimisticValues.set()`. One per prop that the edge changes, for each layer. */
	readonly optimisticValues: readonly TimelineLayerTrimValue[];
	readonly propChanges: readonly TimelineLayerTrimPropChange[];
};

export type TimelineLayerTrim =
	| {
			readonly canTrim: true;
			/** The source nodes whose props change. */
			readonly nodePathInfos: readonly SequenceNodePathInfo[];
			/** The values when the trim starts, in the order of `optimisticValues`. */
			readonly initialValues: readonly TimelineLayerTrimValue[];
			readonly getResult: (options: {
				/** The requested movement of the edge in composition frames. */
				readonly delta: number;
			}) => TimelineLayerTrimResult;
	  }
	| {
			readonly canTrim: false;
			/** Why the layers cannot be trimmed. The application writes the text. */
			readonly reason: TimelineLayerTrimReason;
			/** The layer that cannot be trimmed. */
			readonly nodePathInfo: SequenceNodePathInfo;
	  };

const toTimelineLayerTrimPropChanges = (
	nodePathInfo: SequenceNodePathInfo,
	changes: readonly TimelineSequenceDurationDragChange[],
) =>
	changes.map(
		({fieldKey, value, defaultValue, schema}): TimelineLayerTrimPropChange => ({
			type: 'static',
			nodePathInfo,
			key: fieldKey,
			value,
			defaultValue: defaultValue === null ? null : JSON.parse(defaultValue),
			schema,
		}),
	);

/**
 * Trims the start or the end of a layer, or of all selected layers if it is one of them.
 * Call it when a drag starts, and `getResult()` for every position of the pointer.
 */
export const getTimelineLayerTrim = ({
	edge,
	layers,
	sequences,
	draggedNodePathInfo,
	selectedItems,
	compositionDurationInFrames,
	getSourceStatus,
	getMediaDurationInSeconds,
	getMediaDurationDragLimits,
}: {
	/** The edge that is dragged. */
	readonly edge: 'start' | 'end';
	readonly layers: readonly EditorLayer[];
	readonly sequences: readonly TSequence[];
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly compositionDurationInFrames: number;
	/**
	 * How a layer is written in the source, as `getNodeProps()` from @remotion/codemods reports it.
	 * Called for the trimmed layers and the layers nested in them.
	 */
	readonly getSourceStatus: (options: {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly sequence: TSequence;
		/** The names of all props that the layer has a control for. */
		readonly keys: string[];
	}) => {
		readonly props: Record<string, CanUpdateSequencePropSource>;
		readonly durationDependentKeyframes: CanUpdateSequencePropsResponseTrue['durationDependentKeyframes'];
	} | null;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
	/**
	 * Only read for the end. `null` if the application does not know the length of media.
	 * Media layers are then trimmed like other layers.
	 */
	readonly getMediaDurationDragLimits:
		| ((
				nodePathInfo: SequenceNodePathInfo,
		  ) => TimelineSequenceMediaDurationDragLimits | null)
		| null;
}): TimelineLayerTrim => {
	if (edge !== 'start' && edge !== 'end') {
		throw new Error(`Unsupported edge: ${JSON.stringify(edge)}`);
	}

	const sequencesById = new Map(
		sequences.map((sequence) => [sequence.id, sequence]),
	);
	const trimmedSequenceIds = new Set(
		findEditorLayers({
			layers,
			nodePathInfos: [
				draggedNodePathInfo,
				...selectedItems.flatMap((item) =>
					item.type === 'sequence' ? [item.nodePathInfo] : [],
				),
			],
		}).flatMap((layer) => (layer ? [layer.sequence.id] : [])),
	);
	const propStatuses: PropStatuses = {};
	for (const layer of layers) {
		let {id, parent: parentId}: {id: string | null; parent: string | null} =
			layer.sequence;
		while (id !== null && !trimmedSequenceIds.has(id)) {
			id = parentId;
			parentId = id === null ? null : (sequencesById.get(id)?.parent ?? null);
		}

		const sequence = sequencesById.get(layer.sequence.id);
		if (id === null || !layer.nodePathInfo || !sequence) {
			continue;
		}

		const status = getSourceStatus({
			nodePathInfo: layer.nodePathInfo,
			sequence,
			keys: Object.keys(
				Internals.getFlatSchemaWithAllKeys(sequence.controls?.schema ?? {}),
			),
		});
		if (status) {
			propStatuses[
				Internals.makeSequencePropsSubscriptionKey(
					layer.nodePathInfo.sequenceSubscriptionKey,
				)
			] = {
				canUpdate: true,
				props: status.props,
				effects: [],
				effectsSource: 'editable',
				durationDependentKeyframes: status.durationDependentKeyframes,
			};
		}
	}

	const draggedKey = stringifySequenceSubscriptionKey(
		draggedNodePathInfo.sequenceSubscriptionKey,
	);

	if (edge === 'start') {
		const startResult = getTimelineSequenceStartTrimTargets({
			draggedNodePathInfo,
			selectedItems,
			sequences,
			tracks: layers,
			propStatuses,
			timelineDurationInFrames: compositionDurationInFrames,
			trimBeforeOnly: false,
			getMediaDurationInSeconds,
		});
		if ('reason' in startResult) {
			return {canTrim: false, ...startResult};
		}

		const startTargets = startResult.targets;
		const draggedStart = startTargets.find(
			({target}) =>
				stringifySequenceSubscriptionKey(target.nodePath) === draggedKey,
		);
		if (!draggedStart) {
			return {
				canTrim: false,
				reason: 'not-linked-to-source',
				nodePathInfo: draggedNodePathInfo,
			};
		}

		const toStartValues = (
			{nodePathInfo, target}: TimelineSequenceStartTrimTarget,
			values: {
				readonly from: number;
				readonly durationInFrames: number;
				readonly trimBefore: number;
			},
		): TimelineLayerTrimValue[] => [
			...(target.positionField === null
				? []
				: [
						{
							nodePathInfo,
							effectIndex: null,
							key: target.positionField,
							value: {type: 'static' as const, value: values.from},
						},
					]),
			{
				nodePathInfo,
				effectIndex: null,
				key: 'durationInFrames',
				value: {
					type: 'static',
					value: normalizeNumber(
						NoReactInternals.getPlaybackPosition(
							target.playbackRate,
							values.durationInFrames,
						),
					),
				},
			},
			{
				nodePathInfo,
				effectIndex: null,
				key: 'trimBefore',
				value: {type: 'static', value: values.trimBefore},
			},
		];

		return {
			canTrim: true,
			nodePathInfos: startTargets.map(({nodePathInfo}) => nodePathInfo),
			initialValues: startTargets.flatMap((item) =>
				toStartValues(item, {
					from: item.target.initialFrom,
					durationInFrames: item.target.initialDuration,
					trimBefore: item.target.initialTrimBefore,
				}),
			),
			getResult: ({delta: requestedDelta}) => {
				const previews = startTargets.map(({target}) =>
					getTimelineSequenceLeftEdgeDragPreview({
						target,
						deltaFrames: requestedDelta,
						trimBeforeOnly: false,
					}),
				);
				return {
					delta: getTimelineSequenceLeftEdgeDragAppliedDelta({
						target: draggedStart.target,
						deltaFrames: requestedDelta,
					}),
					snapFrame: null,
					limitReasons: startTargets.flatMap(({target}, index) =>
						previews[index].targetIsAtLimit
							? [
									getTimelineSequenceLeftEdgeDragLimitReason({
										target,
										nextValues: previews[index].nextValues,
									}),
								]
							: [],
					),
					optimisticValues: startTargets.flatMap((item, index) =>
						toStartValues(item, previews[index].nextValues),
					),
					propChanges: startTargets.flatMap(({nodePathInfo, target}) =>
						toTimelineLayerTrimPropChanges(
							nodePathInfo,
							getTimelineSequenceLeftEdgeDragChanges({
								targets: [target],
								deltaFrames: requestedDelta,
							}),
						),
					),
				};
			},
		};
	}

	const result = getTimelineSequenceEndTrimTargets({
		draggedNodePathInfo,
		getMediaDurationDragLimits,
		selectedItems,
		sequences,
		tracks: layers,
		propStatuses,
		timelineDurationInFrames: compositionDurationInFrames,
		getMediaDurationInSeconds,
	});
	if ('reason' in result) {
		return {canTrim: false, ...result};
	}

	const {targets} = result;
	const dragged = targets.find(
		({target}) =>
			stringifySequenceSubscriptionKey(target.nodePath) === draggedKey,
	);
	if (!dragged) {
		return {
			canTrim: false,
			reason: 'not-linked-to-source',
			nodePathInfo: draggedNodePathInfo,
		};
	}

	const toOptimisticValue = (
		{nodePathInfo, target}: TimelineSequenceEndTrimTarget,
		durationInFrames: number,
	): TimelineLayerTrimValue => ({
		nodePathInfo,
		effectIndex: null,
		key: target.endField.fieldKey,
		value: {
			type: 'static',
			value: getTimelineSequenceEndFieldValue({
				endField: target.endField,
				durationInFrames,
			}),
		},
	});
	const getDuration = (
		target: TimelineSequenceDurationDragTarget,
		delta: number,
	) =>
		getTimelineSequenceDurationDragValue({
			initialDuration: target.initialDuration,
			deltaFrames: toParentDelta(target.parentPlaybackRate, delta),
			maximumDuration: target.maximumDuration,
			minimumDuration: target.minimumDuration,
		});

	return {
		canTrim: true,
		nodePathInfos: targets.map(({nodePathInfo}) => nodePathInfo),
		initialValues: targets.map((item) =>
			toOptimisticValue(item, item.target.initialDuration),
		),
		getResult: ({delta: requestedDelta}) => {
			const draggedDuration = getDuration(dragged.target, requestedDelta);
			const delta = toCompositionDelta(
				dragged.target.parentPlaybackRate,
				draggedDuration - dragged.target.initialDuration,
			);
			return {
				delta,
				snapFrame:
					'naturalDuration' in dragged.target &&
					draggedDuration === dragged.target.naturalDuration
						? dragged.timelineEnd + delta
						: null,
				limitReasons: targets.flatMap(({target}) => {
					const duration = getDuration(target, requestedDelta);
					return [
						...(duration === target.minimumDuration
							? [target.minimumDurationReason]
							: []),
						...(duration === target.maximumDuration
							? [target.maximumDurationReason]
							: []),
					];
				}),
				optimisticValues: targets.map((item) =>
					toOptimisticValue(item, getDuration(item.target, requestedDelta)),
				),
				propChanges: targets.flatMap(({nodePathInfo, target}) =>
					toTimelineLayerTrimPropChanges(
						nodePathInfo,
						getTimelineSequenceDurationDragChanges({
							targets: [target],
							deltaFrames: requestedDelta,
						}),
					),
				),
			};
		},
	};
};
