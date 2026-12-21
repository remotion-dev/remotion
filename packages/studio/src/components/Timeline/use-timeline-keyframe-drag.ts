import {
	getEditorKeyframeSourceFrame,
	startTimelineKeyframeDrag,
	type TimelineKeyframeDragEnd,
	type TimelineKeyframeProp,
} from '@remotion/sdk';
import type React from 'react';
import {useCallback, useContext} from 'react';
import {Internals, useVideoConfig} from 'remotion';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {startEscapeCancelableSession} from '../../helpers/escape-cancelable-pointer-session';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {TIMELINE_PADDING} from '../../helpers/timeline-layout';
import type {createCanvasDragPreview} from '../canvas-drag-preview';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from '../ForceSpecificCursor';
import {showNotification} from '../Notifications/NotificationCenter';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {callMoveKeyframes} from './call-move-keyframe';
import {finishKeyframePreview} from './finish-keyframe-preview';
import {getTimelineKeyframeProp} from './get-timeline-keyframe-prop';
import {useTimelineKeyframeDragState} from './TimelineKeyframeDragState';
import {
	getTimelineSelectionInteraction,
	getTimelineSelectionKey,
	useCurrentTimelineSelectionStateAsRef,
	type TimelineEasingSelection,
	type TimelineKeyframeSelection,
	type TimelineSelection,
	type TimelineSelectionInteraction,
} from './TimelineSelection';
import {TimelineWidthContext} from './TimelineWidthProvider';
import {useSequencePropPreview} from './use-sequence-prop-preview';

const saveKeyframeMoves = ({
	changes,
	preview,
	clientId,
	onError,
}: {
	readonly changes: TimelineKeyframeDragEnd['changes'];
	readonly preview: ReturnType<typeof createCanvasDragPreview>;
	readonly clientId: string;
	readonly onError: () => void;
}) => {
	const keyframes = changes.flatMap(
		({nodePathInfo, effectIndex, key, schema, operation}) => {
			const nodePath = preview.getNodePath(
				nodePathInfo.sequenceSubscriptionKey,
			);
			return nodePath === null
				? [null]
				: operation.moves.map((move) => ({
						...move,
						effectIndex,
						fieldKey: key,
						fileName: nodePath.absolutePath,
						nodePath,
						schema,
					}));
		},
	);
	if (keyframes.some((keyframe) => keyframe === null)) {
		preview.cancel();
		return;
	}

	const currentKeyframes = keyframes.filter(Internals.truthy);
	callMoveKeyframes({
		sequenceKeyframes: currentKeyframes.flatMap(({effectIndex, ...keyframe}) =>
			effectIndex === null ? [keyframe] : [],
		),
		effectKeyframes: currentKeyframes.flatMap(({effectIndex, ...keyframe}) =>
			effectIndex === null ? [] : [{...keyframe, effectIndex}],
		),
		setPropStatuses: preview.setPropStatuses,
		setPropStatusesBatch: preview.setPropStatusesBatch,
		clientId,
	})
		.then((response) => preview.acknowledgeKeyframes(response.results))
		.catch((error) => {
			onError();
			showNotification(
				`Could not move keyframes: ${error instanceof Error ? error.message : String(error)}`,
				4000,
			);
		});
};

