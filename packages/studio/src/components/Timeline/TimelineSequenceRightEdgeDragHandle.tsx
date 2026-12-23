import {
	EditorInternals,
	findEditorLayers,
	getTimelineLayerMove,
	getTimelineLayerTrim,
	type TimelineLayerMove,
	type TimelineLayerMoveResult,
	type TimelineLayerTrim,
	type TimelineLayerTrimResult,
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
	DragOverrideValue,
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
import {getSequenceMoveSourceStatus} from '../../helpers/optimistic-effect-projection';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {startThresholdPointerSession} from '../../helpers/start-threshold-pointer-session';
import {TIMELINE_PADDING} from '../../helpers/timeline-layout';
import {getCachedMediaDurationInSeconds} from '../../helpers/use-media-metadata';
import {EditorSnappingContext} from '../../state/editor-snapping';
import {createCanvasDragPreview} from '../canvas-drag-preview';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from '../ForceSpecificCursor';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {commitTimelineTimingEdit} from './commit-timeline-timing-edit';
import {getKeyframeTrimConstraints} from './get-keyframe-trim-constraints';
import {getTimelineTransitionNeighbors} from './get-timeline-transition-neighbors';
import {
	TIMELINE_TRIM_HANDLE_WIDTH,
	type getTimelineTrimHandleLayout,
} from './get-timeline-trim-handle-layout';
import {type SaveSequencePropChange} from './save-sequence-prop';
import {getVisibleTimelineTrimLimitReason} from './timeline-trim-limit-reason';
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
	canUpdateTrimBefore,
	getParentClock,
	getTimelineSequenceDurationDragTargets: getDurationDragTargets,
	getTimelineSequenceDurationDragValue,
	getTimelineSequenceEndFieldValue,
	getTimelineSequenceLeftEdgeDragAppliedDelta,
	getTimelineSequenceLeftEdgeDragChanges,
	getTimelineSequenceLeftEdgeDragLimitReason,
	getTimelineSequenceLeftEdgeDragPreview,
	getTimelineSequenceLeftEdgeDragTargets: getLeftEdgeDragTargets,
	getTimelineSequenceLeftEdgeDragValuesForTarget,
	getTimelineSequenceNaturalDuration,
	getTimelineSequenceTimingLimits,
	getTimelineTrimLimitReason,
	getTransitionSeriesDurationLimits,
	isCascadingSequence,
	isSeriesSequence,
	isTimelineSequenceDurationDraggable,
	sortItemsByCommitOrder,
	toCompositionDelta,
	toParentDelta,
}: typeof EditorInternals = EditorInternals;

type ParentClock = ReturnType<typeof getParentClock>;

export type TimelineSequenceDurationDragTarget = NonNullable<
	ReturnType<typeof getDurationDragTargets>
>[number];

const getTimelineSequenceDurationDragTargets = (
	options: Omit<
		Parameters<typeof getDurationDragTargets>[0],
		'getMediaDurationInSeconds'
	>,
): TimelineSequenceDurationDragTarget[] | null =>
	getDurationDragTargets({
		...options,
		getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
	});

export type TimelineSequenceMediaDurationDragLimits = NonNullable<
	ReturnType<
		NonNullable<
			Parameters<typeof getTimelineLayerTrim>[0]['getMediaDurationDragLimits']
		>
	>
>;

type DragOverrideUpdate = {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly key: string;
	readonly value: DragOverrideValue;
};

const timelineSequenceEdgeDragThresholdPx = 4;

export type TimelineSequenceLeftEdgeDragMode =
	| 'ripple'
	| 'source-only'
	| 'self-trim'
	| 'head-trim'
	| 'rolling';

export const TimelineSequenceMediaDurationDragLimitsContext: React.Context<React.RefObject<
	Map<string, TimelineSequenceMediaDurationDragLimits | null>
> | null> = React.createContext<React.RefObject<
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

