import type {TimelineCopy, TimelineCut, TimelinePaste} from '@remotion/sdk';

type RefusedCopy = Extract<TimelineCopy, {canCopy: false}>;
type RefusedCut = Extract<TimelineCut, {canCut: false}>;
type RefusedPaste = Extract<TimelinePaste, {canPaste: false}>;

export const statusUnknownMessage =
	'This layer is still being saved. Try again in a moment.';

const effectReasons = (action: 'copy' | 'cut') => ({
	'mixed-selection': `Cannot ${action} individual effects together with all effects`,
	'source-unknown': statusUnknownMessage,
	'not-copyable': `Cannot ${action} effects because one of them contains values that cannot be copied`,
	'unsupported-import': `Cannot ${action} effects because the import of one of them is not supported`,
});

const copyReasons = {
	'layer-prop': {
		'multiple-selected': 'Select one property to copy its value',
		'source-unknown': statusUnknownMessage,
		'not-copyable': 'Cannot copy property because its value cannot be copied',
	},
	'effect-prop': {
		'multiple-selected': 'Select one effect prop to copy its value',
		'source-unknown': statusUnknownMessage,
		'not-copyable':
			'Cannot copy effect prop because its value cannot be copied',
	},
};

const pasteReasons: {
	[Type in NonNullable<RefusedPaste['type']>]: Record<
		Extract<RefusedPaste, {type: Type}>['reason'],
		string
	>;
} = {
	'layer-prop': {
		'unsupported-version':
			'Cannot paste property copied from a different Remotion Studio version',
		'nothing-selected': 'Select a property or sequence to paste onto',
		'different-prop': 'Select the same property to paste this value',
		'source-unknown': statusUnknownMessage,
		'not-editable': 'Cannot paste onto a property that cannot be updated',
		incompatible: 'The copied value is not compatible with this property',
	},
	'effect-prop': {
		'unsupported-version':
			'Cannot paste effect prop copied from a different Remotion Studio version',
		'nothing-selected': 'Select matching effect props or effects to paste onto',
		'effects-not-supported': 'This sequence does not support effects',
		'different-effect': 'Select an effect of the same type to paste this prop',
		'different-prop':
			'Select the same effect prop, or an effect with that prop',
		'source-unknown': statusUnknownMessage,
		'not-editable': 'Cannot paste onto an effect prop that cannot be updated',
		incompatible: 'The copied value is not compatible with this property',
	},
	effects: {
		'unsupported-version':
			'Cannot paste effects copied from a different Remotion Studio version',
		'nothing-selected': 'Select a sequence to paste effects onto',
		'multiple-layers': 'Select one target sequence to paste effects',
		'effects-not-supported': 'This sequence does not support effects',
	},
};

const failedActions = {
	'layer-prop': 'copy property',
	'effect-prop': 'copy effect prop',
	effects: 'copy effects',
	cut: 'cut effects',
	paste: 'paste',
};

export const getClipboardErrorText = (
	action: keyof typeof failedActions,
	error: unknown,
): string => `Could not ${failedActions[action]}: ${(error as Error).message}`;

// `null` if nothing happens because the action does not apply.
export const getCopyReasonText = (copy: RefusedCopy): string | null => {
	if (copy.type === null) return null;
	return copy.type === 'effects'
		? effectReasons('copy')[copy.reason]
		: copyReasons[copy.type][copy.reason];
};

export const getCutReasonText = ({reason}: RefusedCut): string | null =>
	reason === 'nothing-selected' ? null : effectReasons('cut')[reason];

export const getPasteReasonText = (paste: RefusedPaste): string | null => {
	switch (paste.type) {
		case null:
			return null;
		case 'layer-prop':
			return pasteReasons['layer-prop'][paste.reason];
		case 'effect-prop':
			return pasteReasons['effect-prop'][paste.reason];
		case 'effects':
			return pasteReasons.effects[paste.reason];
		default:
			throw new Error(`Unexpected paste: ${paste satisfies never}`);
	}
};
