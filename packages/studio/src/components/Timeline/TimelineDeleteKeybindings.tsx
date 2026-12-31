import type React from 'react';
import {memo, useContext, useEffect} from 'react';
import {Internals} from 'remotion';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {useKeybinding} from '../../helpers/use-keybinding';
import {useConfirmationDialog} from '../ConfirmationDialog';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {duplicateSelectedTimelineItems} from './duplicate-selected-timeline-item';
import {splitSelectedTimelineItems} from './split-selected-timeline-item';
import {useTimelineRefs} from './timeline-refs';
import {
	useCurrentTimelineSelectionStateAsRef,
	useTimelineSelectionCanSelect,
} from './TimelineSelection';
import {useDeleteTimelineItems} from './use-delete-timeline-items';

const TimelineDeleteKeybindingsUnmemoized: React.FC = () => {
	const {getCurrentFrame} = useTimelineRefs();

	const keybindings = useKeybinding();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const calculateTimeline = useTimelineCalculator();
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const canSelect = useTimelineSelectionCanSelect();
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const confirm = useConfirmationDialog();
	const deleteTimelineItems = useDeleteTimelineItems();
	useEffect(() => {
		if (!canSelect) {
			return;
		}

		const deleteKey = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'deleteSelection',
			callback: (event) => {
				const [item] = currentSelection.current.getSnapshot().selectedItems;
				if (event.repeat && item?.type === 'marker') return;

				deleteTimelineItems(null);
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});
		if (previewServerState.type !== 'connected') {
			return () => deleteKey.unregister();
		}

		const duplicate = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'duplicateSequences',
			callback: () => {
				const {selectedItems} = currentSelection.current;
				if (selectedItems.length === 0) {
					return;
				}

				const duplicatePromise = duplicateSelectedTimelineItems({
					selections: selectedItems,
					confirm,
					propStatuses: propStatusesRef.current,
				});

				if (duplicatePromise === null) {
					return;
				}

				duplicatePromise.catch(() => undefined);
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});
		const split = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'splitSequences',
			callback: () => {
				const {selectedItems} = currentSelection.current;
				if (selectedItems.length === 0) {
					return;
				}

				const splitPromise = splitSelectedTimelineItems({
					selections: selectedItems,
					tracks: calculateTimeline({
						sequences: sequencesRef.current,
						overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
					}).tracks,
					propStatuses: propStatusesRef.current,
					splitFrame: getCurrentFrame(),
				});

				if (splitPromise === null) {
					return;
				}

				splitPromise.catch(() => undefined);
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

		return () => {
			deleteKey.unregister();
			duplicate.unregister();
			split.unregister();
		};
	}, [
		canSelect,
		confirm,
		currentSelection,
		deleteTimelineItems,
		keybindings,
		calculateTimeline,
		overrideIdToNodePathMappingsRef,
		propStatusesRef,
		previewServerState,
		sequencesRef,
		getCurrentFrame,
	]);

	return null;
};

export const TimelineDeleteKeybindings = memo(
	TimelineDeleteKeybindingsUnmemoized,
);
