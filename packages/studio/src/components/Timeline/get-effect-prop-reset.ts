import {getEditorPropReset, type EditorPropReset} from '@remotion/sdk';

export const getEffectPropReset = ({
	field,
	key,
	propStatus,
}: Omit<Parameters<typeof getEditorPropReset>[0], 'schema'>): EditorPropReset =>
	field.default === undefined
		? {canReset: false, reason: 'no-default'}
		: getEditorPropReset({schema: {[key]: field}, field, key, propStatus});
