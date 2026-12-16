import {EditorInternals} from '@remotion/sdk';
import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {formatContextForAgents} from '../../helpers/format-file-location';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {getKeyframeContextName} from './get-keyframe-context-name';
import {useTimelineKeyframeTracksRef} from './TimelineKeyframeTracksContext';
import {
	getTimelineSelectionKey,
	getTimelineSelectionInteraction,
	useCurrentTimelineSelectionStateAsRef,
	type useTimelineKeyframeSelection,
} from './TimelineSelection';
import {getOriginalLocationFromStack} from './TimelineStack/get-stack';

const {createTrackLookupForNodePathInfo} = EditorInternals;

export const useKeyframeCopyContextMenu = ({
	onSelect,
	selectable,
	selected,
	selectionItem,
}: ReturnType<typeof useTimelineKeyframeSelection>) => {
	const tracks = useTimelineKeyframeTracksRef();
	const propStatuses = useContext(Internals.VisualModePropStatusesRefContext);
	const currentSelection = useCurrentTimelineSelectionStateAsRef();

	return useCallback(
		(event: MouseEvent): ComboboxValue[] | false => {
			if (!selectable) {
				return false;
			}

			if (!selected) {
				onSelect(getTimelineSelectionInteraction(event));
			}

			const {selectedItems} = currentSelection.current.getSnapshot();
			const targetKey = getTimelineSelectionKey(selectionItem);
			const targets = selectedItems.some(
				(item) => getTimelineSelectionKey(item) === targetKey,
			)
				? selectedItems
				: [selectionItem];
			const findTrack = createTrackLookupForNodePathInfo(tracks.current);
			const entries = targets.flatMap((item) => {
				if (item.type !== 'keyframe' && item.type !== 'easing') {
					return [];
				}

				const track = findTrack(item.nodePathInfo);
				const stack = track?.sequence.getStack();
				if (!track || !stack) return [];
				const name = getKeyframeContextName(item, track, propStatuses.current);
				return name ? [{name, stack}] : [];
			});

			const getContext = async () => {
				const contexts = await Promise.all(
					entries.map(async ({name, stack}) => {
						const location = await getOriginalLocationFromStack(stack).catch(
							() => null,
						);
						return formatContextForAgents({
							location,
							name,
							root: window.remotion_cwd,
						});
					}),
				);
				return contexts.filter(Boolean).join('\n') || null;
			};

			return [
				getCopyContextForAgentsMenuItem({
					contextForAgents: entries.length > 0 ? getContext : null,
				}),
			];
		},
		[
			currentSelection,
			onSelect,
			propStatuses,
			selectable,
			selected,
			selectionItem,
			tracks,
		],
	);
};
