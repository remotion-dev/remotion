import {stringifySequenceSubscriptionKey} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropStatusKeyframed,
	DragOverrideValue,
	InteractivitySchema,
	OverrideIdToNodePaths,
	PropStatuses,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {findEditorLayers} from './find-layers';
import {
	getKeyframedSequenceDragTargets,
	isKeyframeInSequenceSource,
	type TimelineSequenceEffectKeyframeDragTarget,
	type TimelineSequenceKeyframeDragTarget,
} from './get-keyframed-sequence-drag-targets';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {getTimelineSequenceTimingLimits} from './get-timeline-sequence-timing-limits';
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

export const timelineSequenceFromDragSnapThresholdPx = 10;

export type TimelineSequenceFromDragTarget = {
	readonly parentPlaybackRate: ParentClock;
	readonly canSnapToTimelineStart: boolean;
	readonly minimumDeltaFrames: number;
	readonly maximumDeltaFrames: number;
	readonly initialTimelineStart: number;
	readonly effectKeyframes: TimelineSequenceEffectKeyframeDragTarget[];
	readonly fileName: string;
	readonly initialFrom: number;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly sequenceKeyframes: TimelineSequenceKeyframeDragTarget[];
};

type DragOverrideUpdate = {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly key: string;
	readonly value: DragOverrideValue;
};

type EffectDragOverrideUpdate = DragOverrideUpdate & {
	readonly effectIndex: number;
};

const shiftKeyframedStatus = ({
	status,
	deltaFrames,
	isDescendant,
}: {
	readonly status: CanUpdateSequencePropStatusKeyframed;
	readonly deltaFrames: number;
	readonly isDescendant: boolean;
}): CanUpdateSequencePropStatusKeyframed => {
	if (isDescendant) {
		const adjustment = status.keyframeDisplayOffsetAdjustment;
		if (adjustment === null) {
			throw new Error(
				'Expected descendant keyframes to use an outer frame clock',
			);
		}

		return {
			...status,
			keyframeDisplayOffsetAdjustment: null,
			keyframes: status.keyframes.map((keyframe) => ({
				...keyframe,
				frame: keyframe.frame + adjustment,
			})),
		};
	}

	return {
		...status,
		keyframes: status.keyframes.map((keyframe) => ({
			...keyframe,
			frame: keyframe.frame + deltaFrames,
		})),
	};
};

export const getTimelineSequenceFromDragValue = ({
	initialFrom,
	deltaFrames,
}: {
	readonly initialFrom: number;
	readonly deltaFrames: number;
}) => initialFrom + deltaFrames;

export const getTimelineSequenceFromDragResult = ({
	deltaFrames,
	timelineDurationInFrames,
	pxPerFrame,
	snappingEnabled,
	targets,
}: {
	readonly deltaFrames: number;
	readonly timelineDurationInFrames: number;
	readonly pxPerFrame: number;
	readonly snappingEnabled: boolean;
	readonly targets: readonly TimelineSequenceFromDragTarget[];
}) => {
	let closestSnap:
		| {
				readonly deltaFrames: number;
				readonly distancePx: number;
		  }
		| undefined;
	for (const target of targets) {
		if (!snappingEnabled || !target.canSnapToTimelineStart) {
			continue;
		}

		const nextTimelineStart = target.initialTimelineStart + deltaFrames;
		const distancePx = Math.abs(nextTimelineStart * pxPerFrame);
		if (
			distancePx > timelineSequenceFromDragSnapThresholdPx ||
			(closestSnap && closestSnap.distancePx <= distancePx)
		) {
			continue;
		}

		closestSnap = {
			deltaFrames: -target.initialTimelineStart,
			distancePx,
		};
	}

	const minimumDelta = Math.max(
		...targets.map((target) =>
			Math.max(
				target.minimumDeltaFrames,
				target.initialFrom >= 0
					? toCompositionDelta(target.parentPlaybackRate, -target.initialFrom)
					: -Infinity,
			),
		),
	);
	const maximumDelta = Math.min(
		...targets.map((target) =>
			Math.min(
				target.maximumDeltaFrames,
				timelineDurationInFrames - 1 - target.initialTimelineStart,
			),
		),
	);
	// Keep selected clips inside their parents unless they started before them,
	// while retaining a visible frame and preserving their relative positions.
	const clampedDelta = Math.max(
		minimumDelta,
		Math.min(maximumDelta, closestSnap?.deltaFrames ?? deltaFrames),
	);
	return {
		deltaFrames: clampedDelta,
		snapFrame:
			snappingEnabled &&
			targets.some(
				(target) =>
					target.canSnapToTimelineStart &&
					target.initialTimelineStart + clampedDelta === 0,
			)
				? 0
				: null,
	};
};

export const getTimelineSequenceFromDragDelta = (
	params: Parameters<typeof getTimelineSequenceFromDragResult>[0],
) => getTimelineSequenceFromDragResult(params).deltaFrames;

