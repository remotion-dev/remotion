import {StudioProtocolInternals} from '@remotion/studio-protocol';
import type {StudioElementLibrary} from '@remotion/studio-shared';
import React, {
	useCallback,
	useContext,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import type {CanvasContent} from 'remotion';
import {Internals} from 'remotion';
import {
	BLUE,
	LIGHT_TEXT,
	SELECTED_BACKGROUND,
	TRANSPARENT,
	WHITE,
} from '../helpers/colors';
import {getElementLibrary} from '../helpers/element-libraries';
import {formatMediaDuration} from '../helpers/format-media-duration';
import {
	getAssetMetadata,
	type AssetMetadata,
} from '../helpers/get-asset-metadata';
import {getElementLibraryLabel} from '../helpers/get-element-library-label';
import {getPreviewFileType} from '../helpers/get-preview-file-type';
import {getTabKey} from '../helpers/get-tab-key';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {noop} from '../helpers/noop';
import {observeDragCleanup} from '../helpers/observe-drag-cleanup';
import {useCompositionsWithoutPendingDeletions} from '../helpers/optimistic-composition-operations';
import {getRoute, getTabRoute, pushUrl, replaceUrl} from '../helpers/url-state';
import {useApplyCompositionRename} from '../helpers/use-rename-composition';
import {watchRenderOutput} from '../helpers/watch-render-output';
import {BrowseElementsIcon} from '../icons/browse-elements';
import {GearIcon} from '../icons/gear';
import {Plus} from '../icons/plus';
import {ThinRenderIcon} from '../icons/render';
import {CompositionListContext} from '../state/composition-list';
import {
	ActivePanelContext,
	canvasTabDragMimeType,
	EditorPanelContext,
	EditorPanelsContext,
} from '../state/editor-panels';
import {SetSelectedModalContext} from '../state/modals';
import {useZIndex} from '../state/z-index';
import {ActionTooltip} from './ActionTooltip';
import {useAssetContextMenuItems} from './asset-context-menu';
import {AssetFileIcon} from './AssetFileIcon';
import {canvasTabsRef} from './CanvasTabsRef';
import {getCompositionContextMenuItems} from './composition-menu-items';
import {CompositionOrStillIcon} from './CompositionOrStillIcon';
import {ContextMenu} from './ContextMenu';
import {
	getCompositionDragData,
	isCompositionDragEvent,
	isSupportedDropEvent,
} from './drop-handler-data';
import {ElementLibraryIcon} from './ElementLibraryIcon';
import {useSelectComposition} from './InitialCompositionLoader';
import {InlineAction} from './InlineAction';
import {fadingLabelStyle, WORKSPACE_CORNER_RADIUS} from './layout';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import {HORIZONTAL_SCROLLBAR_CLASSNAME} from './Menu/is-menu-item';
import {CancelIcon} from './NewComposition/CancelButton';
import type {ComboboxValue} from './NewComposition/ComboBox';
import {usePanelActions} from './panel-menu-items';
import {
	getDraggedRenderOutputCanvasContent,
	RENDER_OUTPUT_TAB_DRAG_MIME_TYPE,
} from './RenderQueue/use-render-output-file-drag';
import {useSettings} from './SettingsContext';
import {useResolvedStack} from './Timeline/use-resolved-stack';
import {useOpenInMenuApps} from './use-open-in-menu-apps';
import {useSelectAsset} from './use-select-asset';

const getTabLabel = (
	content: CanvasContent,
	library: StudioElementLibrary | null,
): string => {
	switch (content.type) {
		case 'new':
			return 'New tab';
		case 'elements':
			return 'Elements';
		case 'element-library':
			return library ? getElementLibraryLabel(library) : 'Element Library';
		case 'settings':
			return 'Settings';
		case 'composition':
			return content.compositionId;
		case 'asset':
			return content.asset.split('/').at(-1) ?? content.asset;
		case 'output':
			return content.path.split(/[/\\]/).at(-1) ?? content.path;
		case 'output-blob':
			return content.displayName;
		default:
			throw new Error('Unknown canvas content type');
	}
};

const tabFadeWidth = 20;
const tabCloseSize = 20;
const tabCloseInset = 3;

const titleBarContainer: React.CSSProperties = {
	height: MENU_TOOLBAR_HEIGHT,
	overflowX: 'auto',
	overflowY: 'hidden',
	overscrollBehaviorX: 'none',
	position: 'relative',
};

const tabsStyle: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	justifyContent: 'flex-start',
	alignItems: 'center',
	gap: 1,
	height: '100%',
};

