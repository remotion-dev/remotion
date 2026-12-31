import {getTimelineSelectionAfterDeletion} from '@remotion/sdk';
import {LINEAR_KEYFRAME_EASING} from '@remotion/studio-shared';
import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {seek} from '../../api/seek';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {getSourceMutationRevision} from '../../helpers/source-mutation-queue';
import {getTimelineSelectionRevision} from '../../helpers/timeline-selection-revision';
import {useConfirmationDialog} from '../ConfirmationDialog';
import {useRemoveGuide} from '../EditorGuides/use-remove-guide';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {useDeleteKeyframes} from './call-delete-keyframe';
import {deleteSelectedTimelineItems} from './delete-selected-timeline-item';
import {getMarkerAfterDeletion, getMarkerNavigation} from './marker-navigation';
import {resetSelectedTimelineProps} from './reset-selected-timeline-props';
import {useTimelineRefs} from './timeline-refs';
import {
	type TimelineSelection,
	useCurrentTimelineSelectionStateAsRef,
} from './TimelineSelection';
import {
	getEasingSelections,
	getSelectedEasingUpdates,
	updateSelectedTimelineEasings,
} from './update-selected-easing';
import {usePlaybackRatePreview} from './use-playback-rate-preview';
import {useSequencePropPreview} from './use-sequence-prop-preview';

export const useDeleteTimelineItems = () => {
	const timelineRefs = useTimelineRefs();

	const calculateTimeline = useTimelineCalculator();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const setters = useContext(Internals.VisualModeSettersContext);
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	const deleteKeyframes = useDeleteKeyframes({notifyOnError: true});
	const removeGuide = useRemoveGuide();
	const {takePreview} = useSequencePropPreview();
	const {take: takePlaybackRatePreview} = usePlaybackRatePreview();
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const confirm = useConfirmationDialog();

	return useCallback(
		(selectedItemsOverride: readonly TimelineSelection[] | null) => {
			const {
				clearSelection,
				selectItems,
				getSnapshot: getSelection,
			} = currentSelection.current;
			const selectedItems =
				selectedItemsOverride ?? getSelection().selectedItems;
			const propStatuses = propStatusesRef.current;
			const timelinePosition = timelineRefs.getCurrentFrame();
			if (selectedItems.length === 0) {
				return;
			}

			const selectedGuide = selectedItems.find((item) => item.type === 'guide');
			if (selectedGuide) {
				removeGuide(selectedGuide.guideId);
				return;
			}

			if (previewServerState.type !== 'connected') {
				return;
			}

			const {clientId} = previewServerState;

			const {tracks} = calculateTimeline({
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
			});
			const selectionRevision = getTimelineSelectionRevision();
			const deletingMarkers = selectedItems.every(
				(item): item is Extract<TimelineSelection, {type: 'marker'}> =>
					item.type === 'marker' &&
					item.nodePathInfo.numberOfSequencesWithThisNodePath === 1,
			);
			const nextMarker =
				deletingMarkers && selectedItems.length === 1
					? getMarkerAfterDeletion(tracks, selectedItems[0])
					: null;
			const deletePromise = deleteSelectedTimelineItems({
				currentSelection,
				selections: selectedItems,
				tracks,
				deleteKeyframes,
				clientId,
				confirm,
				propStatuses,
				timelinePosition,
			});

			if (deletePromise !== null) {
				if (deletingMarkers) {
					selectItems(nextMarker ? [nextMarker.selection] : [], {
						revealInInspector: true,
					});
					const target = nextMarker
						? getMarkerNavigation(
								nextMarker.marker,
								timelineRefs.getCurrentDuration(),
								timelineRefs,
							)[0].goTo?.()
						: null;
					const revision = getTimelineSelectionRevision();
					const sourceRevision = getSourceMutationRevision();
					deletePromise
						.then((deleted) => {
							if (
								deleted ||
								revision !== getTimelineSelectionRevision() ||
								sourceRevision !== getSourceMutationRevision()
							)
								return;
							selectItems(selectedItems, {revealInInspector: true});
							if (target === timelineRefs.getCurrentFrame())
								seek(timelinePosition);
						})
						.catch(() => undefined);
					return;
				}

				if (
					selectedItems.every(
						(item) =>
							item.type === 'sequence-effect' ||
							item.type === 'sequence-all-effects',
					)
				) {
					deletePromise.catch(() => undefined);
					return;
				}

				const updateSelectionAfterDeletion = () => {
					const nextSelection = getTimelineSelectionAfterDeletion({
						selectedItems,
					});
					if (nextSelection.length === 0) {
						clearSelection();
					} else {
						selectItems(nextSelection);
					}
				};

				if (selectedItems.some((item) => item.type === 'keyframe')) {
					// Keyframes are removed optimistically. Update selection in the same
					// event so easing segments cannot inherit the deleted segments' indices.
					updateSelectionAfterDeletion();
					deletePromise.catch(() => undefined);
				} else {
					deletePromise
						.then((deleted) => {
							if (
								deleted &&
								selectionRevision === getTimelineSelectionRevision()
							) {
								updateSelectionAfterDeletion();
							}
						})
						.catch(() => undefined);
				}

				return;
			}

			const easingSelections = getEasingSelections(selectedItems);
			if (easingSelections.length === selectedItems.length) {
				const resetEasingPromise = updateSelectedTimelineEasings({
					updates: getSelectedEasingUpdates({
						selections: easingSelections,
						tracks,
						propStatuses,
					}),
					setters,
					getSnapshot,
					clientId,
					easing: LINEAR_KEYFRAME_EASING,
				});

				if (resetEasingPromise !== null) {
					resetEasingPromise.catch(() => undefined);
					return;
				}
			}

			const resetPromise = resetSelectedTimelineProps({
				selections: selectedItems,
				tracks,
				propStatuses,
				setPropStatuses: setters.setPropStatuses,
				clientId,
				takePreview,
				takePlaybackRatePreview,
			});

			if (resetPromise !== null) {
				resetPromise.catch(() => undefined);
			}
		},
		[
			deleteKeyframes,
			calculateTimeline,
			confirm,
			currentSelection,
			overrideIdToNodePathMappingsRef,
			previewServerState,
			propStatusesRef,
			sequencesRef,
			removeGuide,
			setters,
			getSnapshot,
			takePreview,
			takePlaybackRatePreview,
			timelineRefs,
		],
	);
};
