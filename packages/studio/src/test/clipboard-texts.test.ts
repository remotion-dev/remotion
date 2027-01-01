import {expect, test} from 'bun:test';
import {
	getClipboardErrorText,
	getCopyReasonText,
	getCutReasonText,
	getPasteReasonText,
} from '../components/Timeline/clipboard-texts';

type Refused<T> = T extends {type: infer Type; reason: infer Reason}
	? Reason extends string
		? [Type, Reason]
		: never
	: never;

const saving = 'This layer is still being saved. Try again in a moment.';

test.each<[...Refused<Parameters<typeof getCopyReasonText>[0]>, string | null]>(
	[
		[null, 'nothing-selected', null],
		[
			'keyframes',
			'mixed-selection',
			'Select only keyframes and easings to copy',
		],
		['keyframes', 'source-unknown', saving],
		[
			'keyframes',
			'not-continuous',
			'Select a continuous keyframe range from one property to copy',
		],
		['easing', 'multiple-selected', 'Select one easing to copy'],
		['easing', 'source-unknown', saving],
		['easing', 'not-copyable', 'Cannot copy easing because it cannot be read'],
		['easing', 'segment-not-found', null],
		[
			'effects',
			'mixed-selection',
			'Cannot copy individual effects together with all effects',
		],
		['effects', 'source-unknown', saving],
		[
			'effects',
			'not-copyable',
			'Cannot copy effects because one of them contains values that cannot be copied',
		],
		[
			'effects',
			'unsupported-import',
			'Cannot copy effects because the import of one of them is not supported',
		],
		[
			'layer-prop',
			'multiple-selected',
			'Select one property to copy its value',
		],
		['layer-prop', 'source-unknown', saving],
		[
			'layer-prop',
			'not-copyable',
			'Cannot copy property because its value cannot be copied',
		],
		[
			'effect-prop',
			'multiple-selected',
			'Select one effect prop to copy its value',
		],
		['effect-prop', 'source-unknown', saving],
		[
			'effect-prop',
			'not-copyable',
			'Cannot copy effect prop because its value cannot be copied',
		],
	],
)('copying %s, %s', (type, reason, text) => {
	expect(
		getCopyReasonText({canCopy: false, type, reason} as Parameters<
			typeof getCopyReasonText
		>[0]),
	).toBe(text);
});

test.each([
	['nothing-selected', null],
	[
		'mixed-selection',
		'Cannot cut individual effects together with all effects',
	],
	['source-unknown', saving],
	[
		'not-copyable',
		'Cannot cut effects because one of them contains values that cannot be copied',
	],
	[
		'unsupported-import',
		'Cannot cut effects because the import of one of them is not supported',
	],
] as const)('cutting effects, %s', (reason, text) => {
	expect(getCutReasonText({canCut: false, reason})).toBe(text);
});

test.each<
	[...Refused<Parameters<typeof getPasteReasonText>[0]>, string | null]
>([
	[null, 'nothing-to-paste', null],
	[
		'keyframes',
		'unsupported-version',
		'Cannot paste keyframe copied from a different Remotion Studio version',
	],
	[
		'keyframes',
		'nothing-selected',
		'Select a property or keyframe to paste onto',
	],
	[
		'keyframes',
		'multiple-props',
		'Select one property or keyframe to paste onto',
	],
	['keyframes', 'source-unknown', saving],
	[
		'keyframes',
		'not-editable',
		'Cannot paste onto a property that cannot be updated',
	],
	[
		'keyframes',
		'incompatible',
		'The copied keyframe is not compatible with this property',
	],
	[
		'easing',
		'unsupported-version',
		'Cannot paste easing copied from a different Remotion Studio version',
	],
	['easing', 'nothing-selected', 'Select an easing to paste onto'],
	['easing', 'source-unknown', saving],
	[
		'easing',
		'not-editable',
		'Cannot paste onto an easing that cannot be updated',
	],
	['easing', 'segment-not-found', null],
	[
		'layer-prop',
		'unsupported-version',
		'Cannot paste property copied from a different Remotion Studio version',
	],
	[
		'layer-prop',
		'nothing-selected',
		'Select a property or sequence to paste onto',
	],
	[
		'layer-prop',
		'different-prop',
		'Select the same property to paste this value',
	],
	['layer-prop', 'source-unknown', saving],
	[
		'layer-prop',
		'not-editable',
		'Cannot paste onto a property that cannot be updated',
	],
	[
		'layer-prop',
		'incompatible',
		'The copied value is not compatible with this property',
	],
	[
		'effect-prop',
		'unsupported-version',
		'Cannot paste effect prop copied from a different Remotion Studio version',
	],
	[
		'effect-prop',
		'nothing-selected',
		'Select matching effect props or effects to paste onto',
	],
	[
		'effect-prop',
		'effects-not-supported',
		'This sequence does not support effects',
	],
	[
		'effect-prop',
		'different-effect',
		'Select an effect of the same type to paste this prop',
	],
	[
		'effect-prop',
		'different-prop',
		'Select the same effect prop, or an effect with that prop',
	],
	['effect-prop', 'source-unknown', saving],
	[
		'effect-prop',
		'not-editable',
		'Cannot paste onto an effect prop that cannot be updated',
	],
	[
		'effect-prop',
		'incompatible',
		'The copied value is not compatible with this property',
	],
	[
		'effects',
		'unsupported-version',
		'Cannot paste effects copied from a different Remotion Studio version',
	],
	['effects', 'nothing-selected', 'Select a sequence to paste effects onto'],
	['effects', 'multiple-layers', 'Select one target sequence to paste effects'],
	[
		'effects',
		'effects-not-supported',
		'This sequence does not support effects',
	],
])('pasting %s, %s', (type, reason, text) => {
	expect(
		getPasteReasonText({canPaste: false, type, reason} as Parameters<
			typeof getPasteReasonText
		>[0]),
	).toBe(text);
});

test.each([
	['keyframes', 'Could not copy keyframe: Denied'],
	['easing', 'Could not copy easing: Denied'],
	['layer-prop', 'Could not copy property: Denied'],
	['effect-prop', 'Could not copy effect prop: Denied'],
	['effects', 'Could not copy effects: Denied'],
	['cut', 'Could not cut effects: Denied'],
	['paste', 'Could not paste: Denied'],
] as const)('a failed action, %s', (action, text) => {
	expect(getClipboardErrorText(action, new Error('Denied'))).toBe(text);
});
