import type {EditorPropUpdate} from '@remotion/sdk';
import type {SaveSequencePropSourceEdit} from '@remotion/studio-shared';
import type {SaveSequencePropChange} from './save-sequence-prop';

export const propUpdateToSaveChange = (
	{key, value, defaultValue, retimeKeyframes}: EditorPropUpdate,
	sourceEdit: SaveSequencePropSourceEdit | null,
): Pick<
	SaveSequencePropChange,
	'fieldKey' | 'value' | 'defaultValue' | 'sourceEdit'
> => ({
	fieldKey: key,
	value,
	defaultValue: defaultValue === null ? null : JSON.stringify(defaultValue),
	sourceEdit: retimeKeyframes
		? {type: 'playback-rate'}
		: (sourceEdit ?? undefined),
});
