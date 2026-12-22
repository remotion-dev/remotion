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
	keyframes: {
		'mixed-selection': 'Select only keyframes and easings to copy',
		'source-unknown': statusUnknownMessage,
		'not-continuous':
			'Select a continuous keyframe range from one property to copy',
	},
	easing: {
		'multiple-selected': 'Select one easing to copy',
		'source-unknown': statusUnknownMessage,
		'not-copyable': 'Cannot copy easing because it cannot be read',
		'segment-not-found': null,
	},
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
		string | null
	>;
} = {
	keyframes: {
		'unsupported-version':
			'Cannot paste keyframe copied from a different Remotion Studio version',
		'nothing-selected': 'Select a property or keyframe to paste onto',
		'multiple-props': 'Select one property or keyframe to paste onto',
		'source-unknown': statusUnknownMessage,
		'not-editable': 'Cannot paste onto a property that cannot be updated',
		incompatible: 'The copied keyframe is not compatible with this property',
	},
	easing: {
		'unsupported-version':
			'Cannot paste easing copied from a different Remotion Studio version',
		'nothing-selected': 'Select an easing to paste onto',
		'source-unknown': statusUnknownMessage,
		'not-editable': 'Cannot paste onto an easing that cannot be updated',
		'segment-not-found': null,
	},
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
	keyframes: 'copy keyframe',
	easing: 'copy easing',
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

export const getCopyReasonText = (copy: RefusedCopy): string | null => {
	switch (copy.type) {
		case null:
			return null;
		case 'keyframes':
			return copyReasons.keyframes[copy.reason];
		case 'easing':
			return copyReasons.easing[copy.reason];
		case 'effects':
			return effectReasons('copy')[copy.reason];
		default:
			return copyReasons[copy.type][copy.reason];
	}
};

export const getCutReasonText = ({reason}: RefusedCut): string | null =>
	reason === 'nothing-selected' ? null : effectReasons('cut')[reason];

export const getPasteReasonText = (paste: RefusedPaste): string | null => {
	switch (paste.type) {
		case null:
			return null;
		case 'keyframes':
			return pasteReasons.keyframes[paste.reason];
		case 'easing':
			return pasteReasons.easing[paste.reason];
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