export const getTimelineSequenceFromDragChanges = ({
	targets,
	deltaFrames,
}: {
	readonly targets: readonly TimelineSequenceFromDragTarget[];
	readonly deltaFrames: number;
}): {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fieldKey: string;
	readonly value: number;
	readonly defaultValue: string;
	readonly schema: InteractivitySchema;
}[] => {
	return targets.flatMap((target) => {
		const nextValue = getTimelineSequenceFromDragValue({
			initialFrom: target.initialFrom,
			deltaFrames: toParentDelta(target.parentPlaybackRate, deltaFrames),
		});

		if (nextValue === target.initialFrom) {
			return [];
		}

		return [
			{
				fileName: target.fileName,
				nodePath: target.nodePath,
				fieldKey: 'from',
				value: nextValue,
				defaultValue: '0',
				schema: NoReactInternals.sequenceSchema,
			},
		];
	});
};

export const getTimelineSequenceFromDragKeyframeMoves = ({
	targets,
	deltaFrames,
}: {
	readonly targets: readonly TimelineSequenceFromDragTarget[];
	readonly deltaFrames: number;
}) => {
	if (deltaFrames === 0) {
		return {effectKeyframes: [], sequenceKeyframes: []};
	}

	return {
		sequenceKeyframes: targets.flatMap((target) =>
			target.sequenceKeyframes.flatMap((keyframeTarget) =>
				keyframeTarget.status.keyframes.map((keyframe) => ({
					fileName: keyframeTarget.fileName,
					nodePath: keyframeTarget.nodePath,
					fieldKey: keyframeTarget.fieldKey,
					fromFrame: keyframe.frame,
					toFrame:
						keyframe.frame + deltaFrames * keyframeTarget.parentPlaybackRate,
					schema: keyframeTarget.schema,
					keyframeDisplayOffsetAdjustmentDelta: keyframeTarget.isDescendant
						? -deltaFrames * keyframeTarget.parentPlaybackRate
						: undefined,
				})),
			),
		),
		effectKeyframes: targets.flatMap((target) =>
			target.effectKeyframes.flatMap((keyframeTarget) =>
				keyframeTarget.status.keyframes.map((keyframe) => ({
					fileName: keyframeTarget.fileName,
					nodePath: keyframeTarget.nodePath,
					effectIndex: keyframeTarget.effectIndex,
					fieldKey: keyframeTarget.fieldKey,
					fromFrame: keyframe.frame,
					toFrame:
						keyframe.frame + deltaFrames * keyframeTarget.parentPlaybackRate,
					schema: keyframeTarget.schema,
					keyframeDisplayOffsetAdjustmentDelta: keyframeTarget.isDescendant
						? -deltaFrames * keyframeTarget.parentPlaybackRate
						: undefined,
				})),
			),
		),
	};
};

export const getTimelineSequenceFromDragPreview = ({
	targets,
	deltaFrames,
}: {
	readonly targets: readonly TimelineSequenceFromDragTarget[];
	readonly deltaFrames: number;
}) => {
	const updates: DragOverrideUpdate[] = [];
	const effectUpdates: EffectDragOverrideUpdate[] = [];

	for (const target of targets) {
		const nextFrom = getTimelineSequenceFromDragValue({
			initialFrom: target.initialFrom,
			deltaFrames: toParentDelta(target.parentPlaybackRate, deltaFrames),
		});
		updates.push({
			nodePath: target.nodePath,
			key: 'from',
			value: Internals.makeStaticDragOverride(nextFrom),
		});
		for (const keyframeTarget of target.sequenceKeyframes) {
			updates.push({
				nodePath: keyframeTarget.nodePath,
				key: keyframeTarget.fieldKey,
				value: {
					type: 'keyframed',
					status: shiftKeyframedStatus({
						status: keyframeTarget.status,
						deltaFrames: deltaFrames * keyframeTarget.parentPlaybackRate,
						isDescendant: keyframeTarget.isDescendant,
					}),
				},
			});
		}

		for (const keyframeTarget of target.effectKeyframes) {
			effectUpdates.push({
				nodePath: keyframeTarget.nodePath,
				effectIndex: keyframeTarget.effectIndex,
				key: keyframeTarget.fieldKey,
				value: {
					type: 'keyframed',
					status: shiftKeyframedStatus({
						status: keyframeTarget.status,
						deltaFrames: deltaFrames * keyframeTarget.parentPlaybackRate,
						isDescendant: keyframeTarget.isDescendant,
					}),
				},
			});
		}
	}

	return {updates, effectUpdates};
};

