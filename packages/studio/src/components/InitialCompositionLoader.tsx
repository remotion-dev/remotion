import type React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
} from 'react';
import type {_InternalTypes} from 'remotion';
import {Internals} from 'remotion';
import {
	getRuntimeErrors,
	dismissRuntimeErrors,
	subscribeToRuntimeErrors,
} from '../error-overlay/runtime-error-store';
import {getKeysToExpand} from '../helpers/create-folder-tree';
import {getNavigationWindow} from '../helpers/get-navigation-window';
import {getTabKey} from '../helpers/get-tab-key';
import {isSpecialTab} from '../helpers/is-special-tab';
import type {ExpandedFoldersState} from '../helpers/persist-open-folders';
import {persistExpandedFolders} from '../helpers/persist-open-folders';
import {
	closedAllCanvasTabsStorageKey,
	getRoute,
	pushUrl,
} from '../helpers/url-state';
import {useSyncExternalStore} from '../helpers/use-sync-external-store';
import {CompositionListContext} from '../state/composition-list';
import {
	ActivePanelContext,
	EditorPanelsContext,
	useSelectTab,
} from '../state/editor-panels';
import {FolderContext} from '../state/folders';
import {SidebarContext} from '../state/sidebar';
import {deriveCanvasContentFromUrl} from './load-canvas-content-from-url';
import {useSelectAsset} from './use-select-asset';
import {useStaticFiles} from './use-static-files';

const pendingCompositionSelectionEvent =
	'remotion-pending-composition-selection';

export const selectCompositionWhenReady = (id: string) => {
	pushUrl(`/${id}`);
	window.dispatchEvent(new Event(pendingCompositionSelectionEvent));
};

export const useSelectComposition = () => {
	const {selectedSidebarPanel, setSelectedSidebarPanel} =
		useContext(SidebarContext);
	const {setCompositionFoldersExpanded} = useContext(FolderContext);
	const selectTab = useSelectTab();
	// A supplied frame is explicit navigation (for example, opening a nested
	// composition at its sequence's frame). Plain selection does not seek.
	const seekFrame = Internals.Timeline.useTimelineSeekFrame();

	return useCallback(
		(
			c: Pick<
				_InternalTypes['AnyComposition'],
				'id' | 'folderName' | 'parentFolderName'
			>,
			push: boolean,
			frame: number | null = null,
		) => {
			if (selectedSidebarPanel === 'assets') {
				setSelectedSidebarPanel('compositions');
			}

			if (frame !== null) {
				seekFrame((current) => ({...current, [c.id]: frame}));
			}

			selectTab({type: 'composition', compositionId: c.id}, push);

			const {folderName, parentFolderName} = c;

			if (folderName !== null) {
				setCompositionFoldersExpanded((ex) => {
					const keysToExpand = getKeysToExpand(folderName, parentFolderName);
					const newState: ExpandedFoldersState = {
						...ex,
					};
					for (const key of keysToExpand) {
						newState[key] = true;
					}

					persistExpandedFolders('compositions', newState);

					return newState;
				});
			}
		},
		[
			selectTab,
			setCompositionFoldersExpanded,
			seekFrame,
			selectedSidebarPanel,
			setSelectedSidebarPanel,
		],
	);
};