const tabWrapperStyle: React.CSSProperties = {
	minWidth: 0,
	position: 'relative',
	flex: '0 0 max-content',
	maxWidth: 'min(156px, 100%)',
};

const dropIndicatorStyle: React.CSSProperties = {
	backgroundColor: BLUE,
	bottom: 0,
	pointerEvents: 'none',
	position: 'absolute',
	top: 0,
	width: 2,
	zIndex: 1,
};

const tabStyle: React.CSSProperties = {
	minWidth: 0,
	position: 'relative',
	width: '100%',
	boxSizing: 'border-box',
	border: 'none',
	display: 'flex',
	alignItems: 'center',
	padding: `0 ${tabCloseSize + tabCloseInset}px 0 8px`,
	textAlign: 'left',
	cursor: 'default',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	height: MENU_TOOLBAR_HEIGHT - 6,
};

const tabIconContainer: React.CSSProperties = {
	alignSelf: 'center',
	display: 'flex',
	flexShrink: 0,
	marginRight: 5,
};

const tabIconStyle: React.CSSProperties = {
	height: 14,
	width: 14,
};

const labelStyle: React.CSSProperties = {
	...fadingLabelStyle,
	display: 'flex',
	paddingRight: 10,
	flex: 1,
	fontSize: 13,
};

const tooltipTriggerStyle: React.CSSProperties = {
	flex: 1,
	minWidth: 0,
};

const tooltipContentStyle: React.CSSProperties = {
	display: 'inline-block',
	font: 'inherit',
	padding: 2,
};

const tooltipTitleStyle: React.CSSProperties = {
	fontSize: 'inherit',
};

const closeStyle: React.CSSProperties = {
	height: tabCloseSize,
	position: 'absolute',
	right: tabCloseInset,
	top: '50%',
	transform: 'translateY(-50%)',
	width: tabCloseSize,
	// Let the tab's CSS control visibility instead of InlineAction's defaults.
	opacity: undefined,
	pointerEvents: undefined,
};

