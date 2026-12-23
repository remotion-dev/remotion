import {useCallback, useContext} from 'react';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {canUseEditorPicker} from './use-default-editor-info';
import {useOpenSettings} from './use-open-settings';

export const useConfigureDefaultApps = (): (() => void) | null => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const openSettings = useOpenSettings();
	const configureDefaultApps = useCallback(() => {
		openSettings('apps', null);
	}, [openSettings]);

	return canUseEditorPicker(previewServerState.type === 'connected')
		? configureDefaultApps
		: null;
};
