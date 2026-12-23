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
	getTrimPlaybackRate,
} from './get-timeline-sequence-timing-limits';
import {
	getEditorSequenceSelectionKey,
	type EditorSelectionItem,
} from './selection';
import {
	getTimelineLayerTrimEndReason,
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

type TimelineLayerTrimValue = EditorOptimisticValuesSetOptions & {
	readonly value: {readonly type: 'static'; readonly value: number};
};

/** Where the end of the trimmed layers is for one position of the pointer. Plain data. */
export type TimelineLayerTrimResult = {
	/** How far the end of the dragged layer moves, in composition frames, after the limits. */
	readonly delta: number;
	/** The composition frame where the dragged layer ends if it stops at the end of its content. */
	readonly snapFrame: number | null;
	/** Why layers stop, in the order of the layers. Each layer adds its minimum reason, then its maximum reason. */
	readonly limitReasons: readonly TimelineTrimLimitReason[];
	/** The values to preview, for `controller.optimisticValues.set()`. One per layer. */
	readonly optimisticValues: readonly TimelineLayerTrimValue[];
	readonly propChanges: readonly (EditorSequencePropChange & {
		readonly type: 'static';
	})[];
};

export type TimelineLayerTrim =
	| {
			readonly canTrim: true;
			/** The source nodes whose `durationInFrames` prop changes. */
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

/**
 * Trims the end of a layer, or of all selected layers if it is one of them.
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
	readonly edge: 'end';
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
	/** `null` if the application does not know the length of media. Media layers are then trimmed like other layers. */
	readonly getMediaDurationDragLimits:
		| ((
				nodePathInfo: SequenceNodePathInfo,
		  ) => TimelineSequenceMediaDurationDragLimits | null)
		| null;
}): TimelineLayerTrim => {
	if (edge !== 'end') {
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
	// Keyframes of nested layers can limit the duration.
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
	const draggedKey = stringifySequenceSubscriptionKey(
		draggedNodePathInfo.sequenceSubscriptionKey,
	);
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
					getTimelineSequenceDurationDragChanges({
						targets: [target],
						deltaFrames: requestedDelta,
					}).map(
						({
							fieldKey,
							value,
							defaultValue,
							schema,
						}): TimelineLayerTrimResult['propChanges'][number] => ({
							type: 'static',
							nodePathInfo,
							key: fieldKey,
							value,
							defaultValue,
							schema,
						}),
					),
				),
			};
		},
	};
};
