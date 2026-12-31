import {Internals, type SequencePropsSubscriptionKey} from 'remotion';

type MarkerCommentOperation = {
	readonly type: 'editing' | 'saving';
	readonly getNodePath: () => SequencePropsSubscriptionKey | null;
};

const operations = new Set<MarkerCommentOperation>();

export const registerMarkerCommentOperation = (
	operation: MarkerCommentOperation,
) => {
	operations.add(operation);
	return () => {
		operations.delete(operation);
	};
};

export const getMarkerCommentState = (
	nodePath: SequencePropsSubscriptionKey | null,
) => {
	const state = {editing: false, saving: false};
	if (!nodePath || !operations.size) return state;

	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	for (const {type, getNodePath} of operations) {
		const path = getNodePath();
		if (path && Internals.makeSequencePropsSubscriptionKey(path) === key) {
			state[type] = true;
		}
	}

	return state;
};
