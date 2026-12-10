import {useCallback} from 'react';
import {formatContextForAgents} from '../../helpers/format-file-location';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {createTrackLookupForNodePathInfo} from './find-track-for-node-path-info';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {useTimelineKeyframeTracksRef} from './TimelineKeyframeTracksContext';
import {
	getTimelineSelectionKey,
	useCurrentTimelineSelectionStateAsRef,
	type useTimelineKeyframeSelection,
} from './TimelineSelection';
import {getOriginalLocationFromStack} from './TimelineStack/get-stack';

export const useKeyframeCopyContextMenu = ({
	onSelect,
	selectable,
	selected,
	selectionItem,
}: ReturnType<typeof useTimelineKeyframeSelection>) => {
	const tracks = useTimelineKeyframeTracksRef();
	const currentSelection = useCurrentTimelineSelectionStateAsRef();

	return useCallback(
		(event: MouseEvent): ComboboxValue[] | false => {
			if (!selectable) {
				return false;
			}

			if (!selected) {
				onSelect({
					shiftKey: event.shiftKey,
					toggleKey: event.metaKey || event.ctrlKey,
				});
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

				const field = parseKeyframeFieldFromNodePath(
					item.nodePathInfo.auxiliaryKeys,
				);
				const stack = findTrack(item.nodePathInfo)?.sequence.getStack();
				if (!field || !stack) {
					return [];
				}

				const property =
					field.type === 'effect' ? 'Effect property' : 'Property';
				const timing =
					item.type === 'keyframe'
						? `keyframe at frame ${item.frame}`
						: `easing from frame ${item.fromFrame} to ${item.toFrame}`;
				return [{name: `${property} "${field.fieldKey}", ${timing}`, stack}];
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
		[currentSelection, onSelect, selectable, selected, selectionItem, tracks],
	);
};
