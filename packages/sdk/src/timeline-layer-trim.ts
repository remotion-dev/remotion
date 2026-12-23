import {stringifySequenceSubscriptionKey} from '@remotion/studio-shared';
import type {
	InteractivitySchema,
	PlaybackRate,
	PropStatuses,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {findEditorLayers} from './find-layers';
import {getTimelineSequenceNaturalDuration} from './get-timeline-sequence-natural-duration';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {
	getEffectiveSequenceTimingValues,
	getTimelineSequenceTimingLimits,
	getTrimPlaybackRate,
} from './get-timeline-sequence-timing-limits';
import {
	getEditorSequenceSelectionKey,
	type EditorSelectionItem,
} from './selection';
import {getEditorSequenceActions} from './sequence-actions';
import {
	getParentClock,
	toCompositionDelta,
	toParentDelta,
	type ParentClock,
} from './timeline-drag-clock';
import {
	getTimelineTrimLimitReason,
	getVisibleTimelineTrimLimitReason,
	type TimelineTrimLimitReason,
} from './timeline-trim-limit-reason';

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

export type TimelineSequenceDurationDragChange = {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	value: unknown;
	defaultValue: string | null;
	schema: InteractivitySchema;
};

export type TimelineSequenceDurationDragPreviewValue = {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly key: string;
	readonly value: number;
	readonly initialValue: number | null;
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
	return NoReactInternals.getPlaybackPosition(
		endField.playbackRate,
		durationInFrames,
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

export const getTimelineSequenceDurationDragChanges = ({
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

export const getTimelineSequenceDurationDragTargets = ({
	draggedNodePathInfo,
	draggedSequenceMediaDurationDragLimits,
	selectedSequenceMediaDurationDragLimits,
	selectedItems,
	sequences,
	tracks,
	propStatuses,
	timelineDurationInFrames,
	getMediaDurationInSeconds,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly draggedSequenceMediaDurationDragLimits: TimelineSequenceMediaDurationDragLimits | null;
	readonly selectedSequenceMediaDurationDragLimits: ReadonlyMap<
		string,
		TimelineSequenceMediaDurationDragLimits | null
	> | null;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames: number;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}): TimelineSequenceDurationDragTarget[] | null => {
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
		return null;
	}

	const targetNodePathInfos =
		draggedItemIsSelected && selectedSequenceItems.length > 1
			? selectedSequenceItems.map((item) => item.nodePathInfo)
			: [draggedNodePathInfo];
	const targets = new Map<string, TimelineSequenceDurationDragTarget>();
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
			return null;
		}

		const nodePath = track.nodePathInfo.sequenceSubscriptionKey;
		if (
			!getEditorSequenceActions({
				track: {
					sequence: originalSequence,
					nodePathInfo: track.nodePathInfo,
				},
				propStatuses:
					Internals.getPropStatusesCtx(propStatuses, nodePath) ?? null,
			}).canTrimEnd
		) {
			return null;
		}

		const {controls} = originalSequence;
		if (!controls) {
			return null;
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
			const selectionKey = getEditorSequenceSelectionKey(nodePathInfo);
			// A looped media item repeats its source, so its natural length does
			// not cap the duration.
			const isMedia =
				(originalSequence.type === 'audio' ||
					originalSequence.type === 'video') &&
				!originalSequence.loopDisplay;
			const isDraggedSequence = selectionKey === draggedSelectionKey;
			const mediaDurationDragLimits = isMedia
				? isDraggedSequence
					? draggedSequenceMediaDurationDragLimits
					: (selectedSequenceMediaDurationDragLimits?.get(selectionKey) ?? null)
				: null;
			if (isMedia && mediaDurationDragLimits === null) {
				return null;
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
					[mediaMaximumDuration, 'Source end'],
					[compositionMaximumDuration, 'Composition edge'],
					[naturalMaximumDuration, 'Content end'],
					[parentDurationLimit, 'Parent edge'],
				]),
				...(naturalDuration !== null && maximumDuration === naturalDuration
					? {naturalDuration, initiallyExplicit: !originalSequence.autoDuration}
					: {}),
				// Include frames hidden by ancestors and retain one visible timeline frame.
				minimumDuration,
				nodePath,
				schema: controls.schema,
				endField,
			});
		}
	}

	return [...targets.values()];
};

export const getTimelineSequenceDurationDragPreview = ({
	targets,
	deltaFrames,
}: {
	readonly targets: readonly TimelineSequenceDurationDragTarget[];
	readonly deltaFrames: number;
}): {
	readonly values: TimelineSequenceDurationDragPreviewValue[];
	readonly limitReason: TimelineTrimLimitReason | null;
} => {
	const values: TimelineSequenceDurationDragPreviewValue[] = [];
	let limitReason: TimelineTrimLimitReason | null = null;
	for (const target of targets) {
		const previewValue = getTimelineSequenceDurationDragValue({
			initialDuration: target.initialDuration,
			deltaFrames: toParentDelta(target.parentPlaybackRate, deltaFrames),
			maximumDuration: target.maximumDuration,
			minimumDuration: target.minimumDuration,
		});
		if (previewValue === target.minimumDuration)
			limitReason ??= getVisibleTimelineTrimLimitReason(
				target.minimumDurationReason,
			);
		if (previewValue === target.maximumDuration)
			limitReason ??= getVisibleTimelineTrimLimitReason(
				target.maximumDurationReason,
			);

		values.push({
			nodePath: target.nodePath,
			key: target.endField.fieldKey,
			value: getTimelineSequenceEndFieldValue({
				endField: target.endField,
				durationInFrames: previewValue,
			}),
			initialValue: getTimelineSequenceEndFieldValue({
				endField: target.endField,
				durationInFrames: target.initialDuration,
			}),
		});
	}

	return {values, limitReason};
};

export const getTimelineSequenceDurationDragEdge = ({
	draggedTarget,
	deltaFrames,
	initialTimelineEdge,
}: {
	readonly draggedTarget: TimelineSequenceDurationDragTarget;
	readonly deltaFrames: number;
	readonly initialTimelineEdge: number;
}): {
	readonly appliedDelta: number;
	readonly snapFrame: number | null;
} => {
	const previewValue = getTimelineSequenceDurationDragValue({
		initialDuration: draggedTarget.initialDuration,
		deltaFrames: toParentDelta(draggedTarget.parentPlaybackRate, deltaFrames),
		maximumDuration: draggedTarget.maximumDuration,
		minimumDuration: draggedTarget.minimumDuration,
	});
	const appliedDelta = toCompositionDelta(
		draggedTarget.parentPlaybackRate,
		previewValue - draggedTarget.initialDuration,
	);

	return {
		appliedDelta,
		snapFrame:
			'naturalDuration' in draggedTarget &&
			previewValue === draggedTarget.naturalDuration
				? initialTimelineEdge + appliedDelta
				: null,
	};
};
