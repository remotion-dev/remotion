import {useCallback, useContext} from 'react';
import {getStudioExperimentalNewLayout} from '../../helpers/studio-runtime-config';
import {SidebarContext} from '../../state/sidebar';
import {optionsSidebarTabs} from '../options-sidebar-tabs';
import {persistSelectedOptionsSidebarPanel} from '../OptionsPanel';

export const useOpenRenderQueue = () => {
	const {openSidebarPanel, setSidebarCollapsedState} =
		useContext(SidebarContext);

	return useCallback(() => {
		if (getStudioExperimentalNewLayout()) {
			openSidebarPanel('renders');
			return;
		}

		setSidebarCollapsedState({left: null, right: 'expanded'});
		persistSelectedOptionsSidebarPanel('renders');
		optionsSidebarTabs.current?.selectRendersPanel();
	}, [openSidebarPanel, setSidebarCollapsedState]);
};