export const InitialCompositionLoader: React.FC = () => {
	const {compositions, canvasContent} = useContext(
		Internals.CompositionManager,
	);
	const {setCanvasContent} = useContext(Internals.CompositionSetters);
	const active = useContext(ActivePanelContext);
	const {activeId, panels, dispatch} = useContext(EditorPanelsContext);
	const {setCompositionListState, compositionListRenderedRef} = useContext(
		CompositionListContext,
	);
	const selectComposition = useSelectComposition();
	const selectAsset = useSelectAsset();
	const staticFiles = useStaticFiles();
	const compositionId =
		canvasContent?.type === 'composition' ? canvasContent.compositionId : null;
	const errors = useSyncExternalStore(
		subscribeToRuntimeErrors,
		getRuntimeErrors,
		getRuntimeErrors,
	);
	const previousSelection = useRef({compositionId, errors});
	useLayoutEffect(() => {
		const last = previousSelection.current;
		previousSelection.current = {compositionId, errors};
		if (last.compositionId !== null && last.compositionId !== compositionId) {
			dismissRuntimeErrors(last.errors);
		}
	}, [compositionId, errors]);

	const hasShownCanvasContent = useRef(
		(() => {
			try {
				return (
					getRoute() === '/' &&
					sessionStorage.getItem(closedAllCanvasTabsStorageKey) === '1'
				);
			} catch {
				return false;
			}
		})(),
	);

	useEffect(() => {
		const canvasContentFromUrl = deriveCanvasContentFromUrl();
		const seenCompositionIds = window.remotion_seenCompositionIds ?? [];
		const compositionListIsReady =
			compositionListRenderedRef.current &&
			seenCompositionIds.every((id) =>
				compositions.some((composition) => composition.id === id),
			);

		if (!active) {
			if (compositionListIsReady) {
				setCompositionListState('ready');
			}

			return;
		}

		if (canvasContent) {
			hasShownCanvasContent.current = true;
			// If the URL points to a different composition than the one currently
			// displayed, switch to it. This handles the case where the URL is
			// updated externally (e.g. after duplicating a composition).
			if (
				canvasContentFromUrl &&
				canvasContentFromUrl.type === 'composition' &&
				(isSpecialTab(canvasContent) ||
					(canvasContent.type === 'composition' &&
						canvasContentFromUrl.compositionId !== canvasContent.compositionId))
			) {
				const exists = compositions.find(
					(c) => c.id === canvasContentFromUrl.compositionId,
				);
				if (exists) {
					selectComposition(exists, canvasContent.type === 'new');
				}
			}

			if (compositionListIsReady) {
				setCompositionListState('ready');
			}

			return;
		}

		if (canvasContentFromUrl && canvasContentFromUrl.type === 'composition') {
			if (!compositionListIsReady) {
				return;
			}

			const exists = compositions.find(
				(c) => c.id === canvasContentFromUrl.compositionId,
			);
			if (exists) {
				hasShownCanvasContent.current = true;
				selectComposition(exists, false);
				return;
			}

			setCompositionListState('ready');
			return;
		}

		if (canvasContentFromUrl && canvasContentFromUrl.type === 'asset') {
			hasShownCanvasContent.current = true;
			selectAsset(canvasContentFromUrl.asset);
			return;
		}

		if (canvasContentFromUrl) {
			hasShownCanvasContent.current = true;
			setCanvasContent(canvasContentFromUrl);
			return;
		}

		if (!compositionListIsReady) {
			return;
		}

		if (
			compositions.length > 0 &&
			!window.remotion_isReadOnlyStudio &&
			!hasShownCanvasContent.current
		) {
			hasShownCanvasContent.current = true;
			selectComposition(compositions[0], true);
		} else {
			setCompositionListState('ready');
		}
	}, [
		compositions,
		canvasContent,
		selectComposition,
		setCanvasContent,
		setCompositionListState,
		selectAsset,
		active,
		compositionListRenderedRef,
	]);

	useEffect(() => {
		if (!active) {
			return;
		}

		const onchange = (event: Event) => {
			const newCanvas = deriveCanvasContentFromUrl();
			if (newCanvas && event.type === 'popstate') {
				const key = getTabKey(newCanvas);
				const panelId = (event as PopStateEvent).state?.remotionPanelId;
				const matches = panels.filter((panel) =>
					panel.tabs.some((tab) => getTabKey(tab) === key),
				);
				const target =
					matches.find((panel) => panel.id === panelId) ??
					matches.find(
						(panel) => panel.selected && getTabKey(panel.selected) === key,
					) ??
					matches.find((panel) => panel.id === activeId) ??
					matches[0];
				if (target && target.id !== activeId) {
					dispatch({type: 'select', panelId: target.id, content: newCanvas});
					return;
				}
			}

			if (newCanvas && newCanvas.type === 'composition') {
				const exists = compositions.find(
					(c) => c.id === newCanvas.compositionId,
				);
				if (exists) {
					selectComposition(exists, false);
				}

				return;
			}

			if (newCanvas && newCanvas.type === 'asset') {
				const exists = staticFiles.find((file) => {
					return file.name === newCanvas.asset;
				});

				if (exists) {
					selectAsset(newCanvas.asset);
				}

				return;
			}

			setCanvasContent(newCanvas);
		};

		const navigationWindow = getNavigationWindow();
		navigationWindow.addEventListener('popstate', onchange);
		window.addEventListener(pendingCompositionSelectionEvent, onchange);

		return () => {
			navigationWindow.removeEventListener('popstate', onchange);
			window.removeEventListener(pendingCompositionSelectionEvent, onchange);
		};
	}, [
		activeId,
		panels,
		dispatch,
		active,
		compositions,
		selectAsset,
		selectComposition,
		setCanvasContent,
		staticFiles,
	]);

	return null;
};
