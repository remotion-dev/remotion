import {randomUUID} from 'node:crypto';
import type {
	SequenceNodePathMutation,
	SequenceNodePathRemapping,
} from '@remotion/studio-shared';
import {getLiveEventsListener} from './live-events';
import {validateSourceMutation} from './source-mutation-guard';

const mutationSessionId = randomUUID();
let mutationCounter = 0;
const listeners = new Set<(mutation: SequenceNodePathMutation) => void>();

export const subscribeToSequenceNodePathMutations = (
	listener: (mutation: SequenceNodePathMutation) => void,
) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const publishCommittedSequenceNodePathMutation = (
	files: Array<{
		absolutePath: string;
		remappings: SequenceNodePathRemapping[];
	}>,
	timelineSelection: SequenceNodePathMutation['timelineSelection'],
	applyWithoutFastRefresh = false,
): SequenceNodePathMutation => {
	mutationCounter++;
	const mutation: SequenceNodePathMutation = {
		mutationId: `${mutationSessionId}:${mutationCounter}`,
		...(applyWithoutFastRefresh ? {applyWithoutFastRefresh: true} : {}),
		timelineSelection,
		files,
	};

	getLiveEventsListener()?.sendEventToClient({
		type: 'sequence-node-paths-remapped',
		mutation,
	});
	for (const listener of listeners) {
		listener(mutation);
	}

	return mutation;
};

export const broadcastSequenceNodePathMutation = (
	...args: Parameters<typeof publishCommittedSequenceNodePathMutation>
): SequenceNodePathMutation => {
	validateSourceMutation();
	return publishCommittedSequenceNodePathMutation(...args);
};
