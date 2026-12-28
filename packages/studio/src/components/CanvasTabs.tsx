import {StudioProtocolInternals} from '@remotion/studio-protocol';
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
import {formatMediaDuration} from '../helpers/format-media-duration';
import {
	getAssetMetadata,
	type AssetMetadata,
} from '../helpers/get-asset-metadata';
import {getPreviewFileType} from '../helpers/get-preview-file-type';
import {getTabKey} from '../helpers/get-tab-key';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {noop} from '../helpers/noop';
import {useCompositionsWithoutPendingDeletions} from '../helpers/optimistic-composition-operations';
import {getOutputRoute} from '../helpers/output-path';
import {
	closedAllCanvasTabsStorageKey,
	getRoute,
	pushUrl,
	replaceUrl,
	settingsRoute,
} from '../helpers/url-state';
import {watchRenderOutput} from '../helpers/watch-render-output';
import {GearIcon} from '../icons/gear';
import {ThinRenderIcon} from '../icons/render';
import {CompositionListContext} from '../state/composition-list';
import {SetSelectedModalContext} from '../state/modals';
import {useZIndex} from '../state/z-index';
import {ActionTooltip} from './ActionTooltip';
import {useAssetContextMenuItems} from './asset-context-menu';
import {AssetFileIcon} from './AssetFileIcon';
import {canvasTabsRef} from './CanvasTabsRef';
import {
	getCompositionDragPreviewMetadata,
	parseCompositionDragData,
} from './composition-drag-data';
import {getCompositionContextMenuItems} from './composition-menu-items';
import {CompositionOrStillIcon} from './CompositionOrStillIcon';
import {ContextMenu} from './ContextMenu';
import {isSupportedDropEvent} from './drop-handler-data';
import {useSelectComposition} from './InitialCompositionLoader';
import {InlineAction} from './InlineAction';
import {fadingLabelStyle, WORKSPACE_CORNER_RADIUS} from './layout';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import {HORIZONTAL_SCROLLBAR_CLASSNAME} from './Menu/is-menu-item';
import {CancelIcon} from './NewComposition/CancelButton';
import type {ComboboxValue} from './NewComposition/ComboBox';
import {
	getDraggedRenderOutputCanvasContent,
	RENDER_OUTPUT_TAB_DRAG_MIME_TYPE,
} from './RenderQueue/use-render-output-file-drag';
import {useResolvedStack} from './Timeline/use-resolved-stack';
import {useOpenInMenuApps} from './use-open-in-menu-apps';
import {useSelectAsset} from './use-select-asset';

const storageKey = 'remotion.canvasTabs';
const canvasTabDragMimeType = 'application/vnd.remotion.canvas-tab';
const maxRecentlyClosedTabs = 20;

