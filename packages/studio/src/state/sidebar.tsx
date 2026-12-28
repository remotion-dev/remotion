import React, {
	createContext,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from 'react';
import {useMobileLayout} from '../helpers/mobile-layout';
import {useBreakpoint} from '../helpers/use-breakpoint';

export const SIDEBAR_RESPONSIVE_BREAKPOINTS = {
	left: 1000,
	right: 800,
};

export type SidebarCollapsedState = 'collapsed' | 'expanded' | 'responsive';

export type SidebarPanel = 'compositions' | 'assets' | 'renders';

const activityPanelStorageKey = 'remotion.activityPanel';

type Context = {
	selectedSidebarPanel: SidebarPanel;
	setSelectedSidebarPanel: (panel: SidebarPanel) => void;
	openSidebarPanel: (panel: SidebarPanel) => void;
	leftSidebarOverlayOpen: boolean;
	setLeftSidebarOverlayOpen: React.Dispatch<React.SetStateAction<boolean>>;

	rightSidebarTemporaryExpansion: boolean;
	setRightSidebarTemporaryExpansion: React.Dispatch<
		React.SetStateAction<boolean>
	>;
	sidebarCollapsedDuringDrag: Sidebars | null;
	setSidebarCollapsedDuringDrag: (side: Sidebars | null) => void;
	sidebarCollapsedStateLeft: SidebarCollapsedState;
	setSidebarCollapsedState: (options: {
		left: null | React.SetStateAction<SidebarCollapsedState>;
		right: null | React.SetStateAction<SidebarCollapsedState>;
	}) => void;
	sidebarCollapsedStateRight: SidebarCollapsedState;
};

type Sidebars = 'left' | 'right';

const storageKey = (sidebar: Sidebars) => {
	if (sidebar === 'right') {
		return 'remotion.sidebarRightCollapsing.v2';
	}

	return 'remotion.sidebarCollapsing.v2';
};

const getSavedCollapsedState = (side: Sidebars): SidebarCollapsedState => {
	const state = window.localStorage.getItem(storageKey(side));
	return state === 'expanded' || state === 'collapsed' ? state : 'responsive';
};

const saveCollapsedState = (type: SidebarCollapsedState, sidebar: Sidebars) => {
	window.localStorage.setItem(storageKey(sidebar), type);
};

export const SidebarContext = createContext<Context>({
	selectedSidebarPanel: 'compositions',
	setSelectedSidebarPanel: () => undefined,
	openSidebarPanel: () => undefined,
	leftSidebarOverlayOpen: false,
	setLeftSidebarOverlayOpen: () => undefined,
	rightSidebarTemporaryExpansion: false,
	setRightSidebarTemporaryExpansion: () => undefined,
	sidebarCollapsedDuringDrag: null,
	setSidebarCollapsedDuringDrag: () => undefined,
	sidebarCollapsedStateLeft: 'responsive',
	setSidebarCollapsedState: () => {
		throw new Error('sidebar collapsed state');
	},
	sidebarCollapsedStateRight: 'responsive',
});

type SidebarState = {
	left: SidebarCollapsedState;
	right: SidebarCollapsedState;
};

export const SidebarContextProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [sidebarCollapsedState, setCollapsedState] = useState<SidebarState>(
		() => ({
			left: getSavedCollapsedState('left'),
			right: getSavedCollapsedState('right'),
		}),
	);

	const [leftSidebarOverlayOpen, setLeftSidebarOverlayOpen] = useState(false);

	const [sidebarCollapsedDuringDrag, setSidebarCollapsedDuringDrag] =
		useState<Sidebars | null>(null);
	const [rightSidebarTemporaryExpansion, setRightSidebarTemporaryExpansion] =
		useState(false);

	const [selectedSidebarPanel, setPanel] = useState<SidebarPanel>(() => {
		const saved = window.localStorage.getItem(activityPanelStorageKey);
		return saved === 'assets' || saved === 'renders' ? saved : 'compositions';
	});
	const setSelectedSidebarPanel = useCallback((panel: SidebarPanel) => {
		setPanel(panel);
		window.localStorage.setItem(activityPanelStorageKey, panel);
	}, []);
	const setSidebarCollapsedState = useCallback<
		Context['setSidebarCollapsedState']
	>((options) => {
		const {left, right} = options;
		if (right !== null) {
			setRightSidebarTemporaryExpansion(false);
		}

		setCollapsedState((f) => {
			const copied = {...f};
			if (left) {
				const updatedLeft = typeof left === 'function' ? left(f.left) : left;
				saveCollapsedState(updatedLeft, 'left');
				copied.left = updatedLeft;
			}

			if (right) {
				const updatedRight =
					typeof right === 'function' ? right(f.right) : right;
				saveCollapsedState(updatedRight, 'right');
				copied.right = updatedRight;
			}

			return copied;
		});
	}, []);

	const mobileLayout = useMobileLayout();
	const narrowLeftSidebar = useBreakpoint(SIDEBAR_RESPONSIVE_BREAKPOINTS.left);
	const expanded =
		sidebarCollapsedState.left === 'expanded' ||
		(sidebarCollapsedState.left === 'responsive' && !narrowLeftSidebar);
	useEffect(() => {
		if (!mobileLayout) {
			setLeftSidebarOverlayOpen(false);
		}
	}, [mobileLayout]);

	const openSidebarPanel = useCallback(
		(panel: SidebarPanel) => {
			setSelectedSidebarPanel(panel);
			if (mobileLayout) {
				setLeftSidebarOverlayOpen(true);
			} else if (!expanded) {
				setSidebarCollapsedState({left: 'expanded', right: null});
			}
		},
		[expanded, mobileLayout, setSelectedSidebarPanel, setSidebarCollapsedState],
	);

	const value: Context = useMemo(() => {
		return {
			selectedSidebarPanel,
			setSelectedSidebarPanel,
			openSidebarPanel,
			leftSidebarOverlayOpen,
			setLeftSidebarOverlayOpen,
			rightSidebarTemporaryExpansion,
			setRightSidebarTemporaryExpansion,
			sidebarCollapsedDuringDrag,
			setSidebarCollapsedDuringDrag,
			sidebarCollapsedStateLeft: sidebarCollapsedState.left,
			sidebarCollapsedStateRight: sidebarCollapsedState.right,
			setSidebarCollapsedState,
		};
	}, [
		selectedSidebarPanel,
		setSelectedSidebarPanel,
		openSidebarPanel,
		setSidebarCollapsedState,
		leftSidebarOverlayOpen,
		rightSidebarTemporaryExpansion,
		sidebarCollapsedState,
		sidebarCollapsedDuringDrag,
	]);

	return (
		<SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>
	);
};
