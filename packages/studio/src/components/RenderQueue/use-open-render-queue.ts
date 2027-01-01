import {useCallback, useContext} from 'react';
import {SidebarContext} from '../../state/sidebar';

export const useOpenRenderQueue = () => {
	const {openSidebarPanel} = useContext(SidebarContext);
	return useCallback(() => openSidebarPanel('renders'), [openSidebarPanel]);
};
