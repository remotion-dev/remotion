import type {CompositionRename} from '@remotion/studio-shared';
import React, {
	createContext,
	createRef,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {
	type CanvasContent,
	Internals,
	type PreviewSize,
	type VideoConfig,
} from 'remotion';
import {deriveCanvasContentFromUrl} from '../components/load-canvas-content-from-url';
import {getTabKey} from '../helpers/get-tab-key';
import {moveRecordKey} from '../helpers/move-record-key';
import {
	closedAllCanvasTabsStorageKey,
	getNavigationWindow,
	getRoute,
	getTabRoute,
	pushUrl,
	replaceUrl,
} from '../helpers/url-state';
import {getSavedCollapsedState, type SidebarCollapsedState} from './sidebar';

type TabView = {
	readonly videoId: string;
	readonly frame: number;
	readonly metadata: Pick<
		VideoConfig,
		'durationInFrames' | 'width' | 'height' | 'fps'
	> | null;
	readonly zoom: number | null;
	readonly preview: PreviewSize;
};

export type ElementsContent = {
	readonly type: 'elements';
	readonly libraryUrl: string | null;
	readonly targetCompositionId: string | null;
};

type TabContent = Exclude<CanvasContent, {type: 'elements'}> | ElementsContent;
export type EditorTab = TabContent & {readonly tabId: string};

const createInstanceId = () => Math.random().toString(36).slice(2);

const createTab = (
	content: CanvasContent | ElementsContent,
	previous: EditorTab | null,
	movedTabId: string | null,
): EditorTab => {
	const tabId = previous?.tabId ?? movedTabId ?? createInstanceId();
	if (content.type !== 'elements') {
		return previous ?? {...content, tabId};
	}

	if (!('libraryUrl' in content)) {
		return (
			previous ?? {
				type: 'elements',
				tabId,
				libraryUrl: null,
				targetCompositionId: null,
			}
		);
	}

	return {
		...content,
		tabId,
		libraryUrl:
			content.libraryUrl ??
			(previous?.type === 'elements' ? previous.libraryUrl : null),
	};
};

export type EditorPanel = {
	readonly instanceId: string;
	readonly container: React.RefObject<HTMLDivElement | null>;
	readonly views: React.RefObject<Record<string, TabView>>;
	readonly id: number;
	readonly inspector: SidebarCollapsedState;
	readonly pendingRenames: CompositionRename[];
	readonly tabs: EditorTab[];
	readonly selected: EditorTab | null;
	readonly recentlyClosed: {tab: CanvasContent; index: number}[];
};

type Workspace = {
	readonly panels: EditorPanel[];
	readonly activeId: number;
};

type PanelAction = {panelId: number} & (
	| {type: 'focus' | 'close-panel'}
	| {type: 'select'; content: React.SetStateAction<CanvasContent | null>}
	| {type: 'inspector'; state: React.SetStateAction<SidebarCollapsedState>}
	| {type: 'add-tabs'; tabs: CanvasContent[]}
	| {type: 'prune'; compositionIds: Set<string>}
	| {type: 'apply-rename'; rename: CompositionRename}
	| {type: 'close' | 'close-others'; content: CanvasContent}
	| {type: 'activate'; tab: EditorTab}
	| {type: 'open'; content: CanvasContent; index: number | null}
	| {type: 'select-library'; url: string}
	| {
			type: 'beside';
			content: CanvasContent;
			move: boolean;
			index: number | null;
	  }
	| {type: 'reorder'; content: CanvasContent; index: number}
);

type Action =
	| PanelAction
	| CompositionRename
	| {type: 'cancel-rename'; rename: CompositionRename};

const tabsKey = 'remotion.canvasTabs';
const workspaceKey = 'remotion.canvasPanels';
export const canvasTabDragMimeType = 'application/vnd.remotion.canvas-tab';

const parseTabs = (stored: unknown): EditorTab[] => {
	if (!Array.isArray(stored)) {
		return [];
	}

	const tabs: EditorTab[] = [];
	for (const item of stored) {
		if (typeof item !== 'object' || item === null) {
			continue;
		}

		let content: CanvasContent | ElementsContent | null = null;
		if (item.type === 'composition' && typeof item.compositionId === 'string') {
			content = {type: 'composition', compositionId: item.compositionId};
		} else if (item.type === 'asset' && typeof item.asset === 'string') {
			content = {type: 'asset', asset: item.asset};
		} else if (item.type === 'elements') {
			content = {
				type: 'elements',
				libraryUrl:
					typeof item.libraryUrl === 'string' ? item.libraryUrl : null,
				targetCompositionId:
					typeof item.targetCompositionId === 'string'
						? item.targetCompositionId
						: null,
			};
		} else if (item.type === 'settings' || item.type === 'new') {
			content = {type: item.type};
		} else if (item.type === 'output' && typeof item.path === 'string') {
			content = {
				type: 'output',
				path:
					item.outputPathVersion === 1
						? item.path
						: item.path.replace(
								window.remotion_fileSystemPlatform === 'win32'
									? /^[\\/]+/
									: /^\/+/,
								'',
							),
			};
		}

		if (content && !tabs.some((tab) => getTabKey(tab) === getTabKey(content))) {
			tabs.push(createTab(content, null, null));
		}
	}

	return tabs;
};

const serializeTabs = (tabs: EditorTab[]) =>
	tabs
		.filter((tab) => tab.type !== 'output-blob')
		.map(({tabId: _, ...tab}) =>
			tab.type === 'output' ? {...tab, outputPathVersion: 1} : tab,
		);

const initialWorkspace = (): Workspace => {
	let tabs: EditorTab[] = [];
	try {
		tabs = parseTabs(JSON.parse(sessionStorage.getItem(tabsKey) ?? '[]'));
		const saved = JSON.parse(sessionStorage.getItem(workspaceKey) ?? 'null');
		if (
			Array.isArray(saved?.panels) &&
			(saved.panels.length === 2 || saved.panels.length === 1)
		) {
			const panels: EditorPanel[] = saved.panels.map(
				(
					item: {
						id: number;
						tabs: unknown;
						selected: string | null;
						inspector: unknown;
						pendingRenames: CompositionRename[];
						views: Record<string, TabView>;
					},
					index: number,
				) => {
					const restored = parseTabs(item.tabs);
					const views: Record<string, TabView> = {};
					for (const tab of restored) {
						const key = getTabKey(tab);
						const view = item.views?.[key];
						if (
							view &&
							typeof view.videoId === 'string' &&
							Number.isFinite(view.frame) &&
							(view.zoom === null || Number.isFinite(view.zoom)) &&
							(view.preview?.size === 'auto' ||
								Number.isFinite(view.preview?.size)) &&
							Number.isFinite(view.preview?.translation?.x) &&
							Number.isFinite(view.preview?.translation?.y)
						) {
							views[key] = {...view, metadata: null};
						}
					}

					return {
						instanceId: createInstanceId(),
						container: createRef<HTMLDivElement>(),
						id: item.id ?? index,
						inspector:
							item.inspector === 'expanded' || item.inspector === 'collapsed'
								? item.inspector
								: 'responsive',
						tabs: restored,
						pendingRenames: Array.isArray(item.pendingRenames)
							? item.pendingRenames.filter(
									(rename) =>
										rename?.type === 'rename-composition' &&
										typeof rename.from === 'string' &&
										typeof rename.to === 'string' &&
										rename.from !== rename.to,
								)
							: [],
						views: {current: views},
						selected:
							restored.find((tab) => getTabKey(tab) === item.selected) ??
							restored[0] ??
							null,
						recentlyClosed: [],
					};
				},
			);
			const {id: activeId, selected} = panels[saved.active] ?? panels[0];
			const route = deriveCanvasContentFromUrl();
			if (
				selected &&
				route &&
				new Set(panels.map((panel) => panel.id)).size === panels.length &&
				panels.every(
					(panel) =>
						panel.selected && Number.isSafeInteger(panel.id) && panel.id >= 0,
				) &&
				getTabKey(selected) === getTabKey(route)
			) {
				return {panels, activeId};
			}
		}
	} catch {
		// Session storage may be unavailable in an embedded Studio.
	}

	return {
		panels: [
			{
				instanceId: createInstanceId(),
				container: createRef<HTMLDivElement>(),
				id: 0,
				tabs,
				selected: null,
				pendingRenames: [],
				recentlyClosed: [],
				views: {current: {}},
				inspector: getSavedCollapsedState('right'),
			},
		],
		activeId: 0,
	};
};

// Snapshot only open tabs. Frame updates do not re-render the workspace.
const getTabViews = (panel: EditorPanel, tabs: CanvasContent[]) => {
	const views: Record<string, TabView> = {};
	for (const tab of tabs) {
		const key = getTabKey(tab);
		if (panel.views.current[key]) {
			views[key] = panel.views.current[key];
		}
	}

	return views;
};

const insertTab = (
	panel: EditorPanel,
	content: CanvasContent | ElementsContent,
	index: number | null,
	movedTabId: string | null,
): EditorPanel => {
	const key = getTabKey(content);
	const previous = panel.tabs.findIndex((tab) => getTabKey(tab) === key);
	const tabs = [...panel.tabs];
	if (previous !== -1) {
		tabs.splice(previous, 1);
	}

	const target =
		index === null
			? previous === -1
				? tabs.length
				: previous
			: previous !== -1 && previous < index
				? index - 1
				: index;
	const selected = createTab(content, panel.tabs[previous] ?? null, movedTabId);
	tabs.splice(target, 0, selected);
	return {
		...panel,
		tabs,
		selected,
		recentlyClosed: panel.recentlyClosed.filter(
			({tab}) => getTabKey(tab) !== key,
		),
	};
};

const removeTab = (
	panel: EditorPanel,
	content: CanvasContent,
	moving: boolean,
): EditorPanel => {
	const key = getTabKey(content);
	const index = panel.tabs.findIndex((tab) => getTabKey(tab) === key);
	if (index === -1) {
		return panel;
	}

	const tabs = panel.tabs.filter((tab) => getTabKey(tab) !== key);
	return {
		...panel,
		tabs,
		selected:
			panel.selected && getTabKey(panel.selected) === key
				? (tabs[index] ?? tabs[index - 1] ?? null)
				: panel.selected,
		recentlyClosed: moving
			? panel.recentlyClosed
			: [{tab: content, index}, ...panel.recentlyClosed].slice(0, 20),
	};
};

const updateWorkspace = (state: Workspace, action: Action): Workspace => {
	const {panels, activeId} = state;
	if (action.type === 'rename-composition' || action.type === 'cancel-rename') {
		return {
			activeId,
			panels: panels.map((item) => ({
				...item,
				pendingRenames:
					action.type === 'cancel-rename'
						? item.pendingRenames.filter((rename) => rename !== action.rename)
						: [...item.pendingRenames, action],
			})),
		};
	}

	const panel = panels.find((p) => p.id === action.panelId);
	if (!panel) {
		return state;
	}

	const other = panels.find((p) => p.id !== panel.id);
	const update = (next: EditorPanel, focus: number) => ({
		panels: panels.map((p) => (p.id === panel.id ? next : p)),
		activeId: focus,
	});

	switch (action.type) {
		case 'focus':
			return activeId === panel.id ? state : {panels, activeId: panel.id};
		case 'select-library': {
			if (
				panel.selected?.type !== 'elements' ||
				panel.selected.libraryUrl === action.url
			) {
				return state;
			}

			return update(
				insertTab(
					panel,
					{...panel.selected, libraryUrl: action.url},
					null,
					null,
				),
				activeId,
			);
		}

		case 'inspector': {
			const inspector =
				typeof action.state === 'function'
					? action.state(panel.inspector)
					: action.state;
			return panel.inspector === inspector
				? state
				: update({...panel, inspector}, activeId);
		}

		case 'select': {
			const content =
				typeof action.content === 'function'
					? action.content(panel.selected)
					: action.content;
			if (content === panel.selected) {
				return state;
			}

			return update(
				content
					? insertTab(panel, content, null, null)
					: {...panel, selected: null},
				panel.id,
			);
		}

		case 'add-tabs': {
			const tabs = [...panel.tabs];
			for (const tab of action.tabs) {
				if (!tabs.some((t) => getTabKey(t) === getTabKey(tab))) {
					tabs.push(createTab(tab, null, null));
				}
			}

			return update({...panel, tabs}, activeId);
		}

		case 'apply-rename': {
			if (!panel.pendingRenames.includes(action.rename)) return state;
			const {from, to} = action.rename;
			const rename = <T extends CanvasContent | ElementsContent>(tab: T) => {
				if (
					tab.type === 'elements' &&
					'targetCompositionId' in tab &&
					tab.targetCompositionId === from
				) {
					return {...tab, targetCompositionId: to};
				}

				return tab.type === 'composition' && tab.compositionId === from
					? {...tab, compositionId: to}
					: tab;
			};

			const oldKey = getTabKey({type: 'composition', compositionId: from});
			const newKey = getTabKey({type: 'composition', compositionId: to});
			const views = moveRecordKey(panel.views.current, oldKey, newKey);
			if (panel.views.current[oldKey]) {
				views[newKey] = {...views[newKey], videoId: to};
			}

			const tabs = panel.tabs.map(rename);
			return update(
				{
					...panel,
					tabs,
					selected:
						tabs.find((tab) => tab.tabId === panel.selected?.tabId) ?? null,
					recentlyClosed: panel.recentlyClosed.map(({tab, index}) => ({
						tab: rename(tab),
						index,
					})),
					pendingRenames: panel.pendingRenames.filter(
						(entry) => entry !== action.rename,
					),
					views: views === panel.views.current ? panel.views : {current: views},
				},
				activeId,
			);
		}

		case 'prune': {
			const exists = (tab: CanvasContent) =>
				tab.type !== 'composition' ||
				action.compositionIds.has(tab.compositionId);
			const tabs = panel.tabs.filter(exists);
			if (tabs.length === panel.tabs.length) {
				return state;
			}

			if (other && !tabs.length) {
				return {panels: [other], activeId: other.id};
			}

			return update(
				{
					...panel,
					tabs,
					selected:
						panel.selected && exists(panel.selected)
							? panel.selected
							: (tabs.at(-1) ?? null),
				},
				activeId,
			);
		}

		case 'activate':
			return update({...panel, selected: action.tab}, panel.id);
		case 'open': {
			if (
				action.index === null &&
				panel.selected?.type === 'new' &&
				(action.content.type === 'composition' ||
					action.content.type === 'asset' ||
					action.content.type === 'elements')
			) {
				const key = getTabKey(action.content);
				const existing = panel.tabs.find((tab) => getTabKey(tab) === key);
				const index = panel.tabs.indexOf(panel.selected);
				const next = removeTab(panel, panel.selected, true);
				return update(
					insertTab(next, action.content, existing ? null : index, null),
					panel.id,
				);
			}

			return update(
				insertTab(panel, action.content, action.index, null),
				panel.id,
			);
		}

		case 'reorder':
			return update(
				{
					...insertTab(panel, action.content, action.index, null),
					selected: panel.selected,
				},
				activeId,
			);
		case 'close-others': {
			const selected = panel.tabs.find(
				(item) => getTabKey(item) === getTabKey(action.content),
			);
			if (!selected) {
				return state;
			}

			return update(
				{
					...panel,
					selected,
					tabs: [selected],
					recentlyClosed: [
						...panel.tabs.flatMap((tab, index) =>
							getTabKey(tab) === getTabKey(action.content)
								? []
								: [{tab, index}],
						),
						...panel.recentlyClosed,
					].slice(0, 20),
				},
				panel.id,
			);
		}

		case 'close': {
			const next = removeTab(panel, action.content, false);
			if (other && next.tabs.length === 0) {
				return {panels: [other], activeId: other.id};
			}

			return update(next, activeId);
		}

		case 'close-panel':
			return other ? {panels: [other], activeId: other.id} : state;

		case 'beside': {
			let newId = 0;
			while (panels.some((p) => p.id === newId)) {
				newId++;
			}

			const sourceViews = getTabViews(panel, [action.content]);
			const destinationViews = other ? getTabViews(other, other.tabs) : {};
			const destination = insertTab(
				{
					...(other ?? {
						instanceId: createInstanceId(),
						container: createRef<HTMLDivElement>(),
						id: newId,
						inspector: 'responsive',
						pendingRenames: panel.pendingRenames,
						tabs: [],
						selected: null,
						recentlyClosed: [],
					}),
					views: {
						current: action.move
							? {...destinationViews, ...sourceViews}
							: {...sourceViews, ...destinationViews},
					},
				},
				action.content,
				action.index,
				action.move
					? (panel.tabs.find(
							(tab) => getTabKey(tab) === getTabKey(action.content),
						)?.tabId ?? null)
					: null,
			);
			const source = action.move
				? removeTab(panel, action.content, true)
				: panel;
			if (action.move && source.tabs.length === 0) {
				return other
					? {panels: [destination], activeId: destination.id}
					: state;
			}

			return {
				panels: other
					? panels.map((p) => (p.id === source.id ? source : destination))
					: [source, destination],
				activeId: destination.id,
			};
		}

		default:
			throw new Error('Unknown panel action');
	}
};

type PanelWorkspace = Workspace & {
	scroller: React.RefObject<HTMLDivElement | null>;
	dispatch: (action: Action) => void;
	draggedTab: React.RefObject<{panelId: number; content: CanvasContent} | null>;
};

export const EditorPanelsContext = createContext<PanelWorkspace>({
	scroller: {current: null},
	panels: [],
	activeId: 0,
	dispatch: () => undefined,
	draggedTab: {current: null},
});

export const EditorPanelContext = createContext<EditorPanel | null>(null);
export const ActivePanelContext = createContext(true);

export const useSelectTab = () => {
	const {activeId, dispatch} = useContext(EditorPanelsContext);
	const panelId = useContext(EditorPanelContext)?.id ?? activeId;
	const {setCanvasContent} = useContext(Internals.CompositionSetters);
	return useCallback(
		(content: CanvasContent, push: boolean) => {
			if (push) {
				dispatch({type: 'open', panelId, content, index: null});
			} else {
				setCanvasContent(content);
			}
		},
		[dispatch, panelId, setCanvasContent],
	);
};

export const EditorPanelsProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [workspace, setWorkspace] = useState(initialWorkspace);
	const current = useRef(workspace);
	const scroller = useRef<HTMLDivElement>(null);
	const draggedTab = useRef<{panelId: number; content: CanvasContent} | null>(
		null,
	);
	const dispatch = useCallback((action: Action) => {
		const prev = current.current;
		const next = updateWorkspace(prev, action);
		if (next === prev) {
			return;
		}

		const {selected} = next.panels.find((panel) => panel.id === next.activeId)!;
		const previous = prev.panels.find(
			(panel) => panel.id === prev.activeId,
		)!.selected;
		if (
			action.type !== 'select' &&
			(next.activeId !== prev.activeId || selected !== previous)
		) {
			const route = getTabRoute(selected);
			if (route !== getRoute()) {
				if (
					action.type === 'beside' ||
					action.type === 'activate' ||
					action.type === 'open' ||
					action.type === 'focus'
				) {
					pushUrl(route);
				} else {
					replaceUrl(route);
				}
			}
		}

		current.current = next;
		setWorkspace(next);
	}, []);

	const active = workspace.panels.find(
		(panel) => panel.id === workspace.activeId,
	)!;

	// A route may be open in both panels. Keep the owning panel in the history
	// entry so Back and Forward can distinguish them without changing the URL.
	useLayoutEffect(() => {
		if (workspace.panels.length < 2 || !active.selected) {
			return;
		}

		const {history} = getNavigationWindow();
		if (history.state?.remotionPanelId !== active.id) {
			history.replaceState(
				{...history.state, remotionPanelId: active.id},
				'Studio',
			);
		}
	}, [active.id, active.selected, workspace.panels.length]);

	useEffect(() => {
		const save = () => {
			try {
				if (active.selected) {
					sessionStorage.removeItem(closedAllCanvasTabsStorageKey);
				} else if (
					active.tabs.length === 0 &&
					active.recentlyClosed.length > 0 &&
					getRoute() === '/'
				) {
					sessionStorage.setItem(closedAllCanvasTabsStorageKey, '1');
				}

				sessionStorage.setItem(
					tabsKey,
					JSON.stringify(serializeTabs(active.tabs)),
				);
				if (workspace.panels.length === 1 && !active.pendingRenames.length) {
					sessionStorage.removeItem(workspaceKey);
				} else {
					sessionStorage.setItem(
						workspaceKey,
						JSON.stringify({
							active: workspace.panels.indexOf(active),
							panels: workspace.panels.map((panel) => {
								const tabs = serializeTabs(panel.tabs);
								return {
									id: panel.id,
									tabs,
									inspector: panel.inspector,
									pendingRenames: panel.pendingRenames,
									views: getTabViews(panel, tabs),
									selected:
										panel.selected && panel.selected.type !== 'output-blob'
											? getTabKey(panel.selected)
											: null,
								};
							}),
						}),
					);
				}
			} catch {
				// Session storage may be unavailable in an embedded Studio.
			}
		};

		save();
		window.addEventListener('pagehide', save);
		return () => window.removeEventListener('pagehide', save);
	}, [active, workspace]);

	const value = useMemo(
		() => ({...workspace, dispatch, draggedTab, scroller}),
		[workspace, dispatch],
	);
	return (
		<EditorPanelsContext.Provider value={value}>
			{children}
		</EditorPanelsContext.Provider>
	);
};
