import {
	optimisticDeleteEffectKeyframe,
	optimisticDeleteSequenceKeyframe,
	type DeleteKeyframesRequest,
} from '@remotion/studio-shared';
import {useCallback, useContext} from 'react';
import type {SequencePropsSubscriptionKey, InteractivitySchema} from 'remotion';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {callApi} from '../call-api';
import {showNotification} from '../Notifications/NotificationCenter';
import {
	commitKeyframeChanges,
	type KeyframePreviewContext,
} from './preview-keyframe-changes';

export type DeleteSequenceKeyframeChange = {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	sourceFrame: number;
	schema: InteractivitySchema;
	valueWhenLastKeyframeDeleted: unknown | null;
};

export type DeleteEffectKeyframeChange = DeleteSequenceKeyframeChange & {
	effectIndex: number;
};

const deleteKeyframes = (request: DeleteKeyframesRequest) => {
	const browserStudioOperations = getBrowserStudioOperations();
	if (!browserStudioOperations) {
		return callApi('/api/delete-keyframes', request);
	}

	return browserStudioOperations.keyframes
		? browserStudioOperations.keyframes.deleteKeyframes(request)
		: Promise.reject(new Error('Keyframe editing is unavailable'));
};

type DeleteKeyframesAction = {
	sequenceKeyframes: DeleteSequenceKeyframeChange[];
	effectKeyframes: DeleteEffectKeyframeChange[];
	clientId: string;
};

export const callDeleteKeyframes = ({
	sequenceKeyframes,
	effectKeyframes,
	clientId,
	setters,
	getSnapshot,
}: DeleteKeyframesAction & KeyframePreviewContext): Promise<void> => {
	return commitKeyframeChanges({
		setters,
		getSnapshot,
		sequenceKeyframes,
		effectKeyframes,
		applySequence: (previous, keyframe) =>
			optimisticDeleteSequenceKeyframe({
				previous,
				fieldKey: keyframe.fieldKey,
				frame: keyframe.sourceFrame,
				valueWhenLastKeyframeDeleted: keyframe.valueWhenLastKeyframeDeleted,
				videoConfigValues: keyframe.nodePath.videoConfigValues,
			}),
		applyEffect: (previous, keyframe) =>
			optimisticDeleteEffectKeyframe({
				previous,
				fieldKey: keyframe.fieldKey,
				effectIndex: keyframe.effectIndex,
				frame: keyframe.sourceFrame,
				valueWhenLastKeyframeDeleted: keyframe.valueWhenLastKeyframeDeleted,
				videoConfigValues: keyframe.nodePath.videoConfigValues,
			}),
		// Deleting keyframes keeps the node paths.
		save: (request) =>
			deleteKeyframes(request).then(({results}) => ({
				results,
				nodePathMutation: null,
			})),
		request: {
			sequenceKeyframes: sequenceKeyframes.map((keyframe) => ({
				fileName: keyframe.fileName,
				nodePath: keyframe.nodePath,
				key: keyframe.fieldKey,
				frame: keyframe.sourceFrame,
				schema: keyframe.schema,
				valueWhenLastKeyframeDeleted: keyframe.valueWhenLastKeyframeDeleted,
			})),
			effectKeyframes: effectKeyframes.map((keyframe) => ({
				fileName: keyframe.fileName,
				sequenceNodePath: keyframe.nodePath,
				effectIndex: keyframe.effectIndex,
				key: keyframe.fieldKey,
				frame: keyframe.sourceFrame,
				schema: keyframe.schema,
				valueWhenLastKeyframeDeleted: keyframe.valueWhenLastKeyframeDeleted,
			})),
			clientId,
		},
	});
};

export const useDeleteKeyframes = ({
	notifyOnError,
}: {
	notifyOnError: boolean;
}) => {
	const setters = useContext(Internals.VisualModeSettersContext);
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	return useCallback(
		(action: DeleteKeyframesAction) =>
			callDeleteKeyframes({...action, setters, getSnapshot}).catch((error) => {
				if (notifyOnError)
					showNotification(
						`Could not delete keyframe: ${error instanceof Error ? error.message : String(error)}`,
						4000,
					);
				throw error;
			}),
		[getSnapshot, notifyOnError, setters],
	);
};