export const useTimelineKeyframeDrag = ({
	item,
	onSelect,
	selectable,
	selected,
}: {
	readonly item: TimelineKeyframeSelection | TimelineEasingSelection;
	readonly onSelect: (interaction: TimelineSelectionInteraction) => void;
	readonly selectable: boolean;
	readonly selected: boolean;
}) => {
	const {durationInFrames} = useVideoConfig();
	const timelineWidth = useContext(TimelineWidthContext);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const calculateTimeline = useTimelineCalculator();
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {updateDragOverridesBatch, updateEffectDragOverridesBatch} = useContext(
		Internals.VisualModeSettersContext,
	);
	const {takePreview} = useSequencePropPreview();
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const {clearDraggedKeyframes, setDraggedEasings, setDraggedKeyframes} =
		useTimelineKeyframeDragState();

	return useCallback(
		(event: React.PointerEvent<HTMLButtonElement>) => {
			if (event.button !== 0 || !selectable) {
				return;
			}

			const interaction = getTimelineSelectionInteraction(event);
			if (timelineWidth === null || previewServerState.type !== 'connected') {
				if (item.type === 'easing') {
					event.preventDefault();
					event.stopPropagation();
					onSelect(interaction);
				}

				return;
			}

			const {clientId} = previewServerState;
			const marksKeyframes =
				item.type === 'keyframe' && selected && interaction.mode === 'replace';
			const propStatuses = propStatusesRef.current;
			const sequences = sequencesRef.current;
			const overrideIdsToNodePaths = overrideIdToNodePathMappingsRef.current;
			const props = new Map<TimelineKeyframeSelection, TimelineKeyframeProp>();
			let tracks: readonly EditorLayer[] | null = null;
			let previousSelections: readonly TimelineSelection[] = [];
			let movedKeyframes: readonly TimelineKeyframeSelection[] = [];
			let dragPreview: ReturnType<typeof takePreview> | null = null;
			let onSessionEnd: (() => void) | null = null;

			const cancelDrag = startTimelineKeyframeDrag({
				event,
				captureTarget: event.currentTarget,
				item,
				getSelectedItems: () => currentSelection.current.selectedItems,
				onSelect,
				getKeyframeProp: (keyframe) => {
					if (tracks === null) {
						previousSelections = currentSelection.current.selectedItems;
						({tracks} = calculateTimeline({sequences, overrideIdsToNodePaths}));
					}

					const prop = getTimelineKeyframeProp({
						nodePathInfo: keyframe.nodePathInfo,
						tracks,
						propStatuses,
						preferLayerVideoConfig: true,
					});
					if (prop !== null) {
						props.set(keyframe, prop);
					}

					return prop;
				},
				timelineWidth: timelineWidth - TIMELINE_PADDING * 2,
				durationInFrames,
				optimisticValues: {
					set: ({nodePathInfo, effectIndex, key, value}) => {
						dragPreview ??= takePreview();
						const nodePath = nodePathInfo.sequenceSubscriptionKey;
						if (effectIndex === null) {
							dragPreview.setDragOverridesBatch(
								[{nodePath, key, value}],
								updateDragOverridesBatch,
							);
						} else {
							dragPreview.setEffectDragOverridesBatch(
								[{nodePath, effectIndex, key, value}],
								updateEffectDragOverridesBatch,
							);
						}
					},
					clear: () => {
						dragPreview?.cancel();
						dragPreview = null;
					},
				},
				onDragStart: (keyframes) => {
					movedKeyframes = keyframes;
					forceSpecificCursor('default');
				},
				onDragMove: (delta) => {
					if (marksKeyframes) {
						setDraggedKeyframes(
							movedKeyframes.map(({nodePathInfo, frame}) => ({
								nodePathInfo,
								frame: frame + delta,
							})),
						);
					}

					const movedKeyframeKeys = new Set(
						movedKeyframes.map(getTimelineSelectionKey),
					);
					setDraggedEasings(
						currentSelection.current.selectedItems.flatMap((selection) => {
							if (selection.type !== 'easing') {
								return [];
							}

							const fromMoved = movedKeyframeKeys.has(
								getTimelineSelectionKey({
									type: 'keyframe',
									nodePathInfo: selection.nodePathInfo,
									frame: selection.fromFrame,
								}),
							);
							const toMoved = movedKeyframeKeys.has(
								getTimelineSelectionKey({
									type: 'keyframe',
									nodePathInfo: selection.nodePathInfo,
									frame: selection.toFrame,
								}),
							);
							if (!fromMoved && !toMoved) {
								return [];
							}

							return [
								{
									nodePathInfo: selection.nodePathInfo,
									segmentIndex: selection.segmentIndex,
									fromFrame: selection.fromFrame + (fromMoved ? delta : 0),
									toFrame: selection.toFrame + (toMoved ? delta : 0),
								},
							];
						}),
					);
				},
				onDragEnd: ({changes, selectedItems}) => {
					onSessionEnd?.();
					if (movedKeyframes.length > 0) {
						stopForcingSpecificCursor();
						clearDraggedKeyframes();
					}

					const preview = dragPreview;
					dragPreview = null;
					if (preview === null) {
						return;
					}

					const moved = changes.length > 0;
					const expectedSelections = moved
						? (selectedItems ?? currentSelection.current.selectedItems)
						: previousSelections;
					const finishPreview = () =>
						finishKeyframePreview({
							preview,
							reason: moved ? 'failure' : 'cancel',
							recoverSelection: true,
							targets: movedKeyframes.flatMap((keyframe) => {
								const prop = props.get(keyframe);
								return prop === undefined
									? []
									: [
											{
												nodePathInfo: prop.nodePathInfo,
												displayFrame: keyframe.frame,
												sourceFrame: getEditorKeyframeSourceFrame({
													...prop,
													frame: keyframe.frame,
												}),
											},
										];
							}),
							previousSelections,
							expectedSelections,
							currentSelection,
							getSnapshot,
						});

					if (!moved) {
						finishPreview();
						return;
					}

					// Dragging a line also makes the last selected item the start of the
					// next range.
					if (selectedItems !== null || item.type === 'easing') {
						currentSelection.current.selectItems(expectedSelections);
					}

					saveKeyframeMoves({
						changes,
						preview,
						clientId,
						onError: finishPreview,
					});
				},
			});
			if (cancelDrag !== null) {
				// An undo cancels the drag as well.
				startEscapeCancelableSession((onEnd) => {
					onSessionEnd = onEnd;
					return cancelDrag;
				});
			}
		},
		[
			calculateTimeline,
			clearDraggedKeyframes,
			currentSelection,
			durationInFrames,
			getSnapshot,
			item,
			onSelect,
			overrideIdToNodePathMappingsRef,
			previewServerState,
			propStatusesRef,
			selectable,
			selected,
			sequencesRef,
			setDraggedEasings,
			setDraggedKeyframes,
			takePreview,
			timelineWidth,
			updateDragOverridesBatch,
			updateEffectDragOverridesBatch,
		],
	);
};
