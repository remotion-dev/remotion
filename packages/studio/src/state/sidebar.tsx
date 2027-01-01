import React, {
	createContext,
	useContext,
	useCallback,
	useEffect,
	useMemo,
	useRef,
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
	leftSidebarOverlayPreview: boolean;
	setLeftSidebarOverlayOpen: (open: boolean) => void;
	onLeftSidebarHoverChange: (hovered: boolean) => void;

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
	leftSidebarOverlayPreview: false,
	setLeftSidebarOverlayOpen: () => undefined,
	onLeftSidebarHoverChange: () => undefined,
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

	const [overlay, setOverlay] = useState<'closed' | 'preview' | 'open'>(
		'closed',
	);
	const hoverTimer = useRef(0);
	const cancelHover = useCallback(() => {
		window.clearTimeout(hoverTimer.current);
	}, []);
	useEffect(() => cancelHover, [cancelHover]);

	const setLeftSidebarOverlayOpen = useCallback(
		(open: boolean) => {
			cancelHover();
			setOverlay(open ? 'open' : 'closed');
		},
		[cancelHover],
	);

	const onLeftSidebarHoverChange = useCallback(
		(hovered: boolean) => {
			cancelHover();
			// Ignore brief passes over the button and bridge the gap to the portal.
			const next = hovered ? 'preview' : 'closed';
			hoverTimer.current = window.setTimeout(
				() => {
					setOverlay((state) => (state === 'open' ? state : next));
				},
				hovered ? 80 : 120,
			);
		},
		[cancelHover],
	);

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
	>(
		(options) => {
			const {left} = options;
			if (left !== null) {
				setLeftSidebarOverlayOpen(false);
				setLeftState((prev) => {
					const next = typeof left === 'function' ? left(prev) : left;
					saveCollapsedState(next, 'left');
					return next;
				});
			}
		},
		[setLeftSidebarOverlayOpen],
	);

	const mobileLayout = useMobileLayout();
	const narrowLeftSidebar = useWindowBreakpoint(
		SIDEBAR_RESPONSIVE_BREAKPOINTS.left,
	);
	const expanded =
		!mobileLayout &&
		(leftState === 'expanded' ||
			(leftState === 'responsive' && !narrowLeftSidebar));
	useEffect(() => {
		setLeftSidebarOverlayOpen(false);
	}, [expanded, mobileLayout, setLeftSidebarOverlayOpen]);

	const openSidebarPanel = useCallback(
		(panel: SidebarPanel) => {
			setSelectedSidebarPanel(panel);
			if (mobileLayout) {
				setLeftSidebarOverlayOpen(true);
			} else if (!expanded) {
				setSidebarCollapsedState({left: 'expanded', right: null});
			}
		},
		[
			expanded,
			mobileLayout,
			setLeftSidebarOverlayOpen,
			setSelectedSidebarPanel,
			setSidebarCollapsedState,
		],
	);

	const value: Context = useMemo(() => {
		return {
			...defaults,
			selectedSidebarPanel,
			setSelectedSidebarPanel,
			openSidebarPanel,
			leftSidebarOverlayOpen: overlay !== 'closed',
			leftSidebarOverlayPreview: overlay === 'preview',
			setLeftSidebarOverlayOpen,
			onLeftSidebarHoverChange,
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
		overlay,
		setLeftSidebarOverlayOpen,
		onLeftSidebarHoverChange,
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