const getTabLabel = (content: CanvasContent): string => {
	switch (content.type) {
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

const getTabRoute = (content: CanvasContent): string | null => {
	switch (content.type) {
		case 'settings':
			return settingsRoute;
		case 'composition':
			return `/${content.compositionId}`;
		case 'asset':
			return `/assets/${content.asset}`;
		case 'output':
			return getOutputRoute(content.path);
		case 'output-blob':
			return getRoute() === settingsRoute ? '/' : null;
		default:
			throw new Error('Unknown canvas content type');
	}
};

const loadTabs = (): CanvasContent[] => {
	try {
		const stored: unknown = JSON.parse(
			sessionStorage.getItem(storageKey) ?? '[]',
		);
		if (!Array.isArray(stored)) {
			return [];
		}

		const tabs: CanvasContent[] = [];
		for (const item of stored) {
			if (typeof item !== 'object' || item === null) {
				continue;
			}

			let content: CanvasContent | null = null;
			if (
				item.type === 'composition' &&
				typeof item.compositionId === 'string'
			) {
				content = {type: 'composition', compositionId: item.compositionId};
			} else if (item.type === 'asset' && typeof item.asset === 'string') {
				content = {type: 'asset', asset: item.asset};
			} else if (item.type === 'settings') {
				content = {type: 'settings'};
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

			if (
				content &&
				!tabs.some((tab) => getTabKey(tab) === getTabKey(content))
			) {
				tabs.push(content);
			}
		}

		return tabs;
	} catch {
		return [];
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
	borderRadius: WORKSPACE_CORNER_RADIUS,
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
	readonly selected: boolean;
	readonly onSelect: (content: CanvasContent, replace: boolean) => void;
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
	const dragFocusTimer = useRef<number | null>(null);
	const onCloseTab = useCallback(() => onClose(tab), [onClose, tab]);
	const onCloseOtherTabs = useCallback(
		() => onCloseOthers(tab),
		[onCloseOthers, tab],
	);
	const cancelDragFocus = useCallback(() => {
		if (dragFocusTimer.current !== null) {
			window.clearTimeout(dragFocusTimer.current);
			dragFocusTimer.current = null;
		}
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
				!isSupportedDropEvent(event.nativeEvent) ||
				dragFocusTimer.current !== null
			) {
				return;
			}

			dragFocusTimer.current = window.setTimeout(() => {
				dragFocusTimer.current = null;
				onDragFocus(tab);
			}, 500);
		},
		[onDragFocus, selected, tab],
	);
	const onDragLeave = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			const bounds = event.currentTarget.getBoundingClientRect();
			if (
				event.clientX < bounds.left ||
				event.clientX > bounds.right ||
				event.clientY < bounds.top ||
				event.clientY > bounds.bottom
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
		});
	const getContextMenuItems = useCallback((): ComboboxValue[] => {
		let items: ComboboxValue[] = [];
		if (tab.type === 'asset') {
			items = getAssetContextMenuItems();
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
			...items,
			...(items.length > 0
				? [{type: 'divider' as const, id: 'canvas-tab-actions-divider'}]
				: []),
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
		tab.type,
	]);
	const label = getTabLabel(tab);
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
			const fileType = getPreviewFileType(
				tab.type === 'asset' ? tab.asset : tab.path,
			);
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
					{tab.type === 'settings' ? (
						<GearIcon color={color} style={tabIconStyle} />
					) : null}
				</span>
				{label}
			</span>
		</ActionTooltip>
	);

	const tabElement = (
		<>
			<button
				type="button"
				aria-pressed={selected}
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				tabIndex={tabIndex}
				onClick={() => {
					if (!selected) {
						onSelect(tab, false);
					}
				}}
				style={{
					...tabStyle,
					backgroundColor: selected ? SELECTED_BACKGROUND : TRANSPARENT,
				}}
			>
				{tabLabel}
			</button>
			<InlineAction
				aria-label={`Close ${label} tab`}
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
	const selectComposition = useSelectComposition();
	const selectAsset = useSelectAsset();
	const [tabs, setTabs] = useState<CanvasContent[]>(loadTabs);
	const recentlyClosed = useRef<{tab: CanvasContent; index: number}[]>([]);
	const [dropIndex, setDropIndex] = useState<number | null>(null);
	const scrollableRef = useRef<HTMLDivElement>(null);
	const draggedTabKey = useRef<string | null>(null);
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
		recentlyClosed.current = recentlyClosed.current.filter(
			({tab}) => !keys.includes(getTabKey(tab)),
		);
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

	useEffect(() => {
		if (canvasContent === null) {
			return;
		}

		try {
			sessionStorage.removeItem(closedAllCanvasTabsStorageKey);
		} catch {
			// Session storage may be unavailable in an embedded Studio.
		}

		setTabs((current) => {
			const key = getTabKey(canvasContent);
			const index = current.findIndex((tab) => getTabKey(tab) === key);
			if (index === -1) {
				return [...current, canvasContent];
			}

			if (current[index] === canvasContent) {
				return current;
			}

			const next = [...current];
			next[index] = canvasContent;
			return next;
		});
	}, [canvasContent]);

	useEffect(() => {
		if (compositionListState !== 'ready') {
			return;
		}

		setTabs((current) => {
			const next = current.filter(
				(tab) =>
					tab.type !== 'composition' ||
					compositions.some(
						(composition) => composition.id === tab.compositionId,
					),
			);
			return next.length === current.length ? current : next;
		});
	}, [compositionListState, compositions]);

	useEffect(() => {
		try {
			sessionStorage.setItem(
				storageKey,
				JSON.stringify(
					tabs
						.filter((tab) => tab.type !== 'output-blob')
						.map((tab) =>
							tab.type === 'output' ? {...tab, outputPathVersion: 1} : tab,
						),
				),
			);
		} catch {
			// Session storage may be unavailable in an embedded Studio.
		}
	}, [tabs]);

	const selectTab = useCallback(
		(content: CanvasContent, replace: boolean) => {
			const composition =
				content.type === 'composition'
					? compositions.find((item) => item.id === content.compositionId)
					: null;
			if (content.type === 'composition' && !composition) {
				return;
			}

			const route = getTabRoute(content);
			if (route !== null && route !== getRoute()) {
				if (replace) {
					replaceUrl(route);
				} else {
					pushUrl(route);
				}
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

	const closeTabsExcept = useCallback(
		(remaining: CanvasContent[]) => {
			const keptKeys = new Set(remaining.map(getTabKey));
			const closed = tabs.flatMap((tab, index) =>
				keptKeys.has(getTabKey(tab)) ? [] : [{tab, index}],
			);
			recentlyClosed.current = [...closed, ...recentlyClosed.current].slice(
				0,
				maxRecentlyClosedTabs,
			);
			setTabs(remaining);
		},
		[tabs],
	);

	const closeTab = useCallback(
		(content: CanvasContent) => {
			const key = getTabKey(content);
			const index = tabs.findIndex((tab) => getTabKey(tab) === key);
			if (index === -1) {
				return;
			}

			const remaining = tabs.filter((tab) => getTabKey(tab) !== key);
			closeTabsExcept(remaining);
			if (canvasContent === null || getTabKey(canvasContent) !== key) {
				return;
			}

			const neighbor = remaining[index] ?? remaining[index - 1];
			if (neighbor) {
				selectTab(neighbor, true);
			} else {
				replaceUrl('/');
				try {
					sessionStorage.setItem(closedAllCanvasTabsStorageKey, '1');
				} catch {
					// Session storage may be unavailable in an embedded Studio.
				}

				setCanvasContent(null);
			}
		},
		[canvasContent, closeTabsExcept, selectTab, setCanvasContent, tabs],
	);
	useImperativeHandle(
		canvasTabsRef,
		() => ({
			closeTab,
			openTabs: (contents) => {
				setTabs((current) => {
					const keys = new Set(current.map(getTabKey));
					const next = [...current];
					for (const content of contents) {
						const key = getTabKey(content);
						if (!keys.has(key)) {
							keys.add(key);
							next.push(content);
						}
					}

					if (next.length === current.length) {
						return current;
					}

					previousTabKeys.current = next.map(getTabKey);
					return next;
				});
			},
		}),
		[closeTab],
	);

	const closeOtherTabs = useCallback(
		(content: CanvasContent) => {
			closeTabsExcept([content]);
			if (
				canvasContent === null ||
				getTabKey(canvasContent) !== getTabKey(content)
			) {
				selectTab(content, true);
			}
		},
		[canvasContent, closeTabsExcept, selectTab],
	);

	const getTabBarMenuItems = useCallback((): ComboboxValue[] => {
		const lastClosed = recentlyClosed.current.find(
			({tab}) =>
				tab.type !== 'composition' ||
				compositions.some(
					(composition) => composition.id === tab.compositionId,
				),
		);

		return [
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

					const {tab, index} = lastClosed;
					setTabs((current) => {
						if (current.some((open) => getTabKey(open) === getTabKey(tab))) {
							return current;
						}

						const next = [...current];
						next.splice(index, 0, tab);
						return next;
					});
					selectTab(tab, false);
				},
			},
		];
	}, [compositions, selectTab]);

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
			draggedTabKey.current = key;
			event.dataTransfer.setData(canvasTabDragMimeType, key);
			event.dataTransfer.effectAllowed = 'move';
		},
		[],
	);

	const onTabDragFocus = useCallback(
		(content: CanvasContent) => {
			const route = getTabRoute(content);
			if (route !== null && route !== getRoute()) {
				replaceUrl(route);
			}

			setCanvasContent(content);
		},
		[setCanvasContent],
	);

	const onTabDragEnd = useCallback(() => {
		draggedTabKey.current = null;
		setDropIndex(null);
	}, []);

	const onDragOver = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			const sourceKey = draggedTabKey.current;
			if (
				sourceKey !== null &&
				Array.from(event.dataTransfer.types).includes(canvasTabDragMimeType)
			) {
				event.preventDefault();
				event.dataTransfer.dropEffect = 'move';
				const sourceIndex = tabs.findIndex(
					(tab) => getTabKey(tab) === sourceKey,
				);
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
					getCompositionDragPreviewMetadata(event.dataTransfer.types) === null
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
		[getDropIndex, tabs],
	);

	const onDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
		const bounds = event.currentTarget.getBoundingClientRect();
		if (
			event.clientX < bounds.left ||
			event.clientX > bounds.right ||
			event.clientY < bounds.top ||
			event.clientY > bounds.bottom
		) {
			setDropIndex(null);
		}
	}, []);

	const onDrop = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			setDropIndex(null);
			const sourceKey = draggedTabKey.current;
			if (
				sourceKey !== null &&
				Array.from(event.dataTransfer.types).includes(canvasTabDragMimeType)
			) {
				event.preventDefault();
				event.stopPropagation();
				const targetIndex = getDropIndex(event.clientX);
				setTabs((current) => {
					const sourceIndex = current.findIndex(
						(tab) => getTabKey(tab) === sourceKey,
					);
					if (
						sourceIndex === -1 ||
						targetIndex === sourceIndex ||
						targetIndex === sourceIndex + 1
					) {
						return current;
					}

					const next = [...current];
					const [moved] = next.splice(sourceIndex, 1);
					next.splice(
						targetIndex > sourceIndex ? targetIndex - 1 : targetIndex,
						0,
						moved,
					);
					return next;
				});
				onTabDragEnd();
				return;
			}

			const compositionDrag = parseCompositionDragData(event.dataTransfer);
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
			setTabs((current) => {
				const key = getTabKey(content);
				const existingIndex = current.findIndex(
					(tab) => getTabKey(tab) === key,
				);
				const next = current.filter((tab) => getTabKey(tab) !== key);
				next.splice(
					existingIndex !== -1 && existingIndex < insertionIndex
						? insertionIndex - 1
						: insertionIndex,
					0,
					content,
				);
				return next;
			});
			selectTab(content, false);
		},
		[compositions, getDropIndex, onTabDragEnd, selectTab],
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
			onDragOver={onDragOver}
			onDragLeave={onDragLeave}
			onDrop={onDrop}
			onPointerDown={onPointerDown}
		>
			<ContextMenu style={tabsStyle} getItems={getTabBarMenuItems}>
				{tabs.map((tab, index) => {
					const key = getTabKey(tab);
					return (
						<MemoizedCanvasTab
							key={key}
							tab={tab}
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