const CanvasTab: React.FC<{
	readonly tab: CanvasContent;
	readonly library: StudioElementLibrary | null;
	readonly selected: boolean;
	readonly onSelect: (content: CanvasContent) => void;
	readonly onDragFocus: (content: CanvasContent) => void;
	readonly onClose: (content: CanvasContent) => void;
	readonly onCloseOthers: (content: CanvasContent) => void;
	readonly canCloseOthers: boolean;
	readonly dropIndicator: 'before' | 'after' | null;
	readonly onDragStart: (
		content: CanvasContent,
		event: React.DragEvent<HTMLDivElement>,
	) => void;
	readonly onDragEnd: React.DragEventHandler<HTMLDivElement>;
}> = ({
	tab,
	library,
	selected,
	onSelect,
	onDragFocus,
	onClose,
	onCloseOthers,
	canCloseOthers,
	dropIndicator,
	onDragStart,
	onDragEnd,
}) => {
	const {tabIndex} = useZIndex();
	const active = useContext(ActivePanelContext);
	const {openBeside, splitRightItem, moveItem, closePanelItem, split} =
		usePanelActions();
	const {canvasContent, compositions, currentCompositionMetadata} = useContext(
		Internals.CompositionManager,
	);
	const resolvedConfigs = useContext(Internals.ResolveCompositionContext);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {connectionStatus, openInApps} = useOpenInMenuApps();
	const [tooltipHovered, setTooltipHovered] = useState(false);
	const [metadataVersion, setMetadataVersion] = useState(0);
	const [loadedMetadata, setLoadedMetadata] = useState<{
		version: number;
		value: AssetMetadata;
	} | null>(null);
	const assetMetadata =
		loadedMetadata?.version === metadataVersion ? loadedMetadata.value : null;
	const [metadataTab, setMetadataTab] = useState<Extract<
		CanvasContent,
		{type: 'asset' | 'output'}
	> | null>(null);
	useEffect(() => {
		if (metadataTab?.type !== 'output') {
			return;
		}

		return watchRenderOutput(metadataTab.path, () =>
			setMetadataVersion((version) => version + 1),
		);
	}, [metadataTab]);

	useEffect(() => {
		if (!tooltipHovered || !metadataTab || assetMetadata) {
			return;
		}

		const controller = new AbortController();
		getAssetMetadata({
			canvasContent: metadataTab,
			addTime: metadataTab.type === 'output',
			signal: controller.signal,
		}).then((value) => {
			if (!controller.signal.aborted) {
				setLoadedMetadata({version: metadataVersion, value});
			}
		});
		return () => controller.abort();
	}, [assetMetadata, metadataTab, metadataVersion, tooltipHovered]);
	const compositionMetadataRequested = useRef(false);
	const dragFocusCleanup = useRef<(() => void) | null>(null);
	const onCloseTab = useCallback(() => onClose(tab), [onClose, tab]);
	const onCloseOtherTabs = useCallback(
		() => onCloseOthers(tab),
		[onCloseOthers, tab],
	);
	const cancelDragFocus = useCallback(() => {
		dragFocusCleanup.current?.();
		dragFocusCleanup.current = null;
	}, []);
	useEffect(() => cancelDragFocus, [cancelDragFocus]);
	useEffect(() => {
		if (selected) {
			cancelDragFocus();
		}
	}, [cancelDragFocus, selected]);
	const onDragEnter = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			if (
				selected ||
				tab.type !== 'composition' ||
				window.remotion_isReadOnlyStudio ||
				Array.from(event.dataTransfer.types).includes(canvasTabDragMimeType) ||
				isCompositionDragEvent(event.nativeEvent) ||
				!isSupportedDropEvent(event.nativeEvent) ||
				dragFocusCleanup.current !== null
			) {
				return;
			}

			const timer = window.setTimeout(() => {
				cancelDragFocus();
				onDragFocus(tab);
			}, 500);
			const stopObserving = observeDragCleanup(cancelDragFocus);
			dragFocusCleanup.current = () => {
				window.clearTimeout(timer);
				stopObserving();
			};
		},
		[cancelDragFocus, onDragFocus, selected, tab],
	);
	const onDragLeave = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			if (
				!(event.relatedTarget instanceof Node) ||
				!event.currentTarget.contains(event.relatedTarget)
			) {
				cancelDragFocus();
			}
		},
		[cancelDragFocus],
	);
	const composition =
		tab.type === 'composition'
			? (compositions.find((item) => item.id === tab.compositionId) ?? null)
			: null;
	const resolvedLocation = useResolvedStack(composition?.stack ?? null);
	const {getContextMenuItems: getAssetContextMenuItems} =
		useAssetContextMenuItems({
			relativePath: tab.type === 'asset' ? tab.asset : null,
			readOnlyStudio: window.remotion_isReadOnlyStudio,
			openItem: null,
		});
	const getContextMenuItems = useCallback(async (): Promise<
		ComboboxValue[]
	> => {
		let items: ComboboxValue[] = [];
		if (tab.type === 'asset') {
			items = await getAssetContextMenuItems();
			if (items.length === 0) {
				return [];
			}
		} else if (composition !== null) {
			items = getCompositionContextMenuItems({
				closeMenu: noop,
				composition,
				connectionStatus,
				includeCompositionManagementItems: true,
				openInApps,
				resolvedLocation,
				setSelectedModal,
				readOnlyStudio: window.remotion_isReadOnlyStudio,
			});
		}

		return [
			{
				type: 'item',
				id: 'close-canvas-tab',
				value: 'close-canvas-tab',
				label: 'Close',
				keyHint: null,
				leftItem: null,
				onClick: onCloseTab,
				quickSwitcherLabel: null,
				subMenu: null,
			},
			{
				type: 'item',
				id: 'close-other-canvas-tabs',
				value: 'close-other-canvas-tabs',
				label: 'Close Others',
				keyHint: null,
				leftItem: null,
				onClick: onCloseOtherTabs,
				quickSwitcherLabel: null,
				subMenu: null,
				disabled: !canCloseOthers,
			},
			{type: 'divider', id: 'canvas-tab-actions-divider'},
			canCloseOthers || split ? moveItem(tab) : splitRightItem(tab),
			...(split ? [closePanelItem()] : []),
			...(items.length > 0
				? [
						{type: 'divider' as const, id: 'canvas-tab-content-divider'},
						...items,
					]
				: []),
		];
	}, [
		canCloseOthers,
		composition,
		connectionStatus,
		getAssetContextMenuItems,
		onCloseTab,
		onCloseOtherTabs,
		openInApps,
		resolvedLocation,
		setSelectedModal,
		tab,
		splitRightItem,
		moveItem,
		split,
		closePanelItem,
	]);
	const label = getTabLabel(tab, library);
	let dimensions: string | null = null;
	let duration: string | null = null;
	if (tooltipHovered) {
		if (tab.type === 'composition') {
			const resolved = resolvedConfigs?.[tab.compositionId];
			const metadata =
				canvasContent?.type === 'composition' &&
				canvasContent.compositionId === tab.compositionId &&
				currentCompositionMetadata !== null
					? currentCompositionMetadata
					: resolved?.type === 'success' ||
						  resolved?.type === 'success-and-refreshing'
						? resolved.result
						: composition;
			if (metadata?.width && metadata.height) {
				dimensions = `${metadata.width}x${metadata.height}`;
			}

			if (metadata?.durationInFrames && metadata.fps) {
				duration = formatMediaDuration(
					metadata.durationInFrames / metadata.fps,
				);
			}
		} else if (tab.type === 'output-blob') {
			dimensions = `${tab.width}x${tab.height}`;
		} else if (
			(tab.type === 'asset' || tab.type === 'output') &&
			assetMetadata?.type === 'found'
		) {
			const {fileType} = assetMetadata;
			if (
				fileType !== 'audio' &&
				assetMetadata.dimensions &&
				assetMetadata.dimensions !== 'none'
			) {
				dimensions = `${assetMetadata.dimensions.width}x${assetMetadata.dimensions.height}`;
			}

			if (
				assetMetadata.mediaMetadata &&
				Number.isFinite(assetMetadata.mediaMetadata.duration)
			) {
				duration = formatMediaDuration(assetMetadata.mediaMetadata.duration);
			}
		}
	}

	const color = selected ? WHITE : LIGHT_TEXT;
	const tabLabel = (
		<ActionTooltip
			label={
				<span style={tooltipContentStyle}>
					<strong style={tooltipTitleStyle}>{label}</strong>
					{dimensions === null ? null : `\n${dimensions}`}
					{duration === null ? null : `\n${duration}`}
				</span>
			}
			shortcut={null}
			delay={800}
			dismissOnClick
			triggerStyle={tooltipTriggerStyle}
		>
			<span
				className="__remotion-canvas-tab-label"
				data-annotation-composition-id={
					tab.type === 'composition' ? tab.compositionId : undefined
				}
				style={{...labelStyle, color}}
				onPointerEnter={() => {
					setTooltipHovered(true);
					if (tab.type === 'asset' || tab.type === 'output') {
						if (!metadataTab) {
							setMetadataTab(tab);
						}
					} else if (
						tab.type === 'composition' &&
						composition?.calculateMetadata &&
						!selected &&
						resolvedConfigs?.[tab.compositionId]?.type !== 'success' &&
						resolvedConfigs?.[tab.compositionId]?.type !==
							'success-and-refreshing' &&
						!compositionMetadataRequested.current
					) {
						compositionMetadataRequested.current = true;
						Internals.resolveCompositionsRef.current
							?.resolveComposition(tab.compositionId)
							.catch(() => undefined);
					}
				}}
				onPointerLeave={() => setTooltipHovered(false)}
			>
				<span aria-hidden style={tabIconContainer}>
					{tab.type === 'composition' ? (
						<CompositionOrStillIcon
							composition={composition}
							color={color}
							style={tabIconStyle}
						/>
					) : null}
					{tab.type === 'asset' ? (
						<AssetFileIcon
							fileType={getPreviewFileType(tab.asset)}
							color={color}
							style={tabIconStyle}
						/>
					) : null}
					{tab.type === 'output' || tab.type === 'output-blob' ? (
						<ThinRenderIcon fill={color} svgProps={{style: tabIconStyle}} />
					) : null}
					{library ? (
						<ElementLibraryIcon url={library.url} color={color} size={14} />
					) : tab.type === 'elements' || tab.type === 'element-library' ? (
						<BrowseElementsIcon color={color} style={tabIconStyle} />
					) : null}
					{tab.type === 'settings' ? (
						<GearIcon color={color} style={tabIconStyle} />
					) : null}
					{tab.type === 'new' ? (
						<Plus color={color} style={tabIconStyle} />
					) : null}
				</span>
				{label}
			</span>
		</ActionTooltip>
	);

	const showActivePanelIndicator = split && active && selected;
	const tabElement = (
		<>
			<button
				type="button"
				aria-pressed={selected}
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				tabIndex={tabIndex}
				onClick={(e) => {
					if (e.altKey) {
						openBeside(tab);
					} else if (!selected) {
						onSelect(tab);
					}
				}}
				style={{
					...tabStyle,
					backgroundColor: selected ? SELECTED_BACKGROUND : TRANSPARENT,
					borderRadius: showActivePanelIndicator
						? `0 0 ${WORKSPACE_CORNER_RADIUS}px ${WORKSPACE_CORNER_RADIUS}px`
						: WORKSPACE_CORNER_RADIUS,
					boxShadow: showActivePanelIndicator
						? `inset 0 2px ${BLUE}`
						: undefined,
				}}
			>
				{tabLabel}
			</button>
			<InlineAction
				aria-label={
					tab.type === 'new' ? `Close ${label}` : `Close ${label} tab`
				}
				className={`__remotion-canvas-tab-close ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
				onClick={(event) => {
					event.stopPropagation();
					onCloseTab();
				}}
				renderAction={() => <CancelIcon height={16} width={16} />}
				style={closeStyle}
				variant={null}
			/>
		</>
	);

	return (
		<div
			className="__remotion-canvas-tab"
			data-selected={selected}
			style={tabWrapperStyle}
			draggable
			onDragEnter={onDragEnter}
			onDragLeave={onDragLeave}
			onDragStart={(event) => onDragStart(tab, event)}
			onDragEnd={onDragEnd}
			onDrop={cancelDragFocus}
			onAuxClick={(event) => {
				if (event.button === 1) {
					event.preventDefault();
					onCloseTab();
				}
			}}
		>
			<ContextMenu getItems={getContextMenuItems}>{tabElement}</ContextMenu>
			{dropIndicator === null ? null : (
				<div
					style={{
						...dropIndicatorStyle,
						[dropIndicator === 'before' ? 'left' : 'right']: -1,
					}}
				/>
			)}
		</div>
	);
};

const MemoizedCanvasTab = React.memo(CanvasTab);

export const CanvasTabs: React.FC = React.memo(() => {
	const {
		canvasContent,
		compositions: registeredCompositions,
		folders,
	} = useContext(Internals.CompositionManager);
	// Tabs of compositions that are being deleted close, and cannot be selected.
	const compositions = useCompositionsWithoutPendingDeletions({
		compositions: registeredCompositions,
		folders,
	});
	const {setCanvasContent} = useContext(Internals.CompositionSetters);
	const {compositionListState} = useContext(CompositionListContext);
	const {studioRuntimeConfig} = useSettings();
	const selectComposition = useSelectComposition();
	const selectAsset = useSelectAsset();
	const {
		tabs,
		id: panelId,
		recentlyClosed,
		pendingRenames,
	} = useContext(EditorPanelContext)!;
	const applyRename = useApplyCompositionRename();
	const {dispatch, draggedTab} = useContext(EditorPanelsContext);
	const active = useContext(ActivePanelContext);
	const {getPanelItems, openNewTab, newTabItem} = usePanelActions();
	const [dropIndex, setDropIndex] = useState<number | null>(null);
	const scrollableRef = useRef<HTMLDivElement>(null);
	const firstClickOnEmptySpace = useRef(false);
	const previousTabKeys = useRef(tabs.map(getTabKey));
	const activeTabKey = canvasContent === null ? null : getTabKey(canvasContent);
	const previousActiveTabKey = useRef<string | null>(null);

	useLayoutEffect(() => {
		const scrollable = scrollableRef.current;
		if (!scrollable) {
			previousActiveTabKey.current = null;
			return;
		}

		const keys = tabs.map(getTabKey);
		const addedIndex = keys.findLastIndex(
			(key) => !previousTabKeys.current.includes(key),
		);
		const selectedIndex =
			activeTabKey === null ? -1 : keys.indexOf(activeTabKey);
		const selectionChanged = activeTabKey !== previousActiveTabKey.current;
		previousTabKeys.current = keys;
		previousActiveTabKey.current = activeTabKey;

		const revealTab = (index: number) => {
			const tab = scrollable.firstElementChild?.children.item(index);
			if (!tab) {
				return;
			}

			const viewport = scrollable.getBoundingClientRect();
			const bounds = tab.getBoundingClientRect();
			const inset = Math.min(
				tabFadeWidth,
				Math.max(0, (viewport.width - bounds.width) / 2),
			);
			if (bounds.left < viewport.left + inset) {
				scrollable.scrollLeft += bounds.left - viewport.left - inset;
			} else if (bounds.right > viewport.right - inset) {
				scrollable.scrollLeft += bounds.right - viewport.right + inset;
			}
		};

		if (addedIndex !== -1 || selectionChanged) {
			revealTab(addedIndex === -1 ? selectedIndex : addedIndex);
		}

		const updateMask = () => {
			const {clientWidth, scrollLeft, scrollWidth} = scrollable;
			const fadeWidth = (overflow: number) =>
				Math.min(
					tabFadeWidth,
					clientWidth / 2,
					Math.max(0, Math.floor(overflow)),
				);
			const left = fadeWidth(scrollLeft);
			const right = fadeWidth(scrollWidth - clientWidth - scrollLeft);
			const mask =
				left === 0 && right === 0
					? 'none'
					: `linear-gradient(to right, transparent, black ${left}px, black calc(100% - ${right}px), transparent)`;
			scrollable.style.maskImage = mask;
			scrollable.style.webkitMaskImage = mask;
		};

		updateMask();
		scrollable.addEventListener('scroll', updateMask, {passive: true});
		let width = scrollable.clientWidth;
		const observer = new ResizeObserver(() => {
			if (width !== scrollable.clientWidth) {
				width = scrollable.clientWidth;
				revealTab(selectedIndex);
				updateMask();
			}
		});
		observer.observe(scrollable);
		return () => {
			scrollable.removeEventListener('scroll', updateMask);
			observer.disconnect();
		};
	}, [activeTabKey, tabs]);

	useLayoutEffect(() => {
		if (compositionListState !== 'ready' || pendingRenames.length === 0) return;
		const compositionIds = new Set(compositions.map(({id}) => id));
		const waiting = new Set<string>();
		for (const rename of pendingRenames) {
			if (
				waiting.has(rename.from) ||
				compositionIds.has(rename.from) ||
				!compositionIds.has(rename.to)
			) {
				waiting.add(rename.to);
				continue;
			}

			applyRename(rename);
			dispatch({type: 'apply-rename', panelId, rename});
		}
	}, [
		applyRename,
		compositionListState,
		compositions,
		dispatch,
		panelId,
		pendingRenames,
	]);

	useEffect(() => {
		if (compositionListState === 'ready') {
			dispatch({
				type: 'prune',
				panelId,
				compositionIds: new Set(compositions.map(({id}) => id)),
			});
		}
	}, [compositionListState, compositions, dispatch, panelId]);

	const selectTab = useCallback(
		(content: CanvasContent) => {
			const composition =
				content.type === 'composition'
					? compositions.find((item) => item.id === content.compositionId)
					: null;
			if (content.type === 'composition' && !composition) {
				return;
			}

			const route = getTabRoute(content);
			if (route !== getRoute()) {
				pushUrl(route);
			}

			if (composition) {
				selectComposition(composition, false);
			} else if (content.type === 'asset') {
				selectAsset(content.asset);
			} else {
				setCanvasContent(content);
			}
		},
		[compositions, selectAsset, selectComposition, setCanvasContent],
	);

	const closeTab = useCallback(
		(content: CanvasContent) => {
			dispatch({type: 'close', panelId, content});
		},
		[dispatch, panelId],
	);

	useImperativeHandle(active ? canvasTabsRef : null, () => ({closeTab}), [
		closeTab,
	]);

	const closeOtherTabs = useCallback(
		(content: CanvasContent) => {
			dispatch({type: 'close-others', panelId, content});
		},
		[dispatch, panelId],
	);

	const getTabBarMenuItems = useCallback((): ComboboxValue[] => {
		const lastClosed = recentlyClosed.find(
			({tab}) =>
				tab.type !== 'composition' ||
				compositions.some(
					(composition) => composition.id === tab.compositionId,
				),
		);

		const panelItems = getPanelItems('tab-bar');
		return [
			newTabItem(),
			{
				type: 'item',
				id: 'reopen-closed-canvas-tab',
				value: 'reopen-closed-canvas-tab',
				label: 'Reopen Closed Tab',
				keyHint: null,
				leftItem: null,
				quickSwitcherLabel: null,
				subMenu: null,
				disabled: !lastClosed,
				onClick: () => {
					if (!lastClosed) {
						return;
					}

					dispatch({
						type: 'open',
						panelId,
						content: lastClosed.tab,
						index: lastClosed.index,
					});
				},
			},
			...(panelItems.length > 0
				? [
						{type: 'divider' as const, id: 'panel-actions-divider'},
						...panelItems,
					]
				: []),
		];
	}, [
		compositions,
		dispatch,
		panelId,
		recentlyClosed,
		getPanelItems,
		newTabItem,
	]);

	const getDropIndex = useCallback((clientX: number) => {
		const children = scrollableRef.current?.firstElementChild?.children;
		if (!children) {
			return 0;
		}

		for (let index = 0; index < children.length; index++) {
			const bounds = children.item(index)?.getBoundingClientRect();
			if (bounds && clientX < bounds.left + bounds.width / 2) {
				return index;
			}
		}

		return children.length;
	}, []);

	const onTabDragStart = useCallback(
		(content: CanvasContent, event: React.DragEvent<HTMLDivElement>) => {
			const key = getTabKey(content);
			draggedTab.current = {panelId, content};
			event.dataTransfer.setData(canvasTabDragMimeType, key);
			event.dataTransfer.effectAllowed = 'copyMove';
		},
		[draggedTab, panelId],
	);

	const onTabDragFocus = useCallback(
		(content: CanvasContent) => {
			const route = getTabRoute(content);
			if (route !== getRoute()) {
				replaceUrl(route);
			}

			setCanvasContent(content);
		},
		[setCanvasContent],
	);

	const onTabDragEnd = useCallback(() => {
		draggedTab.current = null;
		setDropIndex(null);
	}, [draggedTab]);

	const showDropIndicator = dropIndex !== null;
	useEffect(() => {
		if (!showDropIndicator) {
			return;
		}

		return observeDragCleanup((event) => {
			if (
				event.type === 'drop' &&
				event.target instanceof Node &&
				scrollableRef.current?.contains(event.target)
			) {
				return;
			}

			setDropIndex(null);
		});
	}, [showDropIndicator]);

	const onDragOver = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			const source = draggedTab.current;
			if (
				source !== null &&
				Array.from(event.dataTransfer.types).includes(canvasTabDragMimeType)
			) {
				event.preventDefault();
				event.dataTransfer.dropEffect =
					event.altKey && source.panelId !== panelId ? 'copy' : 'move';
				const sourceIndex =
					source.panelId === panelId
						? tabs.findIndex(
								(tab) => getTabKey(tab) === getTabKey(source.content),
							)
						: -2;
				const targetIndex = getDropIndex(event.clientX);
				setDropIndex(
					targetIndex === sourceIndex || targetIndex === sourceIndex + 1
						? null
						: targetIndex,
				);
			} else {
				const dragTypes = Array.from(event.dataTransfer.types);
				const isAsset =
					StudioProtocolInternals.getDragPreviewMetadata(dragTypes)?.type ===
					'asset';
				if (
					!isAsset &&
					!dragTypes.includes(RENDER_OUTPUT_TAB_DRAG_MIME_TYPE) &&
					!isCompositionDragEvent(event.nativeEvent)
				) {
					setDropIndex(null);
					return;
				}

				event.preventDefault();
				event.dataTransfer.dropEffect = 'copy';
				setDropIndex(getDropIndex(event.clientX));
			}

			const bounds = event.currentTarget.getBoundingClientRect();
			if (event.clientX < bounds.left + 24) {
				event.currentTarget.scrollLeft -= 16;
			} else if (event.clientX > bounds.right - 24) {
				event.currentTarget.scrollLeft += 16;
			}
		},
		[getDropIndex, tabs, draggedTab, panelId],
	);

	const onDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
		if (
			!(event.relatedTarget instanceof Node) ||
			!event.currentTarget.contains(event.relatedTarget)
		) {
			setDropIndex(null);
		}
	}, []);

	const onDrop = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			setDropIndex(null);
			const source = draggedTab.current;
			if (
				source !== null &&
				Array.from(event.dataTransfer.types).includes(canvasTabDragMimeType)
			) {
				event.preventDefault();
				event.stopPropagation();
				const targetIndex = getDropIndex(event.clientX);
				if (source.panelId === panelId) {
					dispatch({
						type: 'reorder',
						panelId,
						content: source.content,
						index: targetIndex,
					});
				} else {
					dispatch({
						type: 'beside',
						panelId: source.panelId,
						content: source.content,
						move: !event.altKey,
						index: targetIndex,
					});
				}

				onTabDragEnd();
				return;
			}

			const compositionDrag = getCompositionDragData(event.nativeEvent);
			let content: CanvasContent;
			if (
				Array.from(event.dataTransfer.types).includes(
					RENDER_OUTPUT_TAB_DRAG_MIME_TYPE,
				)
			) {
				const renderOutput = getDraggedRenderOutputCanvasContent(
					event.dataTransfer,
				);
				if (renderOutput === null) {
					return;
				}

				content = renderOutput;
			} else if (compositionDrag !== null) {
				const composition = compositions.find(
					(item) => item.id === compositionDrag.compositionId,
				);
				if (!composition) {
					return;
				}

				content = {
					type: 'composition',
					compositionId: composition.id,
				};
			} else {
				const assetDrag = StudioProtocolInternals.parseDragData(
					event.dataTransfer,
				);
				if (assetDrag?.type !== 'asset') {
					return;
				}

				content = {type: 'asset', asset: assetDrag.data.assetPath};
			}

			event.preventDefault();
			event.stopPropagation();
			const insertionIndex = getDropIndex(event.clientX);
			dispatch({type: 'open', panelId, content, index: insertionIndex});
		},
		[compositions, getDropIndex, onTabDragEnd, dispatch, draggedTab, panelId],
	);

	const onPointerDown = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			event.stopPropagation();
		},
		[],
	);

	return (
		<div
			ref={scrollableRef}
			className={`css-reset ${HORIZONTAL_SCROLLBAR_CLASSNAME} __remotion-canvas-tabs`}
			style={titleBarContainer}
			onDragEnter={onDragOver}
			onDragOver={onDragOver}
			onDragLeave={onDragLeave}
			onDrop={onDrop}
			onPointerDown={onPointerDown}
			onClickCapture={(event) => {
				if (event.detail === 1) {
					firstClickOnEmptySpace.current =
						event.target === event.currentTarget.firstElementChild;
				}
			}}
			onDoubleClick={(event) => {
				if (
					firstClickOnEmptySpace.current &&
					event.target === event.currentTarget.firstElementChild
				) {
					openNewTab();
				}
			}}
		>
			<ContextMenu style={tabsStyle} getItems={getTabBarMenuItems}>
				{tabs.map((tab, index) => {
					const key = getTabKey(tab);
					return (
						<MemoizedCanvasTab
							key={key}
							tab={tab}
							library={
								tab.type === 'element-library'
									? getElementLibrary(
											tab.libraryUrl,
											studioRuntimeConfig?.elementLibraries ?? [],
										)
									: null
							}
							selected={
								canvasContent !== null && getTabKey(canvasContent) === key
							}
							onSelect={selectTab}
							onDragFocus={onTabDragFocus}
							onClose={closeTab}
							onCloseOthers={closeOtherTabs}
							canCloseOthers={tabs.length > 1}
							dropIndicator={
								dropIndex === index
									? 'before'
									: dropIndex === tabs.length && index === tabs.length - 1
										? 'after'
										: null
							}
							onDragStart={onTabDragStart}
							onDragEnd={onTabDragEnd}
						/>
					);
				})}
			</ContextMenu>
			<style>{`
				@media (hover: hover) {
					.__remotion-canvas-tab[data-selected="false"]:not(:hover):not(:focus-within) {
						.__remotion-canvas-tab-label {
							min-width: calc(100% + ${tabCloseSize}px);
						}
						.__remotion-canvas-tab-close {
							opacity: 0;
							pointer-events: none;
						}
					}
				}
			`}</style>
		</div>
	);
});

CanvasTabs.displayName = 'CanvasTabs';
