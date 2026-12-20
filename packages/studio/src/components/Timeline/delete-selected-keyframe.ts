import {getTimelineKeyframeDeletions} from '@remotion/sdk';
import type {PropStatuses} from 'remotion';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from '../../helpers/get-timeline-sequence-sort-key';
import type {useDeleteKeyframes} from './call-delete-keyframe';
import {getKeyframeRequests} from './get-keyframe-requests';
import {getTimelineKeyframeProp} from './get-timeline-keyframe-prop';

export const deleteSelectedKeyframes = ({
	keyframes,
	tracks,
	deleteKeyframes,
	clientId,
	propStatuses,
	timelinePosition,
}: {
	keyframes: {
		nodePathInfo: SequenceNodePathInfo;
		frame: number;
	}[];
	readonly tracks: readonly EditorLayer[];
	deleteKeyframes: ReturnType<typeof useDeleteKeyframes>;
	clientId: string;
	propStatuses: PropStatuses;
	timelinePosition: number;
}): Promise<void> | null => {
	const changes = getTimelineKeyframeDeletions({
		keyframes,
		getKeyframeProp: ({nodePathInfo}) =>
			getTimelineKeyframeProp({
				nodePathInfo,
				tracks,
				propStatuses,
				// The frames of selected keyframes belong to the video config that was
				// used when they were selected.
				preferLayerVideoConfig: false,
			}),
		playheadFrame: timelinePosition,
	});
	if (changes.length === 0) {
		return null;
	}

	return deleteKeyframes({
		...getKeyframeRequests(
			changes.map((change) => {
				const nodePath = change.nodePathInfo.sequenceSubscriptionKey;
				return {fileName: nodePath.absolutePath, nodePath, change};
			}),
		),
		clientId,
	});
};
