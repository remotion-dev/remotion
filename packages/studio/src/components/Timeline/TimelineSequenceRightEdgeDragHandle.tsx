import {
	EditorInternals,
	getEditorSequenceActions,
	type TimelineSequenceTimingLimits,
	type TimelineTrimLimitReason,
} from '@remotion/sdk';
import {stringifySequenceSubscriptionKey} from '@remotion/studio-shared';
import React, {
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from 'react';
import type {
	CanUpdateSequencePropStatusKeyframed,
	DragOverrideValue,
	InteractivitySchema,
	OverrideIdToNodePaths,
	PlaybackRate,
	PropStatuses,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {TRANSPARENT} from '../../helpers/colors';
import {startEscapeCancelableDeferredPointerSession} from '../../helpers/escape-cancelable-pointer-session';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from '../../helpers/get-timeline-sequence-sort-key';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {startThresholdPointerSession} from '../../helpers/start-threshold-pointer-session';
import {TIMELINE_PADDING} from '../../helpers/timeline-layout';
import {
	getCachedMediaDurationInSeconds,
	getCachedMediaMetadata,
} from '../../helpers/use-media-metadata';
import {EditorSnappingContext} from '../../state/editor-snapping';
import {createCanvasDragPreview} from '../canvas-drag-preview';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from '../ForceSpecificCursor';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import type {
	MoveEffectKeyframeChange,
	MoveSequenceKeyframeChange,
} from './call-move-keyframe';
import {commitTimelineTimingEdit} from './commit-timeline-timing-edit';
import {
	createTrackLookupForNodePathInfo,
	findTrackForNodePathInfo,
} from './find-track-for-node-path-info';
import {getKeyframeTrimConstraints} from './get-keyframe-trim-constraints';
import {
	getKeyframedSequenceDragTargets,
	isKeyframeInSequenceSource,
	type TimelineSequenceEffectKeyframeDragTarget,
	type TimelineSequenceKeyframeDragTarget,
} from './get-keyframed-sequence-drag-targets';
import {getTimelineTransitionNeighbors} from './get-timeline-transition-neighbors';
import {
	TIMELINE_TRIM_HANDLE_WIDTH,
	type getTimelineTrimHandleLayout,
} from './get-timeline-trim-handle-layout';
import {type SaveSequencePropChange} from './save-sequence-prop';
import {
	getParentClock,
	toParentDelta,
	toCompositionDelta,
	type ParentClock,
} from './timeline-drag-clock';
import {useTimelineKeyframeDragState} from './TimelineKeyframeDragState';
import {
	getTimelineSelectionInteraction,
	getTimelineSequenceSelectionKey,
	shouldSelectTimelineRowOnPointerDown,
	TIMELINE_MARQUEE_ITEM_ATTR,
	useCurrentTimelineSelectionStateAsRef,
	type TimelineSelection,
	type TimelineSelectionInteraction,
} from './TimelineSelection';
import {TimelineSnapIndicatorContext} from './TimelineSnapIndicator';
import {TimelineUnclippedTrimContent} from './TimelineTrimOutline';
import {
	TimelineTrimTooltip,
	type TimelineTrimTooltipState,
} from './TimelineTrimTooltip';
import {createTrackMove} from './track-drop';

const {
	getEffectiveSequenceTimingValues,
	getTimelineSequenceNaturalDuration,
	getTimelineSequenceTimingLimits,
	getTimelineTrimLimitReason,
	getTransitionSeriesDurationLimits,
	getTrimPlaybackRate,
	getVisibleTimelineTrimLimitReason,
	isCascadingSequence,
	isSeriesSequence,
	isTimelineSequenceDurationDraggable,
	isTimelineSequenceLeftEdgeDraggable,
	sortItemsByCommitOrder,
} = EditorInternals;

const timelineSequenceEdgeDragThresholdPx = 4;
export const timelineSequenceFromDragSnapThresholdPx = 10;

export type TimelineSequenceLeftEdgeDragMode =
	| 'ripple'
	| 'source-only'
	| 'self-trim'
	| 'head-trim'
	| 'rolling';

export type TimelineSequenceMediaDurationDragLimits = {
	readonly initialDuration: number;
	readonly maximumDuration: number;
};

export const TimelineSequenceMediaDurationDragLimitsContext =
	React.createContext<React.RefObject<
		Map<string, TimelineSequenceMediaDurationDragLimits | null>
	> | null>(null);

export const TimelineSequenceMediaDurationDragLimitsProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const limits = useRef(
		new Map<string, TimelineSequenceMediaDurationDragLimits | null>(),
	);

	return (
		<TimelineSequenceMediaDurationDragLimitsContext.Provider value={limits}>
			{children}
		</TimelineSequenceMediaDurationDragLimitsContext.Provider>
	);
};

export const getTimelineSequenceMediaDurationDragLimits = ({
	cascadedStart,
	displayDurationInFrames,
	displayStart,
	effectiveMaxMediaDuration,
	explicitDurationInFrames,
	naturalMediaDuration,
	timelineDurationInFrames,
}: {
	readonly cascadedStart: number;
	readonly displayDurationInFrames: number;
	readonly displayStart: number;
	readonly effectiveMaxMediaDuration: number | null;
	readonly explicitDurationInFrames: number | null;
	readonly naturalMediaDuration: number | null;
	readonly timelineDurationInFrames: number;
}): TimelineSequenceMediaDurationDragLimits | null => {
	if (
		naturalMediaDuration === null ||
		!Number.isFinite(naturalMediaDuration) ||
		naturalMediaDuration <= 0
	) {
		return null;
	}

	const containerEdgeDuration = Math.ceil(
		displayStart +
			Math.max(
				0,
				Math.min(
					displayDurationInFrames,
					timelineDurationInFrames - displayStart,
				),
			) -
			cascadedStart,
	);
	const displayedMediaEdgeDuration = Math.ceil(
		displayStart +
			Math.max(
				0,
				Math.min(
					displayDurationInFrames,
					timelineDurationInFrames - displayStart,
					effectiveMaxMediaDuration ?? Infinity,
				),
			) -
			cascadedStart,
	);
	const hasInvisibleExplicitTail =
		explicitDurationInFrames !== null &&
		explicitDurationInFrames > containerEdgeDuration;
	const initialDuration = hasInvisibleExplicitTail
		? containerEdgeDuration
		: (explicitDurationInFrames ?? displayedMediaEdgeDuration);
	const naturalMaximumDuration = Math.ceil(
		displayStart + naturalMediaDuration - cascadedStart,
	);
	const maximumDuration = hasInvisibleExplicitTail
		? Math.min(naturalMaximumDuration, containerEdgeDuration)
		: naturalMaximumDuration;

	return {initialDuration, maximumDuration};
};

const getTimelineSequenceEdgeSelectionInteraction = ({
	button,
	selected,
	shiftKey,
	metaKey,
	ctrlKey,
}: {
	readonly button: number;
	readonly selected: boolean;
	readonly shiftKey: boolean;
	readonly metaKey: boolean;
	readonly ctrlKey: boolean;
}): TimelineSelectionInteraction | null => {
	if (
		button !== 0 ||
		!shouldSelectTimelineRowOnPointerDown({
			selected,
			shiftKey,
			metaKey,
			ctrlKey,
		})
	) {
		return null;
	}

	return getTimelineSelectionInteraction({shiftKey, metaKey, ctrlKey});
};

const baseStyle: React.CSSProperties = {
	position: 'absolute',
	top: 0,
	bottom: 0,
	width: TIMELINE_TRIM_HANDLE_WIDTH,
	zIndex: 1,
	touchAction: 'none',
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

const queueStaticDragOverrideIfChanged = ({
	updates,
	previousValues,
	nodePath,
	key,
	value,
	initialValue,
}: {
	readonly updates: DragOverrideUpdate[];
	readonly previousValues: Map<string, Map<string, number>>;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly key: string;
	readonly value: number;
	readonly initialValue: number | null;
}) => {
	const nodeKey = stringifySequenceSubscriptionKey(nodePath);
	const previousForNode = previousValues.get(nodeKey);
	const previousValue = previousForNode?.get(key);
	if (
		previousValue === value ||
		(previousValue === undefined && value === initialValue)
	) {
		return;
	}

	if (previousForNode) {
		previousForNode.set(key, value);
	} else {
		previousValues.set(nodeKey, new Map([[key, value]]));
	}

	updates.push({nodePath, key, value: Internals.makeStaticDragOverride(value)});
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

const canUpdateTrimBefore = ({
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
				: initialTrimBefore +
					NoReactInternals.getPlaybackPosition(
						playbackRate,
						clampedDeltaFrames,
					),
	};
};

const getTimelineSequenceLeftEdgeDragValuesForTarget = ({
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
			trimBefore: Math.max(0, sourceOffset),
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
			trimBefore: Math.max(
				0,
				target.initialTrimBefore +
					NoReactInternals.getPlaybackPosition(
						target.playbackRate,
						toParentDelta(target.parentPlaybackRate, appliedDelta),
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
}): SaveSequencePropChange[] => {
	return targets.flatMap((target) => {
		const nextValues = getTimelineSequenceLeftEdgeDragValuesForTarget({
			target,
			deltaFrames,
			trimBeforeOnly,
		});
		const changes: SaveSequencePropChange[] = [];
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
				value: NoReactInternals.getPlaybackPosition(
					target.playbackRate,
					nextValues.durationInFrames,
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

export const getTimelineSequenceDurationDragChanges = ({
	targets,
	deltaFrames,
}: {
	readonly targets: readonly TimelineSequenceDurationDragTarget[];
	readonly deltaFrames: number;
}): SaveSequencePropChange[] => {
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

export const getTimelineSequenceFromDragValue = ({
	initialFrom,
	deltaFrames,
}: {
	readonly initialFrom: number;
	readonly deltaFrames: number;
}) => initialFrom + deltaFrames;

const getTimelineSequenceFromDragResult = ({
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
}): SaveSequencePropChange[] => {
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
}): {
	readonly effectKeyframes: MoveEffectKeyframeChange[];
	readonly sequenceKeyframes: MoveSequenceKeyframeChange[];
} => {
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

export const getTimelineSequenceDurationDragTargets = ({
	draggedNodePathInfo,
	draggedSequenceMediaDurationDragLimits,
	selectedSequenceMediaDurationDragLimits,
	selectedItems,
	sequences,
	tracks,
	propStatuses,
	timelineDurationInFrames,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly draggedSequenceMediaDurationDragLimits: TimelineSequenceMediaDurationDragLimits | null;
	readonly selectedSequenceMediaDurationDragLimits: ReadonlyMap<
		string,
		TimelineSequenceMediaDurationDragLimits | null
	> | null;
	readonly selectedItems: readonly TimelineSelection[];
	readonly sequences: TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames: number;
}): TimelineSequenceDurationDragTarget[] | null => {
	const draggedSelectionKey =
		getTimelineSequenceSelectionKey(draggedNodePathInfo);
	const selectedSequenceItems = selectedItems.filter(
		(item): item is TimelineSelection & {type: 'sequence'} =>
			item.type === 'sequence',
	);
	const draggedItemIsSelected = selectedSequenceItems.some(
		(item) =>
			getTimelineSequenceSelectionKey(item.nodePathInfo) ===
			draggedSelectionKey,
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
	const findTrack =
		targetNodePathInfos.length > 1
			? createTrackLookupForNodePathInfo(tracks)
			: (nodePathInfo: SequenceNodePathInfo) =>
					findTrackForNodePathInfo({tracks, nodePathInfo});

	for (const nodePathInfo of targetNodePathInfos) {
		const track = findTrack(nodePathInfo);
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
			const selectionKey = getTimelineSequenceSelectionKey(nodePathInfo);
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
				getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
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

export const getTimelineSequenceLeftEdgeDragTargets = ({
	draggedNodePathInfo,
	selectedItems,
	sequences,
	tracks,
	propStatuses,
	timelineDurationInFrames = Infinity,
	trimBeforeOnly = false,
	rippleEdit = true,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly TimelineSelection[];
	readonly sequences: TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames?: number;
	readonly trimBeforeOnly?: boolean;
	readonly rippleEdit?: boolean;
}): TimelineSequenceLeftEdgeDragTarget[] | null => {
	const draggedSelectionKey =
		getTimelineSequenceSelectionKey(draggedNodePathInfo);
	const selectedSequenceItems = selectedItems.filter(
		(item): item is TimelineSelection & {type: 'sequence'} =>
			item.type === 'sequence',
	);
	const draggedItemIsSelected = selectedSequenceItems.some(
		(item) =>
			getTimelineSequenceSelectionKey(item.nodePathInfo) ===
			draggedSelectionKey,
	);

	if (
		draggedItemIsSelected &&
		selectedSequenceItems.length !== selectedItems.length
	) {
		return null;
	}

	const draggedTrack = findTrackForNodePathInfo({
		tracks,
		nodePathInfo: draggedNodePathInfo,
	});
	const targetNodePathInfos =
		!trimBeforeOnly &&
		draggedTrack &&
		isCascadingSequence(draggedTrack.sequence)
			? [draggedNodePathInfo]
			: draggedItemIsSelected && selectedSequenceItems.length > 1
				? selectedSequenceItems.map((item) => item.nodePathInfo)
				: [draggedNodePathInfo];
	const targets = new Map<string, TimelineSequenceLeftEdgeDragTarget>();
	const findTrack =
		targetNodePathInfos.length > 1
			? createTrackLookupForNodePathInfo(tracks)
			: (nodePathInfo: SequenceNodePathInfo) =>
					findTrackForNodePathInfo({tracks, nodePathInfo});

	for (const nodePathInfo of targetNodePathInfos) {
		const track = findTrack(nodePathInfo);
		const originalSequence = track
			? sequences.find((sequence) => sequence.id === track.sequence.id)
			: null;
		if (
			!track ||
			!track.nodePathInfo ||
			!originalSequence ||
			!isTimelineSequenceLeftEdgeDraggable(originalSequence)
		) {
			return null;
		}

		const nodePath = track.nodePathInfo.sequenceSubscriptionKey;
		const trimsMedia =
			originalSequence.type === 'audio' || originalSequence.type === 'video';
		if (
			trimBeforeOnly &&
			!trimsMedia &&
			!isCascadingSequence(originalSequence)
		) {
			return null;
		}

		let ripplePrevious: TimelineSequenceLeftEdgeDragTarget['ripplePrevious'] =
			null;
		if (
			rippleEdit &&
			!trimBeforeOnly &&
			targetNodePathInfos.length === 1 &&
			isCascadingSequence(originalSequence)
		) {
			const componentIdentity = originalSequence.controls?.componentIdentity;
			const siblings = sortItemsByCommitOrder(
				sequences.filter(
					(candidate) =>
						candidate.parent === originalSequence.parent &&
						candidate.controls?.componentIdentity === componentIdentity,
				),
				(candidate) => candidate.timelineOrder,
			);
			const previous =
				siblings[
					siblings.findIndex(
						(candidate) => candidate.id === originalSequence.id,
					) - 1
				];
			if (previous) {
				const previousTrack = tracks.find(
					(candidate) => candidate.sequence.id === previous.id,
				);
				if (!previousTrack?.nodePathInfo) {
					return null;
				}

				ripplePrevious =
					getTimelineSequenceDurationDragTargets({
						draggedNodePathInfo: previousTrack.nodePathInfo,
						draggedSequenceMediaDurationDragLimits: null,
						selectedSequenceMediaDurationDragLimits: null,
						selectedItems: [],
						sequences,
						tracks,
						propStatuses,
						timelineDurationInFrames,
					})?.[0] ?? null;
				if (!ripplePrevious) {
					return null;
				}
			}
		}

		if (
			!ripplePrevious &&
			!(trimBeforeOnly
				? canUpdateTrimBefore({propStatuses, nodePath})
				: getEditorSequenceActions({
						track: {
							sequence: originalSequence,
							nodePathInfo: track.nodePathInfo,
						},
						propStatuses:
							Internals.getPropStatusesCtx(propStatuses, nodePath) ?? null,
					}).canTrimStart)
		) {
			return null;
		}

		const positionField = isCascadingSequence(originalSequence) ? null : 'from';

		const {controls} = originalSequence;
		if (!controls) {
			return null;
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
				getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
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
				const metadata = getCachedMediaMetadata(originalSequence.src);
				const fps = controls.videoConfigValues?.fps;
				const sourceEnd = Math.min(
					metadata && fps ? Math.ceil(metadata.duration * fps) : Infinity,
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
							? (timingLimits.keyframes.minimumReason ?? 'Keyframe constraint')
							: hiddenPrefix > 0 && !canShiftFrom
								? 'Computed value'
								: maximumFromShift < hiddenPrefix
									? 'Keyframe constraint'
									: 'Source start',
					maximumReason:
						maximumSourceOffsetFromEnd <= timingLimits.maximumTrimBefore
							? 'Source end'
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
							? 'Composition edge'
							: 'Parent edge';
				}
			}

			targets.set(key, {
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
				ripplePrevious,
				rollingDuration: null,
				sourceOnlyLimits,
				timingLimits,
				schema: controls.schema,
			});
		}
	}

	return [...targets.values()];
};

export const getTimelineSequenceRollingEditTargets = ({
	draggedNodePathInfo,
	sequences,
	tracks,
	propStatuses,
	timelineDurationInFrames,
	mediaDurationDragLimits,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly sequences: TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly timelineDurationInFrames: number;
	readonly mediaDurationDragLimits: ReadonlyMap<
		string,
		TimelineSequenceMediaDurationDragLimits | null
	> | null;
}): TimelineSequenceLeftEdgeDragTarget[] | null => {
	const rightTrack = findTrackForNodePathInfo({
		tracks,
		nodePathInfo: draggedNodePathInfo,
	});
	if (
		rightTrack &&
		(rightTrack.sequence.timelineTrack?.role === 'transition' ||
			isCascadingSequence(rightTrack.sequence))
	) {
		let neighbors = getTimelineTransitionNeighbors({
			sequenceId: rightTrack.sequence.id,
			sequences,
		});
		if (isSeriesSequence(rightTrack.sequence)) {
			// Timeline tracks use composition time; registrations use their parent clock.
			const originalSequence = sequences.find(
				(sequence) => sequence.id === rightTrack.sequence.id,
			)!;
			const siblings = sortItemsByCommitOrder(
				sequences.filter(
					(sequence) =>
						sequence.parent === originalSequence.parent &&
						isSeriesSequence(sequence),
				),
				(sequence) => sequence.timelineOrder,
			);
			const preceding =
				siblings[
					siblings.findIndex(
						(sequence) => sequence.id === rightTrack.sequence.id,
					) - 1
				];
			neighbors =
				preceding &&
				Math.abs(preceding.from + preceding.duration - originalSequence.from) <
					0.000001
					? {previous: preceding, next: originalSequence}
					: null;
		}

		const previous = neighbors
			? tracks.find((track) => track.sequence.id === neighbors.previous.id)
			: null;
		const next = neighbors
			? tracks.find((track) => track.sequence.id === neighbors.next.id)
			: null;
		if (
			!previous?.nodePathInfo ||
			!next?.nodePathInfo ||
			!canUpdateTrimBefore({
				propStatuses,
				nodePath: next.nodePathInfo.sequenceSubscriptionKey,
			}) ||
			!isCascadingSequence(previous.sequence) ||
			!isCascadingSequence(next.sequence)
		) {
			return null;
		}

		const durations = [previous, next].map(
			(track) =>
				getTimelineSequenceDurationDragTargets({
					draggedNodePathInfo: track.nodePathInfo!,
					draggedSequenceMediaDurationDragLimits: null,
					selectedSequenceMediaDurationDragLimits: null,
					selectedItems: [],
					sequences,
					tracks,
					propStatuses,
					timelineDurationInFrames,
				})?.[0],
		);
		const [outgoing, incoming] = durations;
		if (!outgoing || !incoming) return null;
		return [
			{
				parentPlaybackRate: incoming.parentPlaybackRate,
				fileName: incoming.fileName,
				initialDuration: incoming.initialDuration,
				initialFrom: 0,
				initialTrimBefore: incoming.endField.trimBefore,
				minimumDuration: getTransitionSeriesDurationLimits({
					sequence: next.sequence,
					sequences,
				}).minimum,
				nodePath: incoming.nodePath,
				playbackRate: incoming.endField.playbackRate,
				positionField: null,
				ripplePrevious: outgoing,
				rollingDuration: incoming,
				sourceOnlyLimits: null,
				timingLimits: getTimelineSequenceTimingLimits({
					getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
					track: next,
					tracks,
					sequences,
					timelineDurationInFrames,
					movingSequenceIds: null,
					propStatuses,
				}),
				schema: incoming.schema,
			},
		];
	}

	if (
		!rightTrack ||
		rightTrack.sequence.timelineTrack?.role !== 'clip' ||
		!tracks.some(
			(track) =>
				track.sequence.timelineTrack?.id ===
					rightTrack.sequence.timelineTrack?.id &&
				track.sequence.controls?.componentIdentity ===
					'dev.remotion.remotion.Track',
		)
	) {
		return null;
	}

	const leftTrack = tracks.find(
		(track) =>
			track.sequence.timelineTrack?.id ===
				rightTrack.sequence.timelineTrack?.id &&
			track.sequence.timelineTrack?.role === 'clip' &&
			track.sequence.id !== rightTrack.sequence.id &&
			track.sequence.parent === rightTrack.sequence.parent &&
			track.sequence.duration > 0 &&
			Math.abs(
				track.sequence.from +
					track.sequence.duration -
					rightTrack.sequence.from,
			) < 0.000001,
	);
	if (
		!leftTrack?.nodePathInfo ||
		leftTrack.sequence.loopDisplay ||
		rightTrack.sequence.loopDisplay ||
		leftTrack.sequence.frozenFrame !== null ||
		rightTrack.sequence.frozenFrame !== null ||
		('frozenMediaFrame' in leftTrack.sequence &&
			leftTrack.sequence.frozenMediaFrame !== null) ||
		('frozenMediaFrame' in rightTrack.sequence &&
			rightTrack.sequence.frozenMediaFrame !== null) ||
		!isTimelineSequenceDurationDraggable(leftTrack.sequence)
	) {
		return null;
	}

	const right = getTimelineSequenceLeftEdgeDragTargets({
		draggedNodePathInfo,
		selectedItems: [],
		sequences,
		tracks,
		propStatuses,
		timelineDurationInFrames,
		trimBeforeOnly: false,
		rippleEdit: false,
	})?.[0];
	const left = getTimelineSequenceDurationDragTargets({
		draggedNodePathInfo: leftTrack.nodePathInfo,
		draggedSequenceMediaDurationDragLimits:
			mediaDurationDragLimits?.get(
				getTimelineSequenceSelectionKey(leftTrack.nodePathInfo),
			) ?? null,
		selectedSequenceMediaDurationDragLimits: mediaDurationDragLimits,
		selectedItems: [],
		sequences,
		tracks,
		propStatuses,
		timelineDurationInFrames,
	})?.[0];
	if (
		!right ||
		!left ||
		right.positionField === null ||
		stringifySequenceSubscriptionKey(right.nodePath) ===
			stringifySequenceSubscriptionKey(left.nodePath)
	) {
		return null;
	}

	const movingSequenceIds = new Set([
		leftTrack.sequence.id,
		rightTrack.sequence.id,
	]);
	const leftLimits = getTimelineSequenceTimingLimits({
		getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
		track: leftTrack,
		tracks,
		sequences,
		timelineDurationInFrames,
		movingSequenceIds,
		propStatuses,
	});
	const naturalDuration = getTimelineSequenceNaturalDuration({
		sequence: sequences.find(
			(sequence) => sequence.id === leftTrack.sequence.id,
		)!,
		sequences,
	});
	const mediaLimits = mediaDurationDragLimits?.get(
		getTimelineSequenceSelectionKey(leftTrack.nodePathInfo),
	);
	const maximumDuration = Math.min(
		leftLimits.maximumDuration,
		mediaLimits
			? toParentDelta(
					getParentClock(leftTrack, leftTrack.cascadedStart),
					mediaLimits.maximumDuration,
				)
			: Infinity,
		naturalDuration ?? Infinity,
	);
	return [
		{
			...right,
			ripplePrevious: {
				...left,
				maximumDuration: Math.max(left.initialDuration, maximumDuration),
				maximumDurationReason: getTimelineTrimLimitReason(
					Math.max(left.initialDuration, maximumDuration),
					[
						[
							leftLimits.maximumDuration,
							leftLimits.limitReasons.maximumDuration,
						],
						[
							mediaLimits
								? toParentDelta(
										getParentClock(leftTrack, leftTrack.cascadedStart),
										mediaLimits.maximumDuration,
									)
								: Infinity,
							'Source end',
						],
						[naturalDuration ?? Infinity, 'Content end'],
					],
				),
			},
			timingLimits: getTimelineSequenceTimingLimits({
				getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
				track: rightTrack,
				tracks,
				sequences,
				timelineDurationInFrames,
				movingSequenceIds,
				propStatuses,
			}),
		},
	];
};

export const getTimelineSequenceFromDragTargets = ({
	draggedNodePathInfo,
	selectedItems,
	sequences,
	tracks,
	overrideIdsToNodePaths,
	propStatuses,
}: {
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly TimelineSelection[];
	readonly sequences: TSequence[];
	readonly tracks: readonly EditorLayer[];
	readonly overrideIdsToNodePaths: OverrideIdToNodePaths;
	readonly propStatuses: PropStatuses;
}): TimelineSequenceFromDragTarget[] | null => {
	const draggedSelectionKey =
		getTimelineSequenceSelectionKey(draggedNodePathInfo);
	const selectedSequenceItems = selectedItems.filter(
		(item): item is TimelineSelection & {type: 'sequence'} =>
			item.type === 'sequence',
	);
	const draggedItemIsSelected = selectedSequenceItems.some(
		(item) =>
			getTimelineSequenceSelectionKey(item.nodePathInfo) ===
			draggedSelectionKey,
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
	const findTrack =
		targetNodePathInfos.length > 1
			? createTrackLookupForNodePathInfo(tracks)
			: (nodePathInfo: SequenceNodePathInfo) =>
					findTrackForNodePathInfo({tracks, nodePathInfo});
	const selectedSequences = targetNodePathInfos.flatMap((nodePathInfo) => {
		const track = findTrack(nodePathInfo);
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
						propStatuses,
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
				getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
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

const TimelineSequenceLeftEdgeDragHandleInner: React.FC<{
	readonly cursor: string;
	readonly trimBeforeCursor: string;
	readonly sourceOnlyCursor: string;
	readonly edgeEnabled: boolean;
	readonly edgeBlockedReason: TimelineTrimLimitReason | null;
	readonly sourceTrimBlockedReason: TimelineTrimLimitReason | null;
	readonly edgeMode: TimelineSequenceLeftEdgeDragMode;
	readonly rollingEnabled: boolean;
	readonly handleLayout: ReturnType<typeof getTimelineTrimHandleLayout>;
	readonly edgeOffset: number;
	readonly incomingTransitionEnd: number | null;
	readonly fillTarget: boolean;
	readonly isTransitionSeries: boolean;
	readonly onHoverEnd: () => void;
	readonly secondaryAction: 'source-only' | 'self-trim' | null;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly windowWidth: number;
	readonly timelineDurationInFrames: number;
	readonly initialEdgeFrame: number;
	readonly fps: number;
	readonly onDragStart: (
		mode: TimelineSequenceLeftEdgeDragMode,
		isDragging: boolean,
		targetNodePaths: readonly SequencePropsSubscriptionKey[],
	) => void;
	readonly onDragEnd: (wasDragged: boolean) => void;
	readonly onLimitChange: (isAtLimit: boolean) => void;
	readonly onSelect: (interaction?: TimelineSelectionInteraction) => void;
	readonly selected: boolean;
}> = ({
	cursor,
	trimBeforeCursor,
	sourceOnlyCursor,
	edgeEnabled,
	edgeBlockedReason,
	sourceTrimBlockedReason,
	edgeMode,
	rollingEnabled,
	handleLayout,
	edgeOffset,
	incomingTransitionEnd,
	fillTarget,
	isTransitionSeries,
	onHoverEnd,
	secondaryAction,
	nodePathInfo,
	windowWidth,
	timelineDurationInFrames,
	initialEdgeFrame,
	fps,
	onDragStart,
	onDragEnd,
	onLimitChange,
	onSelect,
	selected,
}) => {
	const {
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
	} = useContext(Internals.VisualModeSettersContext);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const calculateTimeline = useTimelineCalculator();
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const mediaDurationDragLimitsRegistry = useContext(
		TimelineSequenceMediaDurationDragLimitsContext,
	);
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const [trimTooltip, setTrimTooltip] =
		useState<TimelineTrimTooltipState | null>(null);

	const stopPointerSessionRef = useRef<(() => void) | null>(null);
	const dragStateRef = useRef<{
		preview: ReturnType<typeof createCanvasDragPreview>;
		initialClientX: number;
		latestDeltaFrames: number;
		lastPreviewDeltaFrames: number;
		previousPreviewValues: Map<string, Map<string, number>>;
		lastTooltipDelta: number | null;
		lastTooltipReason: TimelineTrimLimitReason | null;
		didMove: boolean;
		pxPerFrame: number;
		pointerId: number;
		selectionInteraction: TimelineSelectionInteraction | null;
		targets: readonly TimelineSequenceLeftEdgeDragTarget[];
		mode: TimelineSequenceLeftEdgeDragMode;
	} | null>(null);

	const latestRef = useRef({
		nodePathInfo,
		initialEdgeFrame,
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
		previewServerState,
		onDragEnd,
		onLimitChange,
		onSelect,
	});
	latestRef.current = {
		nodePathInfo,
		initialEdgeFrame,
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
		previewServerState,
		onDragEnd,
		onLimitChange,
		onSelect,
	};

	const finishDrag = useCallback((commit: boolean) => {
		const dragState = dragStateRef.current;
		if (!dragState) {
			return;
		}

		dragStateRef.current = null;
		setTrimTooltip(null);
		latestRef.current.onDragEnd(dragState.didMove);
		document.body.style.userSelect = '';
		document.body.style.webkitUserSelect = '';
		stopForcingSpecificCursor();
		if (
			commit &&
			!dragState.didMove &&
			dragState.selectionInteraction !== null
		) {
			latestRef.current.onSelect(dragState.selectionInteraction);
		}

		const {previewServerState: latestServerState} = latestRef.current;

		const changes = getTimelineSequenceLeftEdgeDragChanges({
			targets: dragState.targets,
			deltaFrames: dragState.latestDeltaFrames,
			trimBeforeOnly: dragState.mode === 'source-only',
		});

		if (
			!commit ||
			!dragState.didMove ||
			latestServerState.type !== 'connected' ||
			changes.length === 0
		) {
			dragState.preview.cancel();
			return;
		}

		commitTimelineTimingEdit({
			preview: dragState.preview,
			operation:
				dragState.mode === 'source-only' ? 'slip-source' : 'trim-start',
			movedKeyframes: null,
			changes,
			clientId: latestServerState.clientId,
			undoLabel:
				dragState.mode === 'rolling'
					? 'Roll edit'
					: dragState.mode === 'source-only'
						? dragState.targets.length > 1
							? 'Adjust source start of selected sequences'
							: 'Adjust source start'
						: dragState.targets.length > 1
							? 'Resize selected sequences'
							: 'Resize sequence',
			redoLabel:
				dragState.mode === 'rolling'
					? 'Roll edit back'
					: dragState.mode === 'source-only'
						? dragState.targets.length > 1
							? 'Adjust source start of selected sequences back'
							: 'Adjust source start back'
						: dragState.targets.length > 1
							? 'Resize selected sequences back'
							: 'Resize sequence back',
		});
	}, []);

	const onPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (e.button !== 0) {
				return;
			}

			const mode = e.currentTarget.dataset
				.trimMode as TimelineSequenceLeftEdgeDragMode;
			const trimBeforeOnly = mode === 'source-only';
			const blockedReason = trimBeforeOnly
				? sourceTrimBlockedReason
				: mode === edgeMode
					? edgeBlockedReason
					: null;
			const activeCursor =
				mode === 'ripple' || mode === 'rolling'
					? cursor
					: mode === 'source-only'
						? sourceOnlyCursor
						: trimBeforeCursor;

			e.stopPropagation();
			e.preventDefault();

			const selectionInteraction = getTimelineSequenceEdgeSelectionInteraction({
				button: e.button,
				selected,
				shiftKey: e.shiftKey,
				metaKey: e.metaKey,
				ctrlKey: e.ctrlKey,
			});
			if (isTransitionSeries && selectionInteraction !== null) {
				latestRef.current.onSelect(selectionInteraction);
			}

			const pxPerFrame =
				timelineDurationInFrames > 0
					? (windowWidth - TIMELINE_PADDING * 2) / timelineDurationInFrames
					: 0;
			const canCalculateDelta = Number.isFinite(pxPerFrame) && pxPerFrame > 0;

			const {nodePathInfo: latestNodePathInfo} = latestRef.current;
			const {selectedItems: latestSelectedItems} = currentSelection.current;
			const captureTarget = e.currentTarget;
			const downEvent = e.nativeEvent;
			const sequences = sequencesRef.current;
			const overrideIdsToNodePaths = overrideIdToNodePathMappingsRef.current;
			const {tracks} = calculateTimeline({sequences, overrideIdsToNodePaths});
			const propStatuses = propStatusesRef.current;
			const handleRect = captureTarget.getBoundingClientRect();
			const trimAtTransitionEnd =
				mode === 'head-trim' && incomingTransitionEnd !== null;
			const initialEdgeClientX = trimAtTransitionEnd
				? handleRect.left
				: captureTarget.parentElement!.getBoundingClientRect().left +
					(fillTarget
						? captureTarget.parentElement!.getBoundingClientRect().width / 2
						: edgeOffset);
			const initialEdgeClientY = handleRect.top;
			const initialTimelineEdge = trimAtTransitionEnd
				? incomingTransitionEnd
				: latestRef.current.initialEdgeFrame;

			const getTargets = (statuses: PropStatuses) =>
				canCalculateDelta && blockedReason === null
					? ((mode === 'rolling'
							? getTimelineSequenceRollingEditTargets({
									draggedNodePathInfo: latestNodePathInfo,
									sequences,
									tracks,
									propStatuses: statuses,
									timelineDurationInFrames,
									mediaDurationDragLimits:
										mediaDurationDragLimitsRegistry?.current ?? null,
								})
							: getTimelineSequenceLeftEdgeDragTargets({
									draggedNodePathInfo: latestNodePathInfo,
									selectedItems: latestSelectedItems,
									sequences,
									tracks,
									propStatuses: statuses,
									timelineDurationInFrames,
									trimBeforeOnly,
									rippleEdit: mode === 'ripple',
								})) ?? [])
					: [];
			stopPointerSessionRef.current?.();
			stopPointerSessionRef.current = startThresholdPointerSession({
				event: downEvent,
				captureTarget,
				minimumMovement: null,
				onCancel: () => {
					stopPointerSessionRef.current = null;
					finishDrag(false);
				},
				onStart: () => {
					const preparedPropStatuses =
						blockedReason === null
							? getKeyframeTrimConstraints({
									propStatuses,
									overrideIdsToNodePaths,
									sequences,
									affectedNodePaths: getTargets(propStatuses).flatMap(
										(target) =>
											target.ripplePrevious
												? target.positionField === null &&
													target.rollingDuration === null
													? [target.ripplePrevious.nodePath]
													: [target.nodePath, target.ripplePrevious.nodePath]
												: [target.nodePath],
									),
								})
							: propStatuses;
					const targets = getTargets(preparedPropStatuses);
					const draggedKey = stringifySequenceSubscriptionKey(
						latestNodePathInfo.sequenceSubscriptionKey,
					);
					const draggedTarget =
						targets.find(
							(target) =>
								stringifySequenceSubscriptionKey(target.nodePath) ===
								draggedKey,
						) ?? (fillTarget ? targets[0] : undefined);
					onDragStart(
						mode,
						blockedReason === null,
						blockedReason === null
							? targets.map((target) => target.nodePath)
							: [latestNodePathInfo.sequenceSubscriptionKey],
					);

					dragStateRef.current = {
						preview: createCanvasDragPreview({
							updateDragOverrides: latestRef.current.updateDragOverrides,
							setPropStatuses: latestRef.current.setPropStatuses,
							setPropStatusesBatch: latestRef.current.setPropStatusesBatch,
							getPropStatuses: (path) =>
								propStatusesRef.current[
									Internals.makeSequencePropsSubscriptionKey(path)
								],
						}),
						initialClientX: downEvent.clientX,
						latestDeltaFrames: 0,
						lastPreviewDeltaFrames: 0,
						previousPreviewValues: new Map(),
						lastTooltipDelta: null,
						lastTooltipReason: null,
						didMove: false,
						pxPerFrame: canCalculateDelta ? pxPerFrame : 1,
						pointerId: downEvent.pointerId,
						selectionInteraction: isTransitionSeries
							? null
							: selectionInteraction,
						targets,
						mode,
					};
					document.body.style.userSelect = 'none';
					document.body.style.webkitUserSelect = 'none';
					forceSpecificCursor(activeCursor);
					if (blockedReason !== null) {
						latestRef.current.onLimitChange(true);
						setTrimTooltip({
							limitReason: blockedReason,
							deltaFrames: 0,
							edgeFrame: initialTimelineEdge,
							x: initialEdgeClientX,
							y: initialEdgeClientY,
						});
					}

					const onMove = (pointerEvent: PointerEvent) => {
						const dragState = dragStateRef.current;
						if (!dragState || pointerEvent.pointerId !== dragState.pointerId) {
							return;
						}

						const dx = pointerEvent.clientX - dragState.initialClientX;
						if (blockedReason !== null) {
							dragState.didMove ||=
								Math.abs(dx) >= timelineSequenceEdgeDragThresholdPx;
							return;
						}

						if (
							isTransitionSeries &&
							!dragState.didMove &&
							Math.abs(dx) < timelineSequenceEdgeDragThresholdPx
						) {
							return;
						}

						const deltaFrames = Math.round(dx / dragState.pxPerFrame);
						dragState.latestDeltaFrames = deltaFrames;
						if (
							Math.abs(dx) >= timelineSequenceEdgeDragThresholdPx ||
							getTimelineSequenceLeftEdgeDragChanges({
								targets: dragState.targets,
								deltaFrames,
								trimBeforeOnly: dragState.mode === 'source-only',
							}).length > 0
						) {
							dragState.didMove = true;
						}

						if (
							deltaFrames === dragState.lastPreviewDeltaFrames &&
							(!dragState.didMove ||
								draggedTarget === undefined ||
								dragState.lastTooltipDelta !== null)
						) {
							return;
						}

						dragState.lastPreviewDeltaFrames = deltaFrames;

						const updates: DragOverrideUpdate[] = [];
						let limitReason: TimelineTrimLimitReason | null = null;
						for (const target of dragState.targets) {
							if (target.ripplePrevious) {
								const previous = target.ripplePrevious;
								const nextDuration = getTimelineSequenceDurationDragValue({
									initialDuration: previous.initialDuration,
									deltaFrames: toParentDelta(
										previous.parentPlaybackRate,
										target.positionField === null &&
											target.rollingDuration === null
											? deltaFrames
											: toCompositionDelta(
													target.parentPlaybackRate,
													getTimelineSequenceLeftEdgeDragValuesForTarget({
														target,
														deltaFrames,
														trimBeforeOnly: false,
													}).from - target.initialFrom,
												),
									),
									maximumDuration: previous.maximumDuration,
									minimumDuration: previous.minimumDuration,
								});
								if (nextDuration === previous.minimumDuration)
									limitReason ??= getVisibleTimelineTrimLimitReason(
										previous.minimumDurationReason,
									);
								if (nextDuration === previous.maximumDuration)
									limitReason ??= getVisibleTimelineTrimLimitReason(
										previous.maximumDurationReason,
									);
								queueStaticDragOverrideIfChanged({
									updates,
									previousValues: dragState.previousPreviewValues,
									nodePath: previous.nodePath,
									key: previous.endField.fieldKey,
									value: getTimelineSequenceEndFieldValue({
										endField: previous.endField,
										durationInFrames: nextDuration,
									}),
									initialValue: getTimelineSequenceEndFieldValue({
										endField: previous.endField,
										durationInFrames: previous.initialDuration,
									}),
								});
								if (
									target.positionField === null &&
									target.rollingDuration === null
								)
									continue;
							}

							const nextValues = getTimelineSequenceLeftEdgeDragValuesForTarget(
								{
									target,
									deltaFrames,
									trimBeforeOnly: dragState.mode === 'source-only',
								},
							);
							// Probe both directions through the same clamp, including source-only
							// trims and parent/neighbor bounds. No separate limit math to drift.
							const targetIsAtLimit = [-1, 1].some((direction) => {
								const adjacent = getTimelineSequenceLeftEdgeDragValuesForTarget(
									{
										target,
										deltaFrames:
											deltaFrames +
											toCompositionDelta(target.parentPlaybackRate, direction),
										trimBeforeOnly: dragState.mode === 'source-only',
									},
								);
								return (
									adjacent.durationInFrames === nextValues.durationInFrames &&
									adjacent.from === nextValues.from &&
									adjacent.trimBefore === nextValues.trimBefore
								);
							});
							if (targetIsAtLimit) {
								const limits = target.timingLimits;
								const targetLimitReason =
									dragState.mode === 'source-only'
										? getTimelineTrimLimitReason(
												nextValues.trimBefore -
													NoReactInternals.getPlaybackPosition(
														target.playbackRate,
														nextValues.from - target.initialFrom,
													),
												[
													[
														target.sourceOnlyLimits?.minimumSourceOffset ??
															limits?.minimumTrimBefore ??
															NaN,
														target.sourceOnlyLimits?.minimumReason ??
															limits?.limitReasons.minimumTrimBefore ??
															null,
													],
													[
														target.sourceOnlyLimits?.maximumSourceOffset ??
															limits?.maximumTrimBefore ??
															NaN,
														target.sourceOnlyLimits?.maximumReason ??
															limits?.limitReasons.maximumTrimBefore ??
															null,
													],
												],
											)
										: (getTimelineTrimLimitReason(nextValues.durationInFrames, [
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
													target.minimumDuration > 1
														? 'Transition limit'
														: 'Minimum duration',
												],
											]) ??
											(nextValues.trimBefore === 0
												? 'Source start'
												: getTimelineTrimLimitReason(nextValues.from, [
														[
															limits?.minimumFrom ?? NaN,
															limits?.limitReasons.minimumFrom ?? null,
														],
													])));
								limitReason ??=
									dragState.mode === 'source-only'
										? targetLimitReason
										: getVisibleTimelineTrimLimitReason(targetLimitReason);
							}

							if (target.positionField !== null) {
								queueStaticDragOverrideIfChanged({
									updates,
									previousValues: dragState.previousPreviewValues,
									nodePath: target.nodePath,
									key: target.positionField,
									value: nextValues.from,
									initialValue: target.initialFrom,
								});
							}

							queueStaticDragOverrideIfChanged({
								updates,
								previousValues: dragState.previousPreviewValues,
								nodePath: target.nodePath,
								key: 'durationInFrames',
								value: NoReactInternals.getPlaybackPosition(
									target.playbackRate,
									nextValues.durationInFrames,
								),
								initialValue:
									dragState.mode === 'source-only' &&
									target.sourceOnlyLimits?.requiresExplicitDuration
										? null
										: NoReactInternals.getPlaybackPosition(
												target.playbackRate,
												target.initialDuration,
											),
							});

							queueStaticDragOverrideIfChanged({
								updates,
								previousValues: dragState.previousPreviewValues,
								nodePath: target.nodePath,
								key: 'trimBefore',
								value: nextValues.trimBefore,
								initialValue: target.initialTrimBefore,
							});
						}

						latestRef.current.onLimitChange(limitReason !== null);
						dragState.preview.setDragOverridesBatch(
							updates,
							latestRef.current.updateDragOverridesBatch,
						);

						if (dragState.didMove && draggedTarget) {
							const {ripplePrevious} = draggedTarget;
							let appliedDelta: number;
							if (ripplePrevious) {
								const nextDuration = getTimelineSequenceDurationDragValue({
									initialDuration: ripplePrevious.initialDuration,
									deltaFrames: toParentDelta(
										ripplePrevious.parentPlaybackRate,
										draggedTarget.positionField === null &&
											draggedTarget.rollingDuration === null
											? deltaFrames
											: toCompositionDelta(
													draggedTarget.parentPlaybackRate,
													getTimelineSequenceLeftEdgeDragValuesForTarget({
														target: draggedTarget,
														deltaFrames,
														trimBeforeOnly: false,
													}).from - draggedTarget.initialFrom,
												),
									),
									maximumDuration: ripplePrevious.maximumDuration,
									minimumDuration: ripplePrevious.minimumDuration,
								});
								appliedDelta = toCompositionDelta(
									ripplePrevious.parentPlaybackRate,
									nextDuration - ripplePrevious.initialDuration,
								);
							} else {
								const values = getTimelineSequenceLeftEdgeDragValuesForTarget({
									target: draggedTarget,
									deltaFrames,
									trimBeforeOnly: dragState.mode === 'source-only',
								});
								appliedDelta =
									dragState.mode === 'source-only'
										? toCompositionDelta(
												draggedTarget.parentPlaybackRate,
												NoReactInternals.getPlaybackDuration(
													draggedTarget.playbackRate,
													values.trimBefore - draggedTarget.initialTrimBefore,
													draggedTarget.initialDuration,
												) -
													(values.from - draggedTarget.initialFrom),
											)
										: toCompositionDelta(
												draggedTarget.parentPlaybackRate,
												values.from - draggedTarget.initialFrom,
											);
							}

							const edgeDelta =
								dragState.mode === 'source-only' ||
								(draggedTarget.positionField === null &&
									ripplePrevious === null)
									? 0
									: appliedDelta;
							if (
								dragState.lastTooltipDelta !== appliedDelta ||
								dragState.lastTooltipReason !== limitReason
							) {
								dragState.lastTooltipDelta = appliedDelta;
								dragState.lastTooltipReason = limitReason;
								setTrimTooltip({
									limitReason,
									deltaFrames: appliedDelta,
									edgeFrame: initialTimelineEdge + edgeDelta,
									x:
										initialEdgeClientX +
										(fillTarget
											? edgeDelta
											: toCompositionDelta(
													draggedTarget.parentPlaybackRate,
													edgeDelta,
												)) *
											dragState.pxPerFrame,
									y: initialEdgeClientY,
								});
							}
						}
					};

					const onUp = (pointerEvent: PointerEvent) => {
						const dragState = dragStateRef.current;
						if (!dragState || pointerEvent.pointerId !== dragState.pointerId) {
							return;
						}

						// Include the release position even if the final pointermove was skipped.
						onMove(pointerEvent);
						finishDrag(true);
					};

					const onCancel = (pointerEvent: PointerEvent) => {
						const dragState = dragStateRef.current;
						if (!dragState || pointerEvent.pointerId !== dragState.pointerId) {
							return;
						}

						finishDrag(false);
					};

					return {
						onMove,
						onEnd: (reason, endEvent) => {
							stopPointerSessionRef.current = null;
							if (isPointerSessionRelease(reason, endEvent)) {
								onUp(endEvent);
							} else if (endEvent) {
								onCancel(endEvent);
							} else {
								finishDrag(false);
							}
						},
					};
				},
			});
		},
		[
			currentSelection,
			mediaDurationDragLimitsRegistry,
			calculateTimeline,
			overrideIdToNodePathMappingsRef,
			cursor,
			finishDrag,
			onDragStart,
			propStatusesRef,
			selected,
			sequencesRef,
			timelineDurationInFrames,
			trimBeforeCursor,
			sourceOnlyCursor,
			windowWidth,
			fillTarget,
			edgeOffset,
			incomingTransitionEnd,
			isTransitionSeries,
			edgeMode,
			edgeBlockedReason,
			sourceTrimBlockedReason,
		],
	);

	useEffect(() => {
		return () => {
			stopPointerSessionRef.current?.();
			stopPointerSessionRef.current = null;
		};
	}, []);

	const edgeStyle: React.CSSProperties = {
		...baseStyle,
		left: handleLayout.leftTrim ?? 0,
		cursor: edgeMode === 'source-only' ? sourceOnlyCursor : trimBeforeCursor,
		background: TRANSPARENT,
		pointerEvents: 'auto',
	};
	const trimBeforeStyle: React.CSSProperties = {
		...baseStyle,
		left: handleLayout.secondary ?? 0,
		cursor:
			secondaryAction === 'source-only' ? sourceOnlyCursor : trimBeforeCursor,
		background: TRANSPARENT,
		pointerEvents: 'auto',
	};
	const onHover = (mode: TimelineSequenceLeftEdgeDragMode) => {
		if (dragStateRef.current === null) {
			onDragStart(mode, false, [nodePathInfo.sequenceSubscriptionKey]);
			onLimitChange(
				(mode === 'source-only'
					? sourceTrimBlockedReason
					: mode === edgeMode
						? edgeBlockedReason
						: null) !== null,
			);
		}
	};

	const onLeave = () => {
		if (dragStateRef.current === null) {
			onHoverEnd();
		}
	};

	const rollingHandle =
		rollingEnabled && (fillTarget || handleLayout.rolling !== null) ? (
			<div
				role="separator"
				aria-orientation="vertical"
				aria-label="Drag to roll edit"
				data-trim-mode="rolling"
				{...{[TIMELINE_MARQUEE_ITEM_ATTR]: true}}
				style={{
					...baseStyle,
					left: fillTarget ? 0 : (handleLayout.rolling ?? 0),
					width: fillTarget ? '100%' : TIMELINE_TRIM_HANDLE_WIDTH,
					minWidth: TIMELINE_TRIM_HANDLE_WIDTH,
					cursor,
					background: TRANSPARENT,
					pointerEvents: 'auto',
				}}
				onPointerEnter={() => onHover('rolling')}
				onPointerLeave={onLeave}
				onPointerDown={onPointerDown}
				onClick={fillTarget ? undefined : (e) => e.stopPropagation()}
			/>
		) : null;

	return (
		<>
			{/* Only the shared cut handle may extend into the preceding scene. */}
			{fillTarget || rollingHandle === null ? (
				rollingHandle
			) : (
				<TimelineUnclippedTrimContent>
					{rollingHandle}
				</TimelineUnclippedTrimContent>
			)}
			{edgeEnabled && handleLayout.leftTrim !== null ? (
				<div
					role="separator"
					aria-orientation="vertical"
					aria-label={
						edgeMode === 'source-only'
							? 'Drag to adjust source start'
							: 'Drag to trim start'
					}
					data-trim-mode={edgeMode}
					style={edgeStyle}
					onPointerEnter={() => onHover(edgeMode)}
					onPointerLeave={onLeave}
					onPointerDown={onPointerDown}
					onClick={(e) => e.stopPropagation()}
				/>
			) : null}
			{secondaryAction && handleLayout.secondary !== null ? (
				<div
					role="separator"
					aria-orientation="vertical"
					aria-label={
						secondaryAction === 'source-only'
							? 'Drag to adjust source start'
							: isTransitionSeries
								? 'Drag to trim source start'
								: 'Drag to trim start without ripple'
					}
					data-trim-mode={secondaryAction}
					style={trimBeforeStyle}
					onPointerEnter={() => onHover(secondaryAction)}
					onPointerLeave={onLeave}
					onPointerDown={onPointerDown}
					onClick={(e) => e.stopPropagation()}
				/>
			) : null}
			{trimTooltip === null ? null : (
				<TimelineTrimTooltip
					state={trimTooltip}
					fps={fps}
					showSourceLimits={dragStateRef.current?.mode === 'source-only'}
				/>
			)}
		</>
	);
};

export const TimelineSequenceLeftEdgeDragHandle = React.memo(
	TimelineSequenceLeftEdgeDragHandleInner,
);

export const useTimelineSequenceFromDrag = ({
	nodePathInfo,
	windowWidth,
	timelineDurationInFrames,
	onDragEnd,
}: {
	readonly nodePathInfo: SequenceNodePathInfo | null;
	readonly windowWidth: number;
	readonly timelineDurationInFrames: number;
	readonly onDragEnd: (wasDragged: boolean) => void;
}) => {
	const {
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
		updateEffectDragOverridesBatch,
	} = useContext(Internals.VisualModeSettersContext);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const calculateTimeline = useTimelineCalculator();
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const {setDraggedKeyframes, clearDraggedKeyframes} =
		useTimelineKeyframeDragState();
	const {editorSnapping} = useContext(EditorSnappingContext);
	const updateSnapFrameRef = useContext(TimelineSnapIndicatorContext);

	const stopPointerSessionRef = useRef<(() => void) | null>(null);
	const dragStateRef = useRef<{
		preview: ReturnType<typeof createCanvasDragPreview>;
		initialClientX: number;
		initialClientY: number;
		trackMove: ReturnType<typeof createTrackMove>;
		latestDeltaFrames: number;
		lastPreviewDeltaFrames: number;
		didMove: boolean;
		pxPerFrame: number;
		targets: readonly TimelineSequenceFromDragTarget[];
		selectionBeforeDrag: readonly TimelineSelection[];
		animationSelections: readonly Extract<
			TimelineSelection,
			{type: 'keyframe' | 'easing'}
		>[];
	} | null>(null);

	const latestRef = useRef({
		nodePathInfo,
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
		updateEffectDragOverridesBatch,
		previewServerState,
		editorSnapping,
		onDragEnd,
	});
	latestRef.current = {
		nodePathInfo,
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
		updateEffectDragOverridesBatch,
		previewServerState,
		editorSnapping,
		onDragEnd,
	};

	const finishDrag = useCallback(
		(commit: boolean) => {
			const dragState = dragStateRef.current;
			if (!dragState) {
				return;
			}

			updateSnapFrameRef?.current(null);
			dragStateRef.current = null;
			latestRef.current.onDragEnd(dragState.didMove);
			clearDraggedKeyframes();
			document.body.style.userSelect = '';
			document.body.style.webkitUserSelect = '';
			const {previewServerState: latestServerState} = latestRef.current;

			if (dragState.trackMove?.active) {
				dragState.preview.cancel();
				if (commit && latestServerState.type === 'connected')
					dragState.trackMove.commit().catch(() => undefined);
				else dragState.trackMove.cancel();
				return;
			}

			dragState.trackMove?.cancel();

			const changes = getTimelineSequenceFromDragChanges({
				targets: dragState.targets,
				deltaFrames: dragState.latestDeltaFrames,
			});
			const keyframeMoves = getTimelineSequenceFromDragKeyframeMoves({
				targets: dragState.targets,
				deltaFrames: dragState.latestDeltaFrames,
			});

			if (
				!commit ||
				latestServerState.type !== 'connected' ||
				(changes.length === 0 &&
					keyframeMoves.sequenceKeyframes.length === 0 &&
					keyframeMoves.effectKeyframes.length === 0)
			) {
				dragState.preview.cancel();
				return;
			}

			if (
				[
					...changes,
					...keyframeMoves.sequenceKeyframes,
					...keyframeMoves.effectKeyframes,
				].some(
					(change) => dragState.preview.getNodePath(change.nodePath) === null,
				)
			) {
				dragState.preview.cancel();
				return;
			}

			if (dragState.animationSelections.length > 0) {
				currentSelection.current.selectItems(
					dragState.selectionBeforeDrag.map((selection) => {
						if (
							!dragState.animationSelections.some((item) => item === selection)
						) {
							return selection;
						}

						if (selection.type === 'keyframe') {
							return {
								...selection,
								frame: selection.frame + dragState.latestDeltaFrames,
							};
						}

						return selection.type === 'easing'
							? {
									...selection,
									fromFrame: selection.fromFrame + dragState.latestDeltaFrames,
									toFrame: selection.toFrame + dragState.latestDeltaFrames,
								}
							: selection;
					}),
				);
			}

			commitTimelineTimingEdit({
				preview: dragState.preview,
				operation: 'move',
				changes,
				movedKeyframes: {
					sequenceKeyframes: keyframeMoves.sequenceKeyframes,
					effectKeyframes: keyframeMoves.effectKeyframes,
				},
				clientId: latestServerState.clientId,
				undoLabel:
					dragState.targets.length > 1
						? 'Move selected sequences'
						: 'Move sequence',
				redoLabel:
					dragState.targets.length > 1
						? 'Move selected sequences back'
						: 'Move sequence back',
			});
		},
		[clearDraggedKeyframes, currentSelection, updateSnapFrameRef],
	);

	const onPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (
				e.button !== 0 ||
				!isStudioInteractivityEnabled() ||
				latestRef.current.previewServerState.type !== 'connected' ||
				(window.remotion_isReadOnlyStudio &&
					getBrowserStudioOperations() === null)
			) {
				return;
			}

			const pxPerFrame =
				timelineDurationInFrames > 0
					? (windowWidth - TIMELINE_PADDING * 2) / timelineDurationInFrames
					: 0;
			if (pxPerFrame <= 0) {
				return;
			}

			const {nodePathInfo: latestNodePathInfo} = latestRef.current;
			const {selectedItems: latestSelectedItems} = currentSelection.current;
			if (latestNodePathInfo === null) {
				return;
			}

			const {tracks} = calculateTimeline({
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
			});
			const timingTargets = getTimelineSequenceFromDragTargets({
				tracks,
				draggedNodePathInfo: latestNodePathInfo,
				selectedItems: latestSelectedItems,
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
				propStatuses: propStatusesRef.current,
			});
			const selectedSources = latestSelectedItems.filter(
				(item) => item.type === 'sequence',
			);
			const sources = selectedSources.some(
				(item) =>
					getTimelineSequenceSelectionKey(item.nodePathInfo) ===
					getTimelineSequenceSelectionKey(latestNodePathInfo),
			)
				? selectedSources.map(
						(item) => item.nodePathInfo.sequenceSubscriptionKey,
					)
				: [latestNodePathInfo.sequenceSubscriptionKey];
			const trackMove = createTrackMove({
				snappingEnabled: latestRef.current.editorSnapping,
				tracks,
				sources: timingTargets?.length
					? timingTargets.map((target) => target.nodePath)
					: sources,
				fps:
					latestNodePathInfo.sequenceSubscriptionKey.videoConfigValues?.fps ??
					30,
				durationInFrames: timelineDurationInFrames,
				clientId:
					latestRef.current.previewServerState.type === 'connected'
						? latestRef.current.previewServerState.clientId
						: '',
			});
			const targets = timingTargets ?? [];
			if (targets.length === 0 && trackMove === null) {
				return;
			}

			stopPointerSessionRef.current?.();
			e.preventDefault();
			const draggedSelectionKey =
				getTimelineSequenceSelectionKey(latestNodePathInfo);
			dragStateRef.current = {
				preview: createCanvasDragPreview({
					updateDragOverrides: latestRef.current.updateDragOverrides,
					setPropStatuses: latestRef.current.setPropStatuses,
					setPropStatusesBatch: latestRef.current.setPropStatusesBatch,
					getPropStatuses: (path) =>
						propStatusesRef.current[
							Internals.makeSequencePropsSubscriptionKey(path)
						],
				}),
				initialClientX: e.clientX,
				initialClientY: e.clientY,
				trackMove,
				latestDeltaFrames: 0,
				lastPreviewDeltaFrames: 0,
				didMove: false,
				pxPerFrame,
				targets,
				selectionBeforeDrag: latestSelectedItems,
				animationSelections: latestSelectedItems.filter(
					(
						selection,
					): selection is Extract<
						TimelineSelection,
						{type: 'keyframe' | 'easing'}
					> =>
						(selection.type === 'keyframe' || selection.type === 'easing') &&
						getTimelineSequenceSelectionKey(selection.nodePathInfo) ===
							draggedSelectionKey,
				),
			};
			document.body.style.userSelect = 'none';
			document.body.style.webkitUserSelect = 'none';
			// Register before React commits so no pointer move can arrive before
			// the global session listeners exist.
			stopPointerSessionRef.current =
				startEscapeCancelableDeferredPointerSession({
					event: e.nativeEvent,
					captureTarget: e.currentTarget.ownerDocument.body,
					onMove: (moveEvent, capturePointer) => {
						const dragState = dragStateRef.current;
						if (!dragState) {
							return;
						}

						const dx = moveEvent.clientX - dragState.initialClientX;
						const pointerDeltaFrames = Math.round(dx / dragState.pxPerFrame);
						if (
							(dragState.trackMove?.active ||
								Math.abs(moveEvent.clientY - dragState.initialClientY) > 6) &&
							dragState.trackMove?.update(
								moveEvent.clientX,
								moveEvent.clientY,
								pointerDeltaFrames,
							)
						) {
							capturePointer();
							dragState.didMove = true;
							dragState.preview.cancel();
							updateSnapFrameRef?.current(null);
							return;
						}

						if (dragState.targets.length === 0) return;
						const {deltaFrames, snapFrame} = getTimelineSequenceFromDragResult({
							timelineDurationInFrames,
							deltaFrames: pointerDeltaFrames,
							pxPerFrame: dragState.pxPerFrame,
							snappingEnabled: latestRef.current.editorSnapping,
							targets: dragState.targets,
						});
						dragState.latestDeltaFrames = deltaFrames;
						if (
							!dragState.didMove &&
							(deltaFrames !== 0 ||
								(snapFrame !== null && pointerDeltaFrames !== 0))
						) {
							// The bar can be removed when it leaves the visible timeline.
							// Capture only after a real drag starts so clicks and double-clicks
							// remain targeted at the bar.
							capturePointer();
							dragState.didMove = true;
							const draggedItem: TimelineSelection = {
								type: 'sequence',
								nodePathInfo: latestNodePathInfo,
							};
							if (
								!currentSelection.current.isSelected(draggedItem) &&
								!currentSelection.current.containsSelection(latestNodePathInfo)
							) {
								currentSelection.current.selectItem(draggedItem);
							}
						}

						updateSnapFrameRef?.current(dragState.didMove ? snapFrame : null);

						if (deltaFrames === dragState.lastPreviewDeltaFrames) {
							return;
						}

						dragState.lastPreviewDeltaFrames = deltaFrames;
						if (dragState.animationSelections.length > 0) {
							setDraggedKeyframes(
								dragState.animationSelections.flatMap((selection) =>
									selection.type === 'keyframe'
										? [
												{
													nodePathInfo: selection.nodePathInfo,
													frame: selection.frame + deltaFrames,
												},
											]
										: [],
								),
							);
						}

						const updates: DragOverrideUpdate[] = [];
						const effectUpdates: EffectDragOverrideUpdate[] = [];

						for (const target of dragState.targets) {
							const nextFrom = getTimelineSequenceFromDragValue({
								initialFrom: target.initialFrom,
								deltaFrames: toParentDelta(
									target.parentPlaybackRate,
									deltaFrames,
								),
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
											deltaFrames:
												deltaFrames * keyframeTarget.parentPlaybackRate,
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
											deltaFrames:
												deltaFrames * keyframeTarget.parentPlaybackRate,
											isDescendant: keyframeTarget.isDescendant,
										}),
									},
								});
							}
						}

						dragState.preview.setDragOverridesBatch(
							updates,
							latestRef.current.updateDragOverridesBatch,
						);
						dragState.preview.setEffectDragOverridesBatch(
							effectUpdates,
							latestRef.current.updateEffectDragOverridesBatch,
						);
					},
					onEnd: (reason, endEvent) => {
						stopPointerSessionRef.current = null;
						const released = isPointerSessionRelease(reason, endEvent);
						const dragState = dragStateRef.current;
						if (released && endEvent && dragState?.trackMove?.active) {
							dragState.trackMove.update(
								endEvent.clientX,
								endEvent.clientY,
								Math.round(
									(endEvent.clientX - dragState.initialClientX) /
										dragState.pxPerFrame,
								),
							);
						}

						finishDrag(released);
					},
				});
		},
		[
			currentSelection,
			calculateTimeline,
			overrideIdToNodePathMappingsRef,
			finishDrag,
			propStatusesRef,
			sequencesRef,
			setDraggedKeyframes,
			timelineDurationInFrames,
			updateSnapFrameRef,
			windowWidth,
		],
	);

	useEffect(() => {
		return () => {
			stopPointerSessionRef.current?.();
			stopPointerSessionRef.current = null;
		};
	}, []);

	return {
		onPointerDown,
	};
};

const TimelineSequenceRightEdgeDragHandleInner: React.FC<{
	readonly cursor: string;
	readonly isTransitionSeries: boolean;
	readonly handleLeft: number;
	readonly edgeOffset: number;
	readonly onHoverEnd: () => void;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly mediaDurationDragLimits: TimelineSequenceMediaDurationDragLimits | null;
	readonly windowWidth: number;
	readonly timelineDurationInFrames: number;
	readonly initialEdgeFrame: number;
	readonly fps: number;
	readonly onDragStart: (
		isDragging: boolean,
		targetNodePaths: readonly SequencePropsSubscriptionKey[],
	) => void;
	readonly onDragEnd: (wasDragged: boolean) => void;
	readonly onLimitChange: (isAtLimit: boolean) => void;
	readonly onSelect: (interaction?: TimelineSelectionInteraction) => void;
	readonly selected: boolean;
}> = ({
	cursor,
	isTransitionSeries,
	handleLeft,
	edgeOffset,
	onHoverEnd,
	nodePathInfo,
	mediaDurationDragLimits,
	windowWidth,
	timelineDurationInFrames,
	initialEdgeFrame,
	fps,
	onDragStart,
	onDragEnd,
	onLimitChange,
	onSelect,
	selected,
}) => {
	const {
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
	} = useContext(Internals.VisualModeSettersContext);
	const updateSnapFrameRef = useContext(TimelineSnapIndicatorContext);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const calculateTimeline = useTimelineCalculator();
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const mediaDurationDragLimitsRegistry = useContext(
		TimelineSequenceMediaDurationDragLimitsContext,
	);
	const [trimTooltip, setTrimTooltip] =
		useState<TimelineTrimTooltipState | null>(null);

	const stopPointerSessionRef = useRef<(() => void) | null>(null);
	const dragStateRef = useRef<{
		preview: ReturnType<typeof createCanvasDragPreview>;
		initialClientX: number;
		latestDeltaFrames: number;
		lastPreviewDeltaFrames: number;
		previousPreviewValues: Map<string, Map<string, number>>;
		lastTooltipDelta: number | null;
		lastTooltipReason: TimelineTrimLimitReason | null;
		didMove: boolean;
		pxPerFrame: number;
		pointerId: number;
		selectionInteraction: TimelineSelectionInteraction | null;
		targets: readonly TimelineSequenceDurationDragTarget[];
	} | null>(null);

	// Keep latest props/setters available to window listeners installed once at pointerdown.
	const latestRef = useRef({
		nodePathInfo,
		mediaDurationDragLimits,
		initialEdgeFrame,
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
		previewServerState,
		onDragEnd,
		onLimitChange,
		onSelect,
		updateSnapFrameRef,
	});
	latestRef.current = {
		nodePathInfo,
		mediaDurationDragLimits,
		initialEdgeFrame,
		setPropStatuses,
		setPropStatusesBatch,
		updateDragOverrides,
		updateDragOverridesBatch,
		previewServerState,
		onDragEnd,
		onLimitChange,
		onSelect,
		updateSnapFrameRef,
	};

	const finishDrag = useCallback((commit: boolean) => {
		const dragState = dragStateRef.current;
		if (!dragState) {
			return;
		}

		dragStateRef.current = null;
		setTrimTooltip(null);
		latestRef.current.updateSnapFrameRef?.current(null);
		latestRef.current.onDragEnd(dragState.didMove);
		document.body.style.userSelect = '';
		document.body.style.webkitUserSelect = '';
		stopForcingSpecificCursor();
		if (
			commit &&
			!dragState.didMove &&
			dragState.selectionInteraction !== null
		) {
			latestRef.current.onSelect(dragState.selectionInteraction);
		}

		const {previewServerState: latestServerState} = latestRef.current;

		const changes = getTimelineSequenceDurationDragChanges({
			targets: dragState.targets,
			deltaFrames: dragState.latestDeltaFrames,
		});

		if (
			!commit ||
			!dragState.didMove ||
			latestServerState.type !== 'connected' ||
			changes.length === 0
		) {
			dragState.preview.cancel();
			return;
		}

		commitTimelineTimingEdit({
			preview: dragState.preview,
			operation: 'trim-end',
			movedKeyframes: null,
			changes,
			clientId: latestServerState.clientId,
			undoLabel:
				changes.length > 1 ? 'Resize selected sequences' : 'Resize sequence',
			redoLabel:
				changes.length > 1
					? 'Resize selected sequences back'
					: 'Resize sequence back',
		});
	}, []);

	const onPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (e.button !== 0) {
				return;
			}

			e.stopPropagation();
			e.preventDefault();

			const selectionInteraction = getTimelineSequenceEdgeSelectionInteraction({
				button: e.button,
				selected,
				shiftKey: e.shiftKey,
				metaKey: e.metaKey,
				ctrlKey: e.ctrlKey,
			});
			if (isTransitionSeries && selectionInteraction !== null) {
				latestRef.current.onSelect(selectionInteraction);
			}

			const pxPerFrame =
				timelineDurationInFrames > 0
					? (windowWidth - TIMELINE_PADDING * 2) / timelineDurationInFrames
					: 0;
			const canCalculateDelta = Number.isFinite(pxPerFrame) && pxPerFrame > 0;

			const {
				nodePathInfo: latestNodePathInfo,
				mediaDurationDragLimits: latestMediaDurationDragLimits,
			} = latestRef.current;
			const {selectedItems: latestSelectedItems} = currentSelection.current;
			const captureTarget = e.currentTarget;
			const downEvent = e.nativeEvent;
			const sequences = sequencesRef.current;
			const overrideIdsToNodePaths = overrideIdToNodePathMappingsRef.current;
			const {tracks} = calculateTimeline({sequences, overrideIdsToNodePaths});
			const propStatuses = propStatusesRef.current;
			const handleRect = captureTarget.getBoundingClientRect();
			const initialEdgeClientX =
				captureTarget.parentElement!.getBoundingClientRect().left + edgeOffset;
			const initialEdgeClientY = handleRect.top;
			const initialTimelineEdge = latestRef.current.initialEdgeFrame;

			const getTargets = (statuses: PropStatuses) =>
				canCalculateDelta
					? (getTimelineSequenceDurationDragTargets({
							draggedNodePathInfo: latestNodePathInfo,
							draggedSequenceMediaDurationDragLimits:
								latestMediaDurationDragLimits,
							selectedSequenceMediaDurationDragLimits:
								mediaDurationDragLimitsRegistry?.current ?? null,
							selectedItems: latestSelectedItems,
							sequences,
							tracks,
							propStatuses: statuses,
							timelineDurationInFrames,
						}) ?? [])
					: [];
			stopPointerSessionRef.current?.();
			stopPointerSessionRef.current = startThresholdPointerSession({
				event: downEvent,
				captureTarget,
				minimumMovement: null,
				onCancel: () => {
					stopPointerSessionRef.current = null;
					finishDrag(false);
				},
				onStart: () => {
					const preparedPropStatuses = getKeyframeTrimConstraints({
						propStatuses,
						overrideIdsToNodePaths,
						sequences,
						affectedNodePaths: getTargets(propStatuses).map(
							(target) => target.nodePath,
						),
					});
					const targets = getTargets(preparedPropStatuses);
					const draggedKey = stringifySequenceSubscriptionKey(
						latestNodePathInfo.sequenceSubscriptionKey,
					);
					const draggedTarget = targets.find(
						(target) =>
							stringifySequenceSubscriptionKey(target.nodePath) === draggedKey,
					);
					onDragStart(
						true,
						targets.map((target) => target.nodePath),
					);
					dragStateRef.current = {
						preview: createCanvasDragPreview({
							updateDragOverrides: latestRef.current.updateDragOverrides,
							setPropStatuses: latestRef.current.setPropStatuses,
							setPropStatusesBatch: latestRef.current.setPropStatusesBatch,
							getPropStatuses: (path) =>
								propStatusesRef.current[
									Internals.makeSequencePropsSubscriptionKey(path)
								],
						}),
						initialClientX: downEvent.clientX,
						latestDeltaFrames: 0,
						lastPreviewDeltaFrames: 0,
						previousPreviewValues: new Map(),
						lastTooltipDelta: null,
						lastTooltipReason: null,
						didMove: false,
						pxPerFrame: canCalculateDelta ? pxPerFrame : 1,
						pointerId: downEvent.pointerId,
						selectionInteraction: isTransitionSeries
							? null
							: selectionInteraction,
						targets,
					};
					document.body.style.userSelect = 'none';
					document.body.style.webkitUserSelect = 'none';
					forceSpecificCursor(cursor);

					const onMove = (pointerEvent: PointerEvent) => {
						const dragState = dragStateRef.current;
						if (!dragState || pointerEvent.pointerId !== dragState.pointerId) {
							return;
						}

						const dx = pointerEvent.clientX - dragState.initialClientX;
						if (
							isTransitionSeries &&
							!dragState.didMove &&
							Math.abs(dx) < timelineSequenceEdgeDragThresholdPx
						) {
							return;
						}

						const deltaFrames = Math.round(dx / dragState.pxPerFrame);
						dragState.latestDeltaFrames = deltaFrames;
						if (
							Math.abs(dx) >= timelineSequenceEdgeDragThresholdPx ||
							getTimelineSequenceDurationDragChanges({
								targets: dragState.targets,
								deltaFrames,
							}).length > 0
						) {
							dragState.didMove = true;
						}

						if (
							deltaFrames === dragState.lastPreviewDeltaFrames &&
							(!dragState.didMove ||
								draggedTarget === undefined ||
								dragState.lastTooltipDelta !== null)
						) {
							return;
						}

						dragState.lastPreviewDeltaFrames = deltaFrames;

						const updates: DragOverrideUpdate[] = [];
						let limitReason: TimelineTrimLimitReason | null = null;
						for (const target of dragState.targets) {
							const previewValue = getTimelineSequenceDurationDragValue({
								initialDuration: target.initialDuration,
								deltaFrames: toParentDelta(
									target.parentPlaybackRate,
									deltaFrames,
								),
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

							queueStaticDragOverrideIfChanged({
								updates,
								previousValues: dragState.previousPreviewValues,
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

						latestRef.current.onLimitChange(limitReason !== null);
						dragState.preview.setDragOverridesBatch(
							updates,
							latestRef.current.updateDragOverridesBatch,
						);

						if (dragState.didMove && draggedTarget) {
							const previewValue = getTimelineSequenceDurationDragValue({
								initialDuration: draggedTarget.initialDuration,
								deltaFrames: toParentDelta(
									draggedTarget.parentPlaybackRate,
									deltaFrames,
								),
								maximumDuration: draggedTarget.maximumDuration,
								minimumDuration: draggedTarget.minimumDuration,
							});
							const appliedDelta = toCompositionDelta(
								draggedTarget.parentPlaybackRate,
								previewValue - draggedTarget.initialDuration,
							);
							updateSnapFrameRef?.current(
								'naturalDuration' in draggedTarget &&
									previewValue === draggedTarget.naturalDuration
									? initialTimelineEdge + appliedDelta
									: null,
							);
							if (
								dragState.lastTooltipDelta !== appliedDelta ||
								dragState.lastTooltipReason !== limitReason
							) {
								dragState.lastTooltipDelta = appliedDelta;
								dragState.lastTooltipReason = limitReason;
								setTrimTooltip({
									limitReason,
									deltaFrames: appliedDelta,
									edgeFrame: initialTimelineEdge + appliedDelta,
									x:
										initialEdgeClientX +
										toCompositionDelta(
											draggedTarget.parentPlaybackRate,
											appliedDelta,
										) *
											dragState.pxPerFrame,
									y: initialEdgeClientY,
								});
							}
						}
					};

					const onUp = (pointerEvent: PointerEvent) => {
						const dragState = dragStateRef.current;
						if (!dragState || pointerEvent.pointerId !== dragState.pointerId) {
							return;
						}

						// Include the release position even if the final pointermove was skipped.
						onMove(pointerEvent);
						finishDrag(true);
					};

					const onCancel = (pointerEvent: PointerEvent) => {
						const dragState = dragStateRef.current;
						if (!dragState || pointerEvent.pointerId !== dragState.pointerId) {
							return;
						}

						finishDrag(false);
					};

					return {
						onMove,
						onEnd: (reason, endEvent) => {
							stopPointerSessionRef.current = null;
							if (isPointerSessionRelease(reason, endEvent)) {
								onUp(endEvent);
							} else if (endEvent) {
								onCancel(endEvent);
							} else {
								finishDrag(false);
							}
						},
					};
				},
			});
		},
		[
			currentSelection,
			calculateTimeline,
			overrideIdToNodePathMappingsRef,
			cursor,
			finishDrag,
			mediaDurationDragLimitsRegistry,
			onDragStart,
			propStatusesRef,
			selected,
			sequencesRef,
			timelineDurationInFrames,
			windowWidth,
			edgeOffset,
			isTransitionSeries,
			updateSnapFrameRef,
		],
	);

	useEffect(() => {
		return () => {
			stopPointerSessionRef.current?.();
			stopPointerSessionRef.current = null;
		};
	}, []);

	const style: React.CSSProperties = {
		...baseStyle,
		left: handleLeft,
		cursor,
		background: TRANSPARENT,
		pointerEvents: 'auto',
	};

	return (
		<>
			<div
				role="separator"
				aria-orientation="vertical"
				aria-label="Drag to change duration"
				style={style}
				onPointerEnter={() => {
					if (dragStateRef.current === null) {
						onDragStart(false, [nodePathInfo.sequenceSubscriptionKey]);
					}
				}}
				onPointerLeave={() => {
					if (dragStateRef.current === null) {
						onHoverEnd();
					}
				}}
				onPointerDown={onPointerDown}
				onClick={(e) => e.stopPropagation()}
			/>
			{trimTooltip === null ? null : (
				<TimelineTrimTooltip
					state={trimTooltip}
					fps={fps}
					showSourceLimits={false}
				/>
			)}
		</>
	);
};

export const TimelineSequenceRightEdgeDragHandle = React.memo(
	TimelineSequenceRightEdgeDragHandleInner,
);
