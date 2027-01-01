import {findEditorLayers} from '@remotion/sdk';
import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {formatContextForAgents} from '../../helpers/format-file-location';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {getKeyframeContextName} from './get-keyframe-context-name';
import {getLayerKeyframeTiming} from './sequence-keyframe-timing';
import {useTimelineKeyframeTracksRef} from './TimelineKeyframeTracksContext';
import {
	getTimelineSelectionKey,
	getTimelineSelectionInteraction,
	useCurrentTimelineSelectionStateAsRef,
	type useTimelineEasingSelection,
	type useTimelineKeyframeSelection,
} from './TimelineSelection';
import {getOriginalLocationFromStack} from './TimelineStack/get-stack';

export const useKeyframeCopyContextMenu = ({
	onSelect,
	selectable,
	selected,
	selectionItem,
}: ReturnType<
	typeof useTimelineKeyframeSelection | typeof useTimelineEasingSelection
>) => {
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
			const targetTracks = findEditorLayers({
				layers: tracks.current,
				nodePathInfos: targets.map((item) =>
					item.type === 'guide' ? null : item.nodePathInfo,
				),
			});
			const entries = targets.flatMap((item, index) => {
				if (item.type !== 'keyframe' && item.type !== 'easing') {
					return [];
				}

				const track = targetTracks[index];
				const stack = track?.sequence.getStack();
				if (!track || !stack) return [];
				const name = getKeyframeContextName(
					item,
					getLayerKeyframeTiming(track.sequence),
					propStatuses.current,
				);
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