export type TimelineSequenceLeftEdgeDragTarget = NonNullable<
	ReturnType<typeof getLeftEdgeDragTargets>
>[number];

const toSaveSequencePropChanges = (
	propChanges: TimelineLayerTrimResult['propChanges'],
) =>
	propChanges.map(
		({
			nodePathInfo: {sequenceSubscriptionKey},
			key,
			value,
			defaultValue,
			schema,
		}): SaveSequencePropChange => ({
			fileName: sequenceSubscriptionKey.absolutePath,
			nodePath: sequenceSubscriptionKey,
			fieldKey: key,
			value,
			defaultValue: defaultValue === null ? null : JSON.stringify(defaultValue),
			schema,
		}),
	);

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

// The SDK builder has no ripple mode. The ripple mode resizes the previous clip
// of one dragged Series or TransitionSeries clip instead of trimming the clip itself.
export const getTimelineSequenceLeftEdgeDragTargets = ({
	rippleEdit = true,
	...options
}: Omit<
	Parameters<typeof getLeftEdgeDragTargets>[0],
	'getMediaDurationInSeconds'
> & {
	readonly rippleEdit?: boolean;
}): TimelineSequenceLeftEdgeDragTarget[] | null => {
	const targets = getLeftEdgeDragTargets({
		...options,
		getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
	});
	const {
		draggedNodePathInfo,
		sequences,
		tracks,
		propStatuses,
		timelineDurationInFrames = Infinity,
		trimBeforeOnly = false,
	} = options;
	const [draggedTrack] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [draggedNodePathInfo],
	});
	const originalSequence = draggedTrack
		? sequences.find((sequence) => sequence.id === draggedTrack.sequence.id)
		: null;

	let ripplePrevious: TimelineSequenceLeftEdgeDragTarget['ripplePrevious'] =
		null;
	if (
		rippleEdit &&
		!trimBeforeOnly &&
		draggedTrack &&
		isCascadingSequence(draggedTrack.sequence) &&
		originalSequence &&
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

	if (!targets || !ripplePrevious) {
		return targets;
	}

	return targets.map((target) => ({...target, ripplePrevious}));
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
	const [rightTrack] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [draggedNodePathInfo],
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
							'source-end',
						],
						[naturalDuration ?? Infinity, 'content-end'],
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
		// Source-only and rolling trims. Empty for the trims of `trim`.
		targets: readonly TimelineSequenceLeftEdgeDragTarget[];
		// The start trim of `self-trim` and `head-trim`.
		trim: {
			readonly trim: Extract<TimelineLayerTrim, {canTrim: true}>;
			readonly draggedParentClock: ParentClock;
			readonly startMoves: boolean;
		} | null;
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

		const changes = dragState.trim
			? toSaveSequencePropChanges(
					dragState.trim.trim.getResult({delta: dragState.latestDeltaFrames})
						.propChanges,
				)
			: getTimelineSequenceLeftEdgeDragChanges({
					targets: dragState.targets,
					deltaFrames: dragState.latestDeltaFrames,
					trimBeforeOnly: dragState.mode === 'source-only',
				});
		const numberOfTargets =
			dragState.trim?.trim.nodePathInfos.length ?? dragState.targets.length;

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
			actionLabel:
				dragState.mode === 'rolling'
					? 'Roll edit'
					: dragState.mode === 'source-only'
						? numberOfTargets > 1
							? 'Adjust source start of selected sequences'
							: 'Adjust source start'
						: numberOfTargets > 1
							? 'Resize selected sequences'
							: 'Resize sequence',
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

			const trimsStart = mode === 'self-trim' || mode === 'head-trim';
			const getTrim = (statuses: PropStatuses) => {
				if (!canCalculateDelta || blockedReason !== null) {
					return null;
				}

				const trim = getTimelineLayerTrim({
					edge: 'start',
					layers: tracks,
					sequences,
					draggedNodePathInfo: latestNodePathInfo,
					selectedItems: latestSelectedItems,
					compositionDurationInFrames: timelineDurationInFrames,
					getSourceStatus: ({nodePathInfo: info}) => {
						const status =
							statuses[
								Internals.makeSequencePropsSubscriptionKey(
									info.sequenceSubscriptionKey,
								)
							];
						return status?.canUpdate ? status : null;
					},
					getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
					getMediaDurationDragLimits: null,
				});
				return trim.canTrim ? trim : null;
			};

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
									affectedNodePaths: trimsStart
										? (getTrim(propStatuses)?.nodePathInfos.map(
												(info) => info.sequenceSubscriptionKey,
											) ?? [])
										: getTargets(propStatuses).flatMap((target) =>
												target.ripplePrevious
													? target.positionField === null &&
														target.rollingDuration === null
														? [target.ripplePrevious.nodePath]
														: [target.nodePath, target.ripplePrevious.nodePath]
													: [target.nodePath],
											),
								})
							: propStatuses;
					const trim = trimsStart ? getTrim(preparedPropStatuses) : null;
					const targets = trimsStart ? [] : getTargets(preparedPropStatuses);
					const draggedKey = stringifySequenceSubscriptionKey(
						latestNodePathInfo.sequenceSubscriptionKey,
					);
					const draggedTarget =
						targets.find(
							(target) =>
								stringifySequenceSubscriptionKey(target.nodePath) ===
								draggedKey,
						) ?? (fillTarget ? targets[0] : undefined);
					const [draggedTrack] = findEditorLayers({
						layers: tracks,
						nodePathInfos: [
							trim?.nodePathInfos.find(
								(info) =>
									stringifySequenceSubscriptionKey(
										info.sequenceSubscriptionKey,
									) === draggedKey,
							) ?? null,
						],
					});
					onDragStart(
						mode,
						blockedReason === null,
						blockedReason === null
							? trim
								? trim.nodePathInfos.map((info) => info.sequenceSubscriptionKey)
								: targets.map((target) => target.nodePath)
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
						trim:
							trim && draggedTrack
								? {
										trim,
										draggedParentClock: getParentClock(
											draggedTrack,
											draggedTrack.sequence.from,
										),
										// The start of a <Series> or <TransitionSeries> clip stays.
										startMoves: !isCascadingSequence(draggedTrack.sequence),
									}
								: null,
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
						const result: TimelineLayerTrimResult | null =
							dragState.trim?.trim.getResult({delta: deltaFrames}) ?? null;
						if (
							Math.abs(dx) >= timelineSequenceEdgeDragThresholdPx ||
							(result
								? result.propChanges
								: getTimelineSequenceLeftEdgeDragChanges({
										targets: dragState.targets,
										deltaFrames,
										trimBeforeOnly: dragState.mode === 'source-only',
									})
							).length > 0
						) {
							dragState.didMove = true;
						}

						if (
							deltaFrames === dragState.lastPreviewDeltaFrames &&
							(!dragState.didMove ||
								(result === null && draggedTarget === undefined) ||
								dragState.lastTooltipDelta !== null)
						) {
							return;
						}

						dragState.lastPreviewDeltaFrames = deltaFrames;

						const updates: DragOverrideUpdate[] = [];
						let limitReason: TimelineTrimLimitReason | null =
							result?.limitReasons
								.map(getVisibleTimelineTrimLimitReason)
								.find((reason) => reason !== null) ?? null;
						for (const [index, {nodePathInfo: info, key, value}] of (
							result?.optimisticValues ?? []
						).entries()) {
							queueStaticDragOverrideIfChanged({
								updates,
								previousValues: dragState.previousPreviewValues,
								nodePath: info.sequenceSubscriptionKey,
								key,
								value: value.value,
								initialValue:
									dragState.trim?.trim.initialValues[index].value.value ?? null,
							});
						}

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

							const {nextValues, targetIsAtLimit} =
								getTimelineSequenceLeftEdgeDragPreview({
									target,
									deltaFrames,
									trimBeforeOnly: dragState.mode === 'source-only',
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
										: getTimelineSequenceLeftEdgeDragLimitReason({
												target,
												nextValues,
											});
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

						let tooltipEdge: {
							readonly appliedDelta: number;
							readonly edgeDelta: number;
							readonly edgeClientDelta: number;
						} | null = null;
						if (dragState.didMove && result && dragState.trim) {
							const edgeDelta = dragState.trim.startMoves ? result.delta : 0;
							tooltipEdge = {
								appliedDelta: result.delta,
								edgeDelta,
								edgeClientDelta: toCompositionDelta(
									dragState.trim.draggedParentClock,
									edgeDelta,
								),
							};
						} else if (dragState.didMove && draggedTarget) {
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
							} else if (dragState.mode === 'source-only') {
								const values = getTimelineSequenceLeftEdgeDragValuesForTarget({
									target: draggedTarget,
									deltaFrames,
									trimBeforeOnly: true,
								});
								appliedDelta = toCompositionDelta(
									draggedTarget.parentPlaybackRate,
									NoReactInternals.getPlaybackDuration(
										draggedTarget.playbackRate,
										values.trimBefore - draggedTarget.initialTrimBefore,
										draggedTarget.initialDuration,
									) -
										(values.from - draggedTarget.initialFrom),
								);
							} else {
								appliedDelta = getTimelineSequenceLeftEdgeDragAppliedDelta({
									target: draggedTarget,
									deltaFrames,
								});
							}

							const edgeDelta =
								dragState.mode === 'source-only' ||
								(draggedTarget.positionField === null &&
									ripplePrevious === null)
									? 0
									: appliedDelta;
							tooltipEdge = {
								appliedDelta,
								edgeDelta,
								edgeClientDelta: fillTarget
									? edgeDelta
									: toCompositionDelta(
											draggedTarget.parentPlaybackRate,
											edgeDelta,
										),
							};
						}

						if (
							tooltipEdge &&
							(dragState.lastTooltipDelta !== tooltipEdge.appliedDelta ||
								dragState.lastTooltipReason !== limitReason)
						) {
							dragState.lastTooltipDelta = tooltipEdge.appliedDelta;
							dragState.lastTooltipReason = limitReason;
							setTrimTooltip({
								limitReason,
								deltaFrames: tooltipEdge.appliedDelta,
								edgeFrame: initialTimelineEdge + tooltipEdge.edgeDelta,
								x:
									initialEdgeClientX +
									tooltipEdge.edgeClientDelta * dragState.pxPerFrame,
								y: initialEdgeClientY,
							});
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
		lastPreviewDeltaFrames: number;
		didMove: boolean;
		pxPerFrame: number;
		move: TimelineLayerMove;
		latestResult: TimelineLayerMoveResult | null;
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

			const {move, latestResult} = dragState;
			if (
				!commit ||
				latestServerState.type !== 'connected' ||
				!move.canMove ||
				latestResult === null ||
				(latestResult.propChanges.length === 0 &&
					latestResult.keyframeChanges.length === 0 &&
					latestResult.effectKeyframeChanges.length === 0)
			) {
				dragState.preview.cancel();
				return;
			}

			if (
				[
					...latestResult.propChanges,
					...latestResult.keyframeChanges,
					...latestResult.effectKeyframeChanges,
				].some(
					({nodePathInfo: {sequenceSubscriptionKey}}) =>
						dragState.preview.getNodePath(sequenceSubscriptionKey) === null,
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
								frame: selection.frame + latestResult.delta,
							};
						}

						return selection.type === 'easing'
							? {
									...selection,
									fromFrame: selection.fromFrame + latestResult.delta,
									toFrame: selection.toFrame + latestResult.delta,
								}
							: selection;
					}),
				);
			}

			const getKeyframeMoves = ({
				nodePathInfo: {sequenceSubscriptionKey},
				key,
				schema,
				operation,
				keyframeDisplayOffsetAdjustmentDelta,
			}: TimelineLayerMoveResult['keyframeChanges'][number]) =>
				operation.moves.map((keyframe) => ({
					...keyframe,
					fileName: sequenceSubscriptionKey.absolutePath,
					nodePath: sequenceSubscriptionKey,
					fieldKey: key,
					schema,
					keyframeDisplayOffsetAdjustmentDelta:
						keyframeDisplayOffsetAdjustmentDelta ?? undefined,
				}));
			commitTimelineTimingEdit({
				preview: dragState.preview,
				operation: 'move',
				changes: latestResult.propChanges.map(
					({
						nodePathInfo: {sequenceSubscriptionKey},
						key,
						value,
						defaultValue,
						schema,
					}) => ({
						fileName: sequenceSubscriptionKey.absolutePath,
						nodePath: sequenceSubscriptionKey,
						fieldKey: key,
						value,
						defaultValue: JSON.stringify(defaultValue),
						schema,
					}),
				),
				movedKeyframes: {
					sequenceKeyframes:
						latestResult.keyframeChanges.flatMap(getKeyframeMoves),
					effectKeyframes: latestResult.effectKeyframeChanges.flatMap(
						(change) =>
							getKeyframeMoves(change).map((keyframe) => ({
								...keyframe,
								effectIndex: change.effectIndex,
							})),
					),
				},
				clientId: latestServerState.clientId,
				actionLabel:
					move.nodePathInfos.length > 1
						? 'Move selected sequences'
						: 'Move sequence',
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
			const move = getTimelineLayerMove({
				layers: tracks,
				sequences: sequencesRef.current,
				sequenceNodePaths: overrideIdToNodePathMappingsRef.current,
				draggedNodePathInfo: latestNodePathInfo,
				selectedItems: latestSelectedItems,
				compositionDurationInFrames: timelineDurationInFrames,
				getSourceStatus: (options) =>
					getSequenceMoveSourceStatus({
						...options,
						propStatuses: propStatusesRef.current,
					}),
				getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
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
				sources: move.canMove
					? move.nodePathInfos.map((item) => item.sequenceSubscriptionKey)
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
			if (!move.canMove && trackMove === null) {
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
				lastPreviewDeltaFrames: 0,
				didMove: false,
				pxPerFrame,
				move,
				latestResult: null,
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

						if (!dragState.move.canMove) return;
						const result = dragState.move.getResult({
							delta: pointerDeltaFrames,
							snapping: latestRef.current.editorSnapping
								? {pixelsPerFrame: dragState.pxPerFrame}
								: null,
						});
						const {delta: deltaFrames, snapFrame} = result;
						dragState.latestResult = result;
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

						dragState.preview.setDragOverridesBatch(
							result.optimisticValues.map(({nodePathInfo: info, ...value}) => ({
								...value,
								nodePath: info.sequenceSubscriptionKey,
							})),
							latestRef.current.updateDragOverridesBatch,
						);
						dragState.preview.setEffectDragOverridesBatch(
							result.effectOptimisticValues.map(
								({nodePathInfo: info, ...value}) => ({
									...value,
									nodePath: info.sequenceSubscriptionKey,
								}),
							),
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
		trim: {
			readonly trim: Extract<TimelineLayerTrim, {canTrim: true}>;
			readonly draggedParentClock: ParentClock;
		} | null;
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

		const changes = toSaveSequencePropChanges(
			dragState.trim?.trim.getResult({delta: dragState.latestDeltaFrames})
				.propChanges ?? [],
		);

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
			actionLabel:
				changes.length > 1 ? 'Resize selected sequences' : 'Resize sequence',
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

			const draggedSelectionKey =
				getTimelineSequenceSelectionKey(latestNodePathInfo);
			const getTrim = (statuses: PropStatuses) => {
				if (!canCalculateDelta) {
					return null;
				}

				const trim = getTimelineLayerTrim({
					edge: 'end',
					layers: tracks,
					sequences,
					draggedNodePathInfo: latestNodePathInfo,
					selectedItems: latestSelectedItems,
					compositionDurationInFrames: timelineDurationInFrames,
					getSourceStatus: ({nodePathInfo: info}) => {
						const status =
							statuses[
								Internals.makeSequencePropsSubscriptionKey(
									info.sequenceSubscriptionKey,
								)
							];
						return status?.canUpdate ? status : null;
					},
					getMediaDurationInSeconds: getCachedMediaDurationInSeconds,
					getMediaDurationDragLimits: (info) => {
						const selectionKey = getTimelineSequenceSelectionKey(info);
						return selectionKey === draggedSelectionKey
							? latestMediaDurationDragLimits
							: (mediaDurationDragLimitsRegistry?.current.get(selectionKey) ??
									null);
					},
				});
				return trim.canTrim ? trim : null;
			};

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
						affectedNodePaths:
							getTrim(propStatuses)?.nodePathInfos.map(
								(info) => info.sequenceSubscriptionKey,
							) ?? [],
					});
					const trim = getTrim(preparedPropStatuses);
					const draggedKey = stringifySequenceSubscriptionKey(
						latestNodePathInfo.sequenceSubscriptionKey,
					);
					const [draggedTrack] = findEditorLayers({
						layers: tracks,
						nodePathInfos: [
							trim?.nodePathInfos.find(
								(info) =>
									stringifySequenceSubscriptionKey(
										info.sequenceSubscriptionKey,
									) === draggedKey,
							) ?? null,
						],
					});
					onDragStart(
						true,
						trim?.nodePathInfos.map((info) => info.sequenceSubscriptionKey) ??
							[],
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
						trim:
							trim && draggedTrack
								? {
										trim,
										draggedParentClock: getParentClock(
											draggedTrack,
											Math.min(
												draggedTrack.sequence.from +
													draggedTrack.sequence.duration,
												timelineDurationInFrames,
											),
										),
									}
								: null,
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
						const result: TimelineLayerTrimResult | null =
							dragState.trim?.trim.getResult({delta: deltaFrames}) ?? null;
						if (
							Math.abs(dx) >= timelineSequenceEdgeDragThresholdPx ||
							(result?.propChanges.length ?? 0) > 0
						) {
							dragState.didMove = true;
						}

						if (
							deltaFrames === dragState.lastPreviewDeltaFrames &&
							(!dragState.didMove ||
								result === null ||
								dragState.lastTooltipDelta !== null)
						) {
							return;
						}

						dragState.lastPreviewDeltaFrames = deltaFrames;

						const updates: DragOverrideUpdate[] = [];
						for (const [index, {nodePathInfo: info, key, value}] of (
							result?.optimisticValues ?? []
						).entries()) {
							queueStaticDragOverrideIfChanged({
								updates,
								previousValues: dragState.previousPreviewValues,
								nodePath: info.sequenceSubscriptionKey,
								key,
								value: value.value,
								initialValue:
									dragState.trim?.trim.initialValues[index].value.value ?? null,
							});
						}

						const limitReason =
							result?.limitReasons
								.map(getVisibleTimelineTrimLimitReason)
								.find((reason) => reason !== null) ?? null;
						latestRef.current.onLimitChange(limitReason !== null);
						dragState.preview.setDragOverridesBatch(
							updates,
							latestRef.current.updateDragOverridesBatch,
						);

						if (dragState.didMove && result && dragState.trim) {
							const appliedDelta = result.delta;
							updateSnapFrameRef?.current(
								result.snapFrame === null
									? null
									: initialTimelineEdge + appliedDelta,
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
											dragState.trim.draggedParentClock,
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
