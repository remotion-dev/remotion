import React, {
	createContext,
	useContext,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from 'react';
import {useMobileLayout} from '../helpers/mobile-layout';
import {
	PanelWidthContext,
	useWindowBreakpoint,
} from '../helpers/use-breakpoint';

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

export const getSavedCollapsedState = (
	side: Sidebars,
): SidebarCollapsedState => {
	const state = window.localStorage.getItem(storageKey(side));
	return state === 'expanded' || state === 'collapsed' ? state : 'responsive';
};

const saveCollapsedState = (type: SidebarCollapsedState, sidebar: Sidebars) => {
	window.localStorage.setItem(storageKey(sidebar), type);
};

const defaults: Context = {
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
};

export const SidebarContext = createContext<Context>(defaults);

export const SidebarContextProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [leftState, setLeftState] = useState(() =>
		getSavedCollapsedState('left'),
	);

	const [leftSidebarOverlayOpen, setLeftSidebarOverlayOpen] = useState(false);

	const [sidebarCollapsedDuringDrag, setSidebarCollapsedDuringDrag] =
		useState<Sidebars | null>(null);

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
		const {left} = options;
		if (left !== null) {
			setLeftState((prev) => {
				const next = typeof left === 'function' ? left(prev) : left;
				saveCollapsedState(next, 'left');
				return next;
			});
		}
	}, []);

	const mobileLayout = useMobileLayout();
	const narrowLeftSidebar = useWindowBreakpoint(
		SIDEBAR_RESPONSIVE_BREAKPOINTS.left,
	);
	const expanded =
		leftState === 'expanded' ||
		(leftState === 'responsive' && !narrowLeftSidebar);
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
			...defaults,
			selectedSidebarPanel,
			setSelectedSidebarPanel,
			openSidebarPanel,
			leftSidebarOverlayOpen,
			setLeftSidebarOverlayOpen,
			sidebarCollapsedDuringDrag,
			setSidebarCollapsedDuringDrag,
			sidebarCollapsedStateLeft: leftState,
			setSidebarCollapsedState,
		};
	}, [
		selectedSidebarPanel,
		setSelectedSidebarPanel,
		openSidebarPanel,
		setSidebarCollapsedState,
		leftSidebarOverlayOpen,
		leftState,
		sidebarCollapsedDuringDrag,
	]);

	return (
		<SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>
	);
};

export const PanelSidebarProvider: React.FC<{
	readonly children: React.ReactNode;
	readonly width: number | null;
	readonly inspector: SidebarCollapsedState;
	readonly setInspector: React.Dispatch<
		React.SetStateAction<SidebarCollapsedState>
	>;
}> = ({children, width, inspector, setInspector}) => {
	const shared = useContext(SidebarContext);
	const [temporary, setTemporary] = useState(false);
	const [dragging, setDragging] = useState<Sidebars | null>(null);
	const setShared = shared.setSidebarCollapsedState;
	const split = width !== null;
	useEffect(() => {
		if (!split) {
			saveCollapsedState(inspector, 'right');
		}
	}, [inspector, split]);

	const setSidebarCollapsedState = useCallback<
		Context['setSidebarCollapsedState']
	>(
		({left, right}) => {
			if (left !== null) {
				setShared({left, right: null});
			}

			if (right !== null) {
				setTemporary(false);
				setInspector(right);
			}
		},
		[setShared, setInspector],
	);
	const value = useMemo(
		(): Context => ({
			...shared,
			rightSidebarTemporaryExpansion: temporary,
			setRightSidebarTemporaryExpansion: setTemporary,
			sidebarCollapsedStateRight: inspector,
			sidebarCollapsedDuringDrag: dragging ?? shared.sidebarCollapsedDuringDrag,
			setSidebarCollapsedDuringDrag: setDragging,
			setSidebarCollapsedState,
		}),
		[shared, temporary, inspector, dragging, setSidebarCollapsedState],
	);

	return (
		<PanelWidthContext.Provider value={width}>
			<SidebarContext.Provider value={value}>
				{children}
			</SidebarContext.Provider>
		</PanelWidthContext.Provider>
	);
};
