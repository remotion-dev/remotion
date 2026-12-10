import {useContext, useMemo} from 'react';
import {SIDEBAR_RESPONSIVE_BREAKPOINTS, SidebarContext} from '../state/sidebar';
import {useMobileLayout} from './mobile-layout';
import {useBreakpoint} from './use-breakpoint';

export {SIDEBAR_RESPONSIVE_BREAKPOINTS} from '../state/sidebar';

export const useResponsiveSidebarStatus = (
	side: 'left' | 'right',
): 'collapsed' | 'expanded' => {
	const {
		rightSidebarTemporaryExpansion,
		sidebarCollapsedStateLeft,
		sidebarCollapsedStateRight,
	} = useContext(SidebarContext);
	const isMobileLayout = useMobileLayout();
	const responsiveStatus = useBreakpoint(SIDEBAR_RESPONSIVE_BREAKPOINTS[side])
		? 'collapsed'
		: 'expanded';
	const collapsedState =
		side === 'left' ? sidebarCollapsedStateLeft : sidebarCollapsedStateRight;

	return useMemo((): 'expanded' | 'collapsed' => {
		if (side === 'left' && isMobileLayout) {
			return 'collapsed';
		}

		if (collapsedState === 'collapsed') {
			return 'collapsed';
		}

		if (collapsedState === 'expanded') {
			return 'expanded';
		}

		if (side === 'right' && rightSidebarTemporaryExpansion) {
			return 'expanded';
		}

		if (isMobileLayout) {
			return 'collapsed';
		}

		return responsiveStatus;
	}, [
		collapsedState,
		isMobileLayout,
		responsiveStatus,
		rightSidebarTemporaryExpansion,
		side,
	]);
};
