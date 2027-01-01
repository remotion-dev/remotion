import {
	optimisticUpdateEffectKeyframeSettings,
	optimisticUpdateSequenceKeyframeSettings,
	type BatchUpdateKeyframeSettingsRequest,
	type KeyframeSettings,
} from '@remotion/studio-shared';
import type {SequencePropsSubscriptionKey, InteractivitySchema} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {callApi} from '../call-api';
import {showNotification} from '../Notifications/NotificationCenter';
import {
	commitKeyframeChanges,
	type KeyframePreviewContext,
} from './preview-keyframe-changes';

const batchUpdateKeyframeSettings = (
	request: BatchUpdateKeyframeSettingsRequest,
) => {
	const browserStudioOperations = getBrowserStudioOperations();
	if (!browserStudioOperations) {
		return callApi('/api/batch-update-keyframe-settings', request);
	}

	return browserStudioOperations.keyframes
		? browserStudioOperations.keyframes.batchUpdateKeyframeSettings(request)
		: Promise.reject(new Error('Keyframe editing is unavailable'));
};

type BatchSequenceKeyframeSettingsUpdate = {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	settings: KeyframeSettings;
	schema: InteractivitySchema;
};

type BatchEffectKeyframeSettingsUpdate = BatchSequenceKeyframeSettingsUpdate & {
	effectIndex: number;
};

export const callBatchUpdateKeyframeSettings = ({
	sequenceKeyframes,
	effectKeyframes,
	setters,
	getSnapshot,
	clientId,
}: {
	sequenceKeyframes: BatchSequenceKeyframeSettingsUpdate[];
	effectKeyframes: BatchEffectKeyframeSettingsUpdate[];
	clientId: string;
} & KeyframePreviewContext): Promise<void> => {
	return commitKeyframeChanges({
		setters,
		getSnapshot,
		sequenceKeyframes,
		effectKeyframes,
		applySequence: (previous, keyframe) =>
			optimisticUpdateSequenceKeyframeSettings({
				previous,
				fieldKey: keyframe.fieldKey,
				settings: keyframe.settings,
			}),
		applyEffect: (previous, keyframe) =>
			optimisticUpdateEffectKeyframeSettings({
				previous,
				fieldKey: keyframe.fieldKey,
				effectIndex: keyframe.effectIndex,
				settings: keyframe.settings,
			}),
		// Updating keyframe settings keeps the node paths.
		save: (request) =>
			batchUpdateKeyframeSettings(request).then(({results}) => ({
				results,
				nodePathMutation: null,
			})),
		request: {
			sequenceKeyframes: sequenceKeyframes.map((update) => ({
				fileName: update.fileName,
				nodePath: update.nodePath,
				key: update.fieldKey,
				settings: update.settings,
				schema: update.schema,
			})),
			effectKeyframes: effectKeyframes.map((update) => ({
				fileName: update.fileName,
				sequenceNodePath: update.nodePath,
				effectIndex: update.effectIndex,
				key: update.fieldKey,
				settings: update.settings,
				schema: update.schema,
			})),
			clientId,
		},
	}).catch((err) => {
		showNotification(
			`Could not update keyframe settings: ${err instanceof Error ? err.message : String(err)}`,
			4000,
		);
		throw err;
	});
};