export const getTimelineSequenceFromDragTargets = ({
	draggedNodePathInfo,
	selectedItems,
	sequences,
	tracks,
	overrideIdsToNodePaths,
	propStatuses,
	getProjectedEffects,
	getMediaDurationInSeconds,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly sequences: TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly overrideIdsToNodePaths: OverrideIdToNodePaths;
	readonly propStatuses: PropStatuses;
	readonly getProjectedEffects: (options: {
		readonly nodePath: SequencePropsSubscriptionKey;
		readonly sequence: TSequence;
		readonly propStatuses: PropStatuses;
	}) => Pick<
		Parameters<typeof getKeyframedSequenceDragTargets>[0],
		'effects' | 'propStatuses'
	>;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}): TimelineSequenceFromDragTarget[] | null => {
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
	const sequencesById = new Map(
		sequences.map((sequence) => [sequence.id, sequence]),
	);
	const targetTracks = findEditorLayers({
		layers: tracks,
		nodePathInfos: targetNodePathInfos,
	});
	const selectedSequences = targetTracks.flatMap((track) => {
		const originalSequence = track
			? sequencesById.get(track.sequence.id)
			: undefined;
		if (!track?.nodePathInfo || !originalSequence) {
			return [];
		}

		return [
			{
				nodePathInfo: track.nodePathInfo,
				nodePath: track.nodePathInfo.sequenceSubscriptionKey,
				originalSequence,
				initialTimelineStart: track.cascadedStart,
			},
		];
	});
	if (selectedSequences.length !== targetNodePathInfos.length) {
		return null;
	}

	const selectedSequenceIds = new Set(
		selectedSequences.map(({originalSequence}) => originalSequence.id),
	);
	const sequencesWithoutSelectedAncestors = selectedSequences.filter(
		({originalSequence}) => {
			let parentId = originalSequence.parent;
			while (parentId !== null) {
				if (selectedSequenceIds.has(parentId)) {
					return false;
				}

				parentId = sequencesById.get(parentId)?.parent ?? null;
			}

			return true;
		},
	);
	const targets = new Map<string, TimelineSequenceFromDragTarget>();
	const includedKeyframeNodePaths = new Set<string>();

	for (const {
		nodePathInfo,
		nodePath,
		originalSequence,
		initialTimelineStart,
	} of sequencesWithoutSelectedAncestors) {
		if (
			!getEditorSequenceActions({
				track: {sequence: originalSequence, nodePathInfo},
				propStatuses:
					Internals.getPropStatusesCtx(propStatuses, nodePath) ?? null,
			}).canMove
		) {
			return null;
		}

		const key = stringifySequenceSubscriptionKey(nodePath);
		if (!targets.has(key)) {
			const descendants = sequences.filter((candidate) => {
				let parentId: string | null = candidate.id;
				while (parentId !== null) {
					if (parentId === originalSequence.id) {
						return true;
					}

					parentId = sequencesById.get(parentId)?.parent ?? null;
				}

				return false;
			});
			const descendantKeyframes = descendants.flatMap((sequence) => {
				const overrideId = sequence.controls?.overrideId;
				const descendantNodePath = overrideId
					? overrideIdsToNodePaths[overrideId]
					: undefined;
				const isDescendant = sequence.id !== originalSequence.id;
				if (
					descendantNodePath === undefined ||
					(isDescendant &&
						!isKeyframeInSequenceSource(nodePath, descendantNodePath))
				) {
					return [];
				}

				const descendantNodePathKey =
					stringifySequenceSubscriptionKey(descendantNodePath);
				if (includedKeyframeNodePaths.has(descendantNodePathKey)) {
					return [];
				}

				includedKeyframeNodePaths.add(descendantNodePathKey);
				return [
					getKeyframedSequenceDragTargets({
						nodePath: descendantNodePath,
						sequence,
						sequences,
						...getProjectedEffects({
							nodePath: descendantNodePath,
							sequence,
							propStatuses,
						}),
						isDescendant,
					}),
				];
			});
			const effectKeyframes = descendantKeyframes.flatMap(
				(descendant) => descendant.effectKeyframes,
			);
			const sequenceKeyframes = descendantKeyframes.flatMap(
				(descendant) => descendant.sequenceKeyframes,
			);
			const track = tracks.find(
				(candidate) => candidate.sequence.id === originalSequence.id,
			)!;
			const parentPlaybackRate = getParentClock(track, track.cascadedStart);
			const timingLimits = getTimelineSequenceTimingLimits({
				getMediaDurationInSeconds,
				propStatuses,
				track,
				tracks,
				sequences,
				timelineDurationInFrames: Infinity,
				movingSequenceIds: selectedSequenceIds,
			});
			// All selected clips share a composition-frame delta. Ignore moving neighbours
			// and intersect each clip's bounds so the selection keeps its spacing.
			targets.set(key, {
				parentPlaybackRate,
				canSnapToTimelineStart: true,
				minimumDeltaFrames: Math.max(
					toCompositionDelta(
						parentPlaybackRate,
						1 - originalSequence.duration - originalSequence.from,
					),
					Math.min(
						0,
						toCompositionDelta(
							parentPlaybackRate,
							timingLimits.minimumFrom - originalSequence.from,
						),
					),
				),
				maximumDeltaFrames: Math.max(
					0,
					toCompositionDelta(
						parentPlaybackRate,
						timingLimits.maximumFrom - originalSequence.from,
					),
				),
				initialTimelineStart,
				effectKeyframes,
				fileName: nodePath.absolutePath,
				initialFrom: originalSequence.from,
				nodePath,
				sequenceKeyframes,
			});
		}
	}

	return [...targets.values()];
};
