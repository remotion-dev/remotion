import type {SequencePropsSubscriptionKey} from 'remotion';

const serializeRegistryKey = ({
	fieldKey,
	nodePath,
}: {
	readonly fieldKey: string;
	readonly nodePath: SequencePropsSubscriptionKey;
}) => {
	return JSON.stringify({fieldKey, nodePath});
};

const registeredFields = new Map<string, HTMLTextAreaElement>();
const registeredCommitPendingCallbacks = new Map<string, () => boolean>();

export const registerFocusInspectorFieldElement = ({
	element,
	fieldKey,
	nodePath,
}: {
	readonly element: HTMLTextAreaElement | null;
	readonly fieldKey: string;
	readonly nodePath: SequencePropsSubscriptionKey | null;
}) => {
	if (nodePath === null) {
		return;
	}

	const key = serializeRegistryKey({fieldKey, nodePath});

	if (element === null) {
		registeredFields.delete(key);
		return;
	}

	registeredFields.set(key, element);
};

export const requestFocusInspectorField = ({
	fieldKey,
	nodePath,
	caretPosition,
}: {
	readonly fieldKey: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly caretPosition: number | null;
}) => {
	const element = registeredFields.get(
		serializeRegistryKey({fieldKey, nodePath}),
	);

	if (!element || !element.isConnected) {
		return false;
	}

	if (caretPosition !== null) {
		element.focus({preventScroll: true});
		element.setSelectionRange(caretPosition, caretPosition);
		return true;
	}

	// Called after the Inspector has mounted the requested field.
	element.scrollIntoView({block: 'center'});
	element.focus();
	element.select();
	return true;
};

export const registerCommitPendingInspectorField = ({
	commitPending,
	fieldKey,
	nodePath,
}: {
	readonly commitPending: (() => boolean) | null;
	readonly fieldKey: string;
	readonly nodePath: SequencePropsSubscriptionKey | null;
}) => {
	if (nodePath === null) {
		return;
	}

	const key = serializeRegistryKey({fieldKey, nodePath});
	if (commitPending === null) {
		registeredCommitPendingCallbacks.delete(key);
		return;
	}

	registeredCommitPendingCallbacks.set(key, commitPending);
};

export const commitPendingInspectorFields = () => {
	let committed = false;
	for (const commitPending of registeredCommitPendingCallbacks.values()) {
		committed = commitPending() || committed;
	}

	return committed;
};
