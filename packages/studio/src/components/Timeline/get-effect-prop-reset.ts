import {getEditorPropReset, type EditorPropReset} from '@remotion/sdk';

/** `premountFor` and the corners of `style.borderRadius` are only special as props of a layer. */
export const getEffectPropReset = ({
	field,
	key,
	propStatus,
}: Omit<Parameters<typeof getEditorPropReset>[0], 'schema'>): EditorPropReset =>
	field.default === undefined
		? {canReset: false, reason: 'no-default'}
		: getEditorPropReset({schema: {[key]: field}, field, key, propStatus});
