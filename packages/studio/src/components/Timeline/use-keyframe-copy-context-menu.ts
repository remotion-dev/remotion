import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {formatContextForAgents} from '../../helpers/format-file-location';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {createTrackLookupForNodePathInfo} from './find-track-for-node-path-info';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {getVolumeKeyframeAtDisplayFrame} from './get-timeline-keyframes';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {useTimelineKeyframeTracksRef} from './TimelineKeyframeTracksContext';
import {
	getTimelineSelectionKey,
	useCurrentTimelineSelectionStateAsRef,
	type useTimelineKeyframeSelection,
} from './TimelineSelection';
import {getOriginalLocationFromStack} from './TimelineStack/get-stack';
import {
	getStudioSequencePropStatus,
	getTrackVolumeKeyframeRanges,
} from './volume-callback-keyframes';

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
				const track = findTrack(item.nodePathInfo);
				const stack = track?.sequence.getStack();
				if (!field || !track || !stack) {
					return [];
				}

				const property =
					field.type === 'effect' ? 'Effect property' : 'Property';
				let timing =
					item.type === 'keyframe'
						? `keyframe at frame ${item.frame}`
						: `easing from frame ${item.fromFrame} to ${item.toFrame}`;
				if (field.type === 'sequence' && field.fieldKey === 'volume') {
					const ranges = getTrackVolumeKeyframeRanges(track.sequence);
					const status = getStudioSequencePropStatus(
						propStatuses.current,
						item.nodePathInfo.sequenceSubscriptionKey,
						field.fieldKey,
						ranges,
					);
					if (
						ranges &&
						status?.status === 'keyframed' &&
						status.keyframeSyntax === 'frame-callback'
					) {
						if (item.type === 'keyframe') {
							const point = getVolumeKeyframeAtDisplayFrame(
								item.frame,
								ranges(),
								status,
							);
							if (point) timing += ` (callback frame ${point.frame})`;
						} else {
							const from = status.keyframes[item.segmentIndex];
							const to = status.keyframes[item.segmentIndex + 1];
							if (from && to)
								timing += ` (callback frames ${from.frame} to ${to.frame})`;
						}
					}
				}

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
