import {useCallback, useContext, useMemo} from 'react';
import {SIDEBAR_RESPONSIVE_BREAKPOINTS, SidebarContext} from '../state/sidebar';
import {useMobileLayout} from './mobile-layout';
import {useBreakpoint, useWindowBreakpoint} from './use-breakpoint';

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
	const inspectorNarrow = useBreakpoint(SIDEBAR_RESPONSIVE_BREAKPOINTS.right);
	const leftNarrow = useWindowBreakpoint(SIDEBAR_RESPONSIVE_BREAKPOINTS.left);
	const responsiveStatus = (side === 'left' ? leftNarrow : inspectorNarrow)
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

export const useSetInspectorVisible = () => {
	const {
		rightSidebarTemporaryExpansion,
		setRightSidebarTemporaryExpansion,
		setSidebarCollapsedState,
		sidebarCollapsedStateRight,
	} = useContext(SidebarContext);
	const narrow = useBreakpoint(SIDEBAR_RESPONSIVE_BREAKPOINTS.right);
	return useCallback(
		(visible: boolean) => {
			if (
				!visible &&
				narrow &&
				rightSidebarTemporaryExpansion &&
				sidebarCollapsedStateRight === 'responsive'
			) {
				setRightSidebarTemporaryExpansion(false);
				return;
			}

			setSidebarCollapsedState({
				left: null,
				right: visible ? 'expanded' : 'collapsed',
			});
		},
		[
			narrow,
			rightSidebarTemporaryExpansion,
			setRightSidebarTemporaryExpansion,
			setSidebarCollapsedState,
			sidebarCollapsedStateRight,
		],
	);
};
