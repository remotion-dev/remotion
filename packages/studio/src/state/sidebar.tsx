import React, {
	createContext,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from 'react';
import {useMobileLayout} from '../helpers/mobile-layout';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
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
	toggleSidebarPanel: (panel: SidebarPanel) => void;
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

const readSidebarPreference = (
	classicKey: string,
	experimentalKey: string,
	defaultValue: string,
): string => {
	const storage = window.localStorage;
	const classicValue = storage.getItem(classicKey) ?? defaultValue;
	if (!getStudioExperimentalNewLayout()) {
		return classicValue;
	}

	const experimentalValue = storage.getItem(experimentalKey);
	if (experimentalValue !== null) {
		return experimentalValue;
	}

	storage.setItem(experimentalKey, classicValue);
	return classicValue;
};

const getSavedCollapsedState = (side: Sidebars): SidebarCollapsedState => {
	const key = storageKey(side);
	const state = readSidebarPreference(key, `${key}.experimental`, 'responsive');
	return state === 'expanded' || state === 'collapsed' ? state : 'responsive';
};

const saveCollapsedState = (type: SidebarCollapsedState, sidebar: Sidebars) => {
	const key = storageKey(sidebar);
	window.localStorage.setItem(
		getStudioExperimentalNewLayout() ? `${key}.experimental` : key,
		type,
	);
};

export const SidebarContext = createContext<Context>({
	selectedSidebarPanel: 'compositions',
	setSelectedSidebarPanel: () => undefined,
	openSidebarPanel: () => undefined,
	toggleSidebarPanel: () => undefined,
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
		const saved = readSidebarPreference(
			'remotion.sidebarPanel',
			activityPanelStorageKey,
			'compositions',
		);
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
	const expanded = mobileLayout
		? leftSidebarOverlayOpen
		: sidebarCollapsedState.left === 'expanded' ||
			(sidebarCollapsedState.left === 'responsive' && !narrowLeftSidebar);
	useEffect(() => {
		if (getStudioExperimentalNewLayout() && !mobileLayout) {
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

	const toggleSidebarPanel = useCallback(
		(panel: SidebarPanel) => {
			if (!expanded || selectedSidebarPanel !== panel) {
				openSidebarPanel(panel);
			} else if (mobileLayout) {
				setLeftSidebarOverlayOpen(false);
			} else {
				setSidebarCollapsedState({left: 'collapsed', right: null});
			}
		},
		[
			expanded,
			mobileLayout,
			openSidebarPanel,
			selectedSidebarPanel,
			setSidebarCollapsedState,
		],
	);

	const value: Context = useMemo(() => {
		return {
			selectedSidebarPanel,
			setSelectedSidebarPanel,
			openSidebarPanel,
			toggleSidebarPanel,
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
		toggleSidebarPanel,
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
