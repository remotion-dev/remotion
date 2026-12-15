import type {EditorPickerId} from '@remotion/studio-shared';
import {useContext, useEffect, useMemo} from 'react';
import type {ResolvedStackLocation, _InternalTypes} from 'remotion';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {restartStudio} from '../api/restart-studio';
import {addMarkerHandle} from '../components/AddMarkerShortcut';
import {askAiModalRef} from '../components/AskAiModal';
import {callApi} from '../components/call-api';
import {getCompositionMenuItems} from '../components/composition-menu-items';
import {pickFilesToImport} from '../components/import-assets';
import {Row} from '../components/layout';
import type {Menu} from '../components/Menu/MenuItem';
import type {
	ComboboxValue,
	SelectionItem,
} from '../components/NewComposition/ComboBox';
import {showNotification} from '../components/Notifications/NotificationCenter';
import type {TQuickSwitcherResult} from '../components/QuickSwitcher/QuickSwitcherResult';
import {openInFileExplorer} from '../components/RenderQueue/actions';
import {getSidebarMenuItems} from '../components/sidebar-menu-items';
import {getPreviewSizeLabel, getUniqueSizes} from '../components/SizeSelector';
import {useResolvedStack} from '../components/Timeline/use-resolved-stack';
import {inOutHandles} from '../components/TimelineInOutToggle';
import {useAudioLevelsMenuItem} from '../components/use-audio-levels-menu-item';
import {useOpenInMenuApps} from '../components/use-open-in-menu-apps';
import {Checkmark} from '../icons/Checkmark';
import {drawRef} from '../state/canvas-ref';
import {CheckerboardContext} from '../state/checkerboard';
import {EditorShowGuidesContext} from '../state/editor-guides';
import {EditorShowPixelGridContext} from '../state/editor-pixel-grid';
import {EditorShowRulersContext} from '../state/editor-rulers';
import {EditorSnappingContext} from '../state/editor-snapping';
import {EditorZoomGesturesContext} from '../state/editor-zoom-gestures';
import type {ModalState} from '../state/modals';
import {SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {
	canInstallPackages,
	getBrowserStudioOperations,
} from './browser-studio-operations';
import {checkFullscreenSupport} from './check-fullscreen-support';
import {StudioServerConnectionCtx} from './client-id';
import {CURRENT_COLOR} from './colors';
import {getFileManagerName} from './get-file-manager-name';
import {getGitMenuItem} from './get-git-menu-item';
import {getNativeFilePickerPosition} from './get-native-file-picker-position';
import {isStudioInteractivityEnabled} from './interactivity-enabled';
import {useMobileLayout} from './mobile-layout';
import {openInEditor, preloadCompositionComponentInfo} from './open-in-editor';
import {pickColor} from './pick-color';
import {canEditStudioConfig} from './settings-tab-availability';
import {
	getStudioAskAIEnabled,
	getStudioExperimentalNewLayout,
} from './studio-runtime-config';
import {areKeyboardShortcutsDisabled} from './use-keybinding';
import {useKeyboardShortcutLabel} from './use-keyboard-shortcut-label';

type Structure = Menu[];

const openExternal = (link: string) => {
	window.open(link, '_blank');
};

const inheritColor: React.CSSProperties = {
	color: 'inherit',
};
const ICON_SIZE = 14;

export const getFileMenu = ({
	readOnlyStudio,
	closeMenu,
	editorName,
	editorId,
	previewServerState,
	setSelectedModal,
	newCompositionShortcut,
}: {
	readOnlyStudio: boolean;
	closeMenu: () => void;
	editorName: string | null;
	editorId: EditorPickerId | null;
	previewServerState: 'connected' | 'init' | 'disconnected';
	setSelectedModal: (value: React.SetStateAction<ModalState | null>) => void;
	newCompositionShortcut: string | null;
}) => {
	const fileManagerName = getFileManagerName(
		window.remotion_fileSystemPlatform,
	);
	const browserStudioOperations = getBrowserStudioOperations();
	const newProjectItems: ComboboxValue[] = [
		readOnlyStudio
			? null
			: {
					id: 'new-composition',
					value: 'new-composition',
					label: 'New composition...',
					onClick: () => {
						closeMenu();
						setSelectedModal({
							type: 'new-comp',
							folderName: null,
							parentName: null,
							stack: null,
							canvasCapture: null,
							openTimeline: null,
						});
					},
					type: 'item' as const,
					keyHint: newCompositionShortcut,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: 'New composition...',
					disabled: previewServerState !== 'connected',
				},
		readOnlyStudio
			? null
			: {
					id: 'new-folder',
					value: 'new-folder',
					label: 'New folder...',
					onClick: () => {
						closeMenu();
						setSelectedModal({
							type: 'new-folder',
							parentName: null,
							stack: null,
						});
					},
					type: 'item' as const,
					keyHint: null,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: 'New folder...',
					disabled: previewServerState !== 'connected',
				},
	].filter(NoReactInternals.truthy);
	const importItems: ComboboxValue[] = [
		(
			browserStudioOperations !== null
				? !browserStudioOperations.supportsOpenTimelineImport
				: readOnlyStudio
		)
			? null
			: {
					id: 'import-timeline',
					value: 'import-timeline',
					label: 'Import OpenTimeline...',
					onClick: async () => {
						if (previewServerState !== 'connected') {
							return;
						}

						closeMenu();
						try {
							let openTimeline: NonNullable<
								Extract<ModalState, {type: 'new-comp'}>['openTimeline']
							>;
							if (
								browserStudioOperations === null &&
								window.remotion_supportsNativeFilePicker
							) {
								const selected = await callApi('/api/pick-open-timeline', {
									type: 'timeline',
									initialDirectory: null,
									position: getNativeFilePickerPosition(),
								});
								if (selected?.type !== 'timeline') return;
								openTimeline = selected;
							} else {
								const [file] = await pickFilesToImport({
									multiple: false,
									accept: '.otio',
								});
								if (!file) return;
								openTimeline = {
									name: file.name,
									contents: await file.text(),
									mediaDirectory: null,
								};
							}

							setSelectedModal({
								type: 'new-comp',
								folderName: null,
								parentName: null,
								stack: null,
								canvasCapture: null,
								openTimeline,
							});
						} catch (err) {
							showNotification(
								`Could not import timeline: ${(err as Error).message}`,
								5000,
							);
						}
					},
					type: 'item' as const,
					keyHint: null,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: 'Import OpenTimeline...',
					disabled: previewServerState !== 'connected',
				},
	].filter(NoReactInternals.truthy);
	const projectItems: ComboboxValue[] = [
		window.remotion_isReadOnlyStudio
			? {
					id: 'input-props-override',
					value: 'input-props-override',
					label: 'Set input props...',
					onClick: () => {
						closeMenu();
						setSelectedModal({
							type: 'input-props-override',
						});
					},
					type: 'item' as const,
					keyHint: null,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: 'Override input props',
				}
			: null,
		editorName && editorId && !readOnlyStudio
			? {
					id: 'open-in-editor',
					value: 'open-in-editor',
					label: `Open in ${editorName}`,
					onClick: async () => {
						await openInEditor(
							{
								originalFileName: `${window.remotion_cwd}`,
								originalLineNumber: 1,
								originalColumnNumber: 1,
								originalFunctionName: null,
								originalScriptCode: null,
							},
							editorId,
						)
							.then(({success}) => {
								if (!success) {
									showNotification(`Could not open ${editorName}`, 2000);
								}
							})
							.catch((err) => {
								// eslint-disable-next-line no-console
								console.error(err);
								showNotification(`Could not open ${editorName}`, 2000);
							});
					},
					type: 'item' as const,
					keyHint: null,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: 'Open in editor...',
					disabled: previewServerState !== 'connected',
				}
			: null,
		!readOnlyStudio && browserStudioOperations === null
			? {
					id: 'open-project-in-explorer',
					value: 'open-project-in-explorer',
					label: `Open in ${fileManagerName}`,
					onClick: () => {
						closeMenu();
						openInFileExplorer({directory: window.remotion_cwd}).catch(
							(err) => {
								showNotification(
									`Could not open project: ${err.message}`,
									2000,
								);
							},
						);
					},
					type: 'item' as const,
					keyHint: null,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: `Open project in ${fileManagerName}`,
					disabled: previewServerState !== 'connected',
				}
			: null,

		getGitMenuItem(),
	].filter(NoReactInternals.truthy);
	const items: ComboboxValue[] = [
		...newProjectItems,
		newProjectItems.length > 0 && importItems.length > 0
			? {type: 'divider' as const, id: 'import-timeline-divider'}
			: null,
		...importItems,
		(newProjectItems.length > 0 || importItems.length > 0) &&
		projectItems.length > 0
			? {
					type: 'divider' as const,
					id: 'new-project-item-divider',
				}
			: null,
		...projectItems,
	].filter(NoReactInternals.truthy);
	if (items.length === 0) {
		return null;
	}

	return {
		id: 'file' as const,
		label: 'File',
		ariaLabel: null,
		leaveLeftPadding: false,
		items,
		quickSwitcherLabel: null,
	};
};

export const getRenderMenuItems = ({
	closeMenu,
	readOnlyStudio,
	renderShortcut,
	compositionSelected,
}: {
	closeMenu: () => void;
	readOnlyStudio: boolean;
	renderShortcut: string;
	compositionSelected: boolean;
}): ComboboxValue[] => {
	return [
		readOnlyStudio
			? null
			: {
					id: 'render',
					value: 'render',
					label: 'Render...',
					onClick: () => {
						closeMenu();
						document.getElementById('render-modal-button')?.click();
					},
					type: 'item' as const,
					keyHint: areKeyboardShortcutsDisabled()
						? null
						: renderShortcut || null,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: 'Render...',
					disabled: !compositionSelected,
				},
		{
			id: 'render-on-web',
			value: 'render-on-web',
			label: 'Render in browser...',
			onClick: () => {
				closeMenu();

				const renderButton = document.getElementById(
					'render-modal-button-client',
				) as HTMLButtonElement;

				renderButton.click();
			},
			type: 'item' as const,
			keyHint: null,
			leftItem: null,
			subMenu: null,
			quickSwitcherLabel: 'Render in browser...',
			disabled: !compositionSelected,
		},
		{
			type: 'divider' as const,
			id: 'render-divider',
		},
	].filter(NoReactInternals.truthy);
};

export const useCurrentCompositionMenuData = () => {
	const {canvasContent, compositions} = useContext(
		Internals.CompositionManager,
	);
	const currentComposition = useMemo(() => {
		if (canvasContent === null || canvasContent.type !== 'composition') {
			return null;
		}

		return (
			compositions.find((c) => c.id === canvasContent.compositionId) ?? null
		);
	}, [canvasContent, compositions]);
	const resolvedCompositionLocation = useResolvedStack(
		currentComposition?.stack ?? null,
	);
	const connectionStatus = useContext(StudioServerConnectionCtx)
		.previewServerState.type;

	useEffect(() => {
		if (
			connectionStatus !== 'connected' ||
			!currentComposition ||
			!resolvedCompositionLocation?.source
		) {
			return;
		}

		preloadCompositionComponentInfo({
			compositionFile: resolvedCompositionLocation.source,
			compositionId: currentComposition.id,
		});
	}, [
		currentComposition,
		resolvedCompositionLocation?.source,
		connectionStatus,
	]);

	return {currentComposition, resolvedCompositionLocation};
};

const useMenuStructureBase = ({
	closeMenu,
	readOnlyStudio,
	currentComposition,
	resolvedCompositionLocation,
	buildCompositionMenu,
	placement,
}: {
	closeMenu: () => void;
	readOnlyStudio: boolean;
	currentComposition: _InternalTypes['AnyComposition'] | null;
	resolvedCompositionLocation: ResolvedStackLocation | null;
	buildCompositionMenu: boolean;
	placement: 'toolbar' | 'quick-switcher';
}) => {
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {checkerboard, setCheckerboard} = useContext(CheckerboardContext);
	const audioLevelsMenuItem = useAudioLevelsMenuItem(closeMenu);
	const {editorZoomGestures, setEditorZoomGestures} = useContext(
		EditorZoomGesturesContext,
	);
	const {editorShowPixelGrid, setEditorShowPixelGrid} = useContext(
		EditorShowPixelGridContext,
	);
	const {editorShowRulers, setEditorShowRulers} = useContext(
		EditorShowRulersContext,
	);
	const {editorShowGuides, setEditorShowGuides} = useContext(
		EditorShowGuidesContext,
	);
	const {editorSnapping, setEditorSnapping} = useContext(EditorSnappingContext);
	const {size, setSize} = useContext(Internals.PreviewSizeContext);
	const {connectionStatus: type, openInApps} = useOpenInMenuApps();
	const {defaultEditorId, defaultEditorName} = openInApps;
	const keyboardShortcutsDisabled = areKeyboardShortcutsDisabled();
	const resetZoomShortcut = useKeyboardShortcutLabel('resetZoom');
	const newCompositionShortcut = useKeyboardShortcutLabel('newComposition');
	const toggleSnappingShortcut = useKeyboardShortcutLabel('toggleSnapping');
	const checkerboardShortcut = useKeyboardShortcutLabel('toggleCheckerboard');
	const pixelGridShortcut = useKeyboardShortcutLabel('togglePixelGrid');
	const quickSwitcherShortcut = useKeyboardShortcutLabel('quickSwitcher');
	const setInPointShortcut = useKeyboardShortcutLabel('setInPoint');
	const setOutPointShortcut = useKeyboardShortcutLabel('setOutPoint');
	const clearInOutPointsShortcut = useKeyboardShortcutLabel('clearInOutPoints');
	const addMarkerShortcut = useKeyboardShortcutLabel('addMarker');
	const goToFrameShortcut = useKeyboardShortcutLabel('goToFrame');
	const renderShortcut = useKeyboardShortcutLabel('render');
	const askAIShortcut = useKeyboardShortcutLabel('askAI');
	const colorPickerShortcut = useKeyboardShortcutLabel('pickColor');
	const showKeyboardShortcutsShortcut = useKeyboardShortcutLabel(
		'showKeyboardShortcuts',
	);
	const studioAskAIEnabled = getStudioAskAIEnabled();
	const {
		setSidebarCollapsedState,
		sidebarCollapsedStateLeft,
		sidebarCollapsedStateRight,
	} = useContext(SidebarContext);
	const sizes = useMemo(() => getUniqueSizes(size), [size]);

	const isFullscreenSupported = checkFullscreenSupport();

	const {remotion_packageManager} = window;
	const browserStudioOperations = getBrowserStudioOperations();
	const studioConfigEditable = canEditStudioConfig({
		isBrowserStudio: browserStudioOperations !== null,
		previewServerConnected: type === 'connected',
		readOnlyStudio,
	});

	const sizePreselectIndex = sizes.findIndex(
		(s) => String(size.size) === String(s.size),
	);

	const mobileLayout = useMobileLayout();
	const compactMenu = getStudioExperimentalNewLayout()
		? placement === 'toolbar'
		: mobileLayout;
	const structure = useMemo((): Structure => {
		let struct: Structure = [
			{
				id: 'remotion' as const,
				ariaLabel: 'Remotion',
				label: (
					<Row align="center" justify="center" style={inheritColor}>
						<svg
							width={ICON_SIZE}
							height={ICON_SIZE}
							viewBox="0 0 415 426"
							fill="none"
							xmlns="http://www.w3.org/2000/svg"
							style={inheritColor}
						>
							<path
								d="M93.4691 0.0367432C84.4873 0.520935 77.2494 1.93634 69.9553 4.69266C66.3176 6.05219 60.3548 9.0134 57.0734 11.062C43.3476 19.6103 32.8846 32.4606 27.428 47.4154C26.3405 50.3766 23.3966 59.8188 21.5027 66.3185C8.88329 109.768 1.7204 157.277 0.182822 207.561C-0.0609408 215.569 -0.0609408 234.639 0.182822 242.517C1.21413 275.854 4.42055 305.949 10.2334 336.641C12.596 349.063 16.3837 365.75 18.5776 373.33C23.059 388.732 32.2095 401.843 45.2227 411.453C53.9419 417.896 63.8425 422.217 74.8118 424.34C80.0996 425.365 87.075 425.83 92.2127 425.495C99.3194 425.029 113.42 423.148 124.877 421.118C176.517 411.974 224.22 395.604 267.478 372.175C294.874 357.332 318.294 341.26 340.888 321.761C363.408 302.355 382.609 281.478 399.504 258.049C403.423 252.63 405.392 249.464 407.361 245.478C412.424 235.198 414.805 224.974 414.786 213.539C414.786 202.886 412.761 193.425 408.392 183.741C406.292 179.066 404.286 175.714 399.785 169.345C383.21 145.898 364.815 125.467 342.389 105.614C307.624 74.8481 266.335 49.613 220.226 30.9334C210.232 26.8921 200.387 23.335 188.537 19.4799C163.448 11.3413 132.396 4.28293 106.126 0.763062C102.001 0.204346 96.3942 -0.112244 93.4691 0.0367432Z"
								fill={CURRENT_COLOR}
								style={inheritColor}
							/>
						</svg>
					</Row>
				),
				leaveLeftPadding: false,
				items: [
					{
						id: 'about',
						value: 'about',
						label: 'About Remotion',
						onClick: () => {
							closeMenu();
							openExternal('https://remotion.dev');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Help: About Remotion',
					},
					{
						id: 'changelog',
						value: 'changelog',
						label: 'Changelog',
						onClick: () => {
							closeMenu();
							openExternal('https://github.com/remotion-dev/remotion/releases');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Help: Changelog',
					},
					placement === 'quick-switcher'
						? {
								id: 'settings',
								value: 'settings',
								label: 'Settings...',
								onClick: () => {
									closeMenu();
									setSelectedModal({
										type: 'settings',
										initialTab: studioConfigEditable ? 'studio' : 'shortcuts',
										initialPublicLicenseKey:
											window.remotion_renderDefaults?.publicLicenseKey ?? null,
									});
								},
								type: 'item' as const,
								keyHint: null,
								leftItem: null,
								subMenu: null,
								quickSwitcherLabel: 'Settings...',
							}
						: null,
					{
						id: 'acknowledgements',
						value: 'acknowledgements',
						label: 'Acknowledgements',
						onClick: () => {
							closeMenu();
							openExternal('https://remotion.dev/acknowledgements');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Help: Acknowledgements',
					},
					studioConfigEditable
						? {
								type: 'divider' as const,
								id: 'timeline-divider-1',
							}
						: null,
					studioConfigEditable
						? {
								id: 'restart-studio',
								value: 'restart-studio',
								label: 'Restart Studio Server',
								onClick: () => {
									closeMenu();
									restartStudio();
								},
								type: 'item' as const,
								keyHint: null,
								leftItem: null,
								subMenu: null,
								quickSwitcherLabel: 'Restart Studio Server',
							}
						: null,
				].filter(NoReactInternals.truthy),
				quickSwitcherLabel: null,
			},
			getFileMenu({
				readOnlyStudio,
				closeMenu,
				editorId: defaultEditorId,
				editorName: defaultEditorName,
				previewServerState: type,
				setSelectedModal,
				newCompositionShortcut: keyboardShortcutsDisabled
					? null
					: newCompositionShortcut || null,
			}),
			{
				id: 'view' as const,
				label: 'View',
				ariaLabel: null,
				leaveLeftPadding: true,
				items: [
					{
						id: 'preview-size',
						keyHint: null,
						label: 'Preview size',
						onClick: () => undefined,
						type: 'item' as const,
						value: 'preview-size',
						leftItem: null,
						subMenu: {
							leaveLeftSpace: true,
							preselectIndex: sizePreselectIndex,
							items: sizes.map((newSize) => ({
								id: String(newSize.size),
								keyHint:
									newSize.size === 1 && !keyboardShortcutsDisabled
										? resetZoomShortcut || null
										: null,
								label: getPreviewSizeLabel(newSize),
								leftItem:
									String(newSize.size) === String(size.size) ? (
										<Checkmark />
									) : null,
								onClick: () => {
									closeMenu();
									setSize(() => newSize);
								},
								subMenu: null,
								type: 'item' as const,
								value: newSize.size,
								quickSwitcherLabel: null,
							})),
							quickSwitcherLabel: null,
						},
						quickSwitcherLabel: null,
					},
					{
						id: 'editor-zoom-gestures',
						keyHint: null,
						label: 'Zoom and Pan Gestures',
						onClick: () => {
							closeMenu();
							setEditorZoomGestures((c) => !c);
						},
						type: 'item' as const,
						value: 'editor-zoom-gestures',
						leftItem: editorZoomGestures ? <Checkmark /> : null,
						subMenu: null,
						quickSwitcherLabel: editorZoomGestures
							? 'Disable Zoom and Pan Gestures'
							: 'Enable Zoom and Pan Gestures',
					},
					{
						id: 'pixel-grid',
						keyHint: keyboardShortcutsDisabled
							? null
							: pixelGridShortcut || null,
						label: 'Pixel Grid',
						onClick: () => {
							closeMenu();
							setEditorShowPixelGrid((c) => !c);
						},
						type: 'item' as const,
						value: 'pixel-grid',
						leftItem: editorShowPixelGrid ? <Checkmark /> : null,
						subMenu: null,
						quickSwitcherLabel: editorShowPixelGrid
							? 'Hide Pixel Grid'
							: 'Show Pixel Grid',
					},
					{
						id: 'show-rulers',
						keyHint: null,
						label: 'Show Rulers',
						onClick: () => {
							closeMenu();
							setEditorShowRulers((c) => !c);
						},
						type: 'item' as const,
						value: 'show-ruler',
						leftItem: editorShowRulers ? <Checkmark /> : null,
						subMenu: null,
						quickSwitcherLabel: editorShowRulers
							? 'Hide Rulers'
							: 'Show Rulers',
					},
					{
						id: 'show-guides',
						keyHint: null,
						label: 'Show Guides',
						onClick: () => {
							closeMenu();
							setEditorShowGuides((c) => !c);
						},
						type: 'item' as const,
						value: 'show-guides',
						leftItem: editorShowGuides ? <Checkmark /> : null,
						subMenu: null,
						quickSwitcherLabel: editorShowGuides
							? 'Hide Guides'
							: 'Show Guides',
					},
					{
						id: 'enable-snapping',
						keyHint: keyboardShortcutsDisabled
							? null
							: toggleSnappingShortcut || null,
						label: 'Enable Snapping',
						onClick: () => {
							closeMenu();
							setEditorSnapping((c) => !c);
						},
						type: 'item' as const,
						value: 'enable-snapping',
						leftItem: editorSnapping ? <Checkmark /> : null,
						subMenu: null,
						quickSwitcherLabel: editorSnapping
							? 'Disable Snapping'
							: 'Enable Snapping',
					},
					{
						id: 'timeline-divider-1',
						type: 'divider' as const,
					},
					{
						id: 'left-sidebar',
						label: 'Left Sidebar',
						keyHint: null,
						type: 'item' as const,
						value: 'preview-size',
						leftItem: null,
						quickSwitcherLabel: null,
						subMenu: {
							leaveLeftSpace: true,
							preselectIndex: 0,
							items: getSidebarMenuItems({
								side: 'left',
								state: sidebarCollapsedStateLeft,
								onStateChange: (left) => {
									closeMenu();
									setSidebarCollapsedState({left, right: null});
								},
							}),
						},
						onClick: () => undefined,
					},
					{
						id: 'right-sidebar',
						label: 'Right Sidebar',
						keyHint: null,
						type: 'item' as const,
						value: 'preview-size',
						leftItem: null,
						quickSwitcherLabel: null,
						subMenu: {
							leaveLeftSpace: true,
							preselectIndex: 0,
							items: getSidebarMenuItems({
								side: 'right',
								state: sidebarCollapsedStateRight,
								onStateChange: (right) => {
									closeMenu();
									setSidebarCollapsedState({left: null, right});
								},
							}),
						},
						onClick: () => undefined,
					},
					{
						id: 'timeline-divider-2',
						type: 'divider' as const,
					},
					{
						id: 'checkerboard',
						keyHint: keyboardShortcutsDisabled
							? null
							: checkerboardShortcut || null,
						label: 'Transparency as checkerboard',
						onClick: () => {
							closeMenu();
							setCheckerboard((c) => !c);
						},
						type: 'item' as const,
						value: 'checkerboard',
						leftItem: checkerboard ? <Checkmark /> : null,
						subMenu: null,
						quickSwitcherLabel: checkerboard
							? 'Disable Checkerboard Transparency'
							: 'Enable Checkerboard Transparency',
					},
					audioLevelsMenuItem,
					{
						id: 'timeline-divider-3',
						type: 'divider' as const,
					},
					{
						id: 'quick-switcher',
						keyHint: keyboardShortcutsDisabled
							? null
							: quickSwitcherShortcut || null,
						label: 'Quick Switcher',
						onClick: () => {
							closeMenu();
							setSelectedModal({
								type: 'quick-switcher',
								mode: 'compositions',
								invocationTimestamp: Date.now(),
								assetSelection: null,
								compositionSelection: null,
							});
						},
						type: 'item' as const,
						value: 'quick-switcher',
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Switch composition',
					},
					{
						id: 'in-out-divider-5',
						type: 'divider' as const,
					},
					{
						id: 'in-mark',
						keyHint: keyboardShortcutsDisabled
							? null
							: setInPointShortcut || null,
						label: 'In Mark',
						leftItem: null,
						onClick: () => {
							closeMenu();
							inOutHandles.current?.inMarkClick(null);
						},
						subMenu: null,
						type: 'item' as const,
						value: 'in-mark',
						quickSwitcherLabel: 'Timeline: Set In Mark',
					},
					{
						id: 'out-mark',
						keyHint: keyboardShortcutsDisabled
							? null
							: setOutPointShortcut || null,
						label: 'Out Mark',
						leftItem: null,
						onClick: () => {
							closeMenu();
							inOutHandles.current?.outMarkClick(null);
						},
						subMenu: null,
						type: 'item' as const,
						value: 'out-mark',
						quickSwitcherLabel: 'Timeline: Set Out Mark',
					},
					{
						id: 'x-mark',
						keyHint: keyboardShortcutsDisabled
							? null
							: clearInOutPointsShortcut || null,
						label: 'Clear In/Out Marks',
						leftItem: null,
						onClick: () => {
							closeMenu();
							inOutHandles.current?.clearMarks();
						},
						subMenu: null,
						type: 'item' as const,
						value: 'clear-marks',
						quickSwitcherLabel: 'Timeline: Clear In and Out Mark',
					},
					isStudioInteractivityEnabled() || browserStudioOperations !== null
						? {
								id: 'add-marker',
								keyHint: keyboardShortcutsDisabled
									? null
									: addMarkerShortcut || null,
								label: 'Add Marker',
								leftItem: null,
								onClick: () => {
									closeMenu();
									addMarkerHandle.current?.addMarkerAtPlayhead();
								},
								subMenu: null,
								type: 'item' as const,
								value: 'add-marker',
								quickSwitcherLabel: 'Timeline: Add Marker',
							}
						: null,
					{
						id: 'goto-time',
						keyHint: keyboardShortcutsDisabled
							? null
							: goToFrameShortcut || null,
						label: 'Go to frame',
						leftItem: null,
						onClick: () => {
							closeMenu();
							Internals.timeValueRef.current?.goToFrame();
						},
						subMenu: null,
						type: 'item' as const,
						value: 'clear-marks',
						quickSwitcherLabel: 'Timeline: Go to frame',
					},
					{
						id: 'fullscreen-divider',
						type: 'divider' as const,
					},
					isFullscreenSupported
						? {
								id: 'fullscreen',
								keyHint: null,
								label: 'Fullscreen',
								leftItem: null,
								onClick: () => {
									closeMenu();
									drawRef.current?.requestFullscreen();
								},
								subMenu: null,
								type: 'item' as const,
								value: 'fullscreen',
								quickSwitcherLabel: 'Go Fullscreen',
							}
						: null,
				].filter(Internals.truthy),
			},
			{
				id: 'composition' as const,
				label: 'Composition',
				ariaLabel: null,
				leaveLeftPadding: false,
				items: [
					...(buildCompositionMenu
						? [
								...getRenderMenuItems({
									closeMenu,
									readOnlyStudio,
									renderShortcut,
									compositionSelected: currentComposition !== null,
								}),
								...getCompositionMenuItems({
									closeMenu,
									composition: currentComposition,
									connectionStatus: type,
									includeCompositionManagementItems: true,
									openInApps,
									resolvedLocation: resolvedCompositionLocation,
									setSelectedModal,
									readOnlyStudio,
								}),
							]
						: []),
				],
				quickSwitcherLabel: null,
			},
			{
				id: 'tools' as const,
				label: 'Tools',
				ariaLabel: null,
				leaveLeftPadding: false,
				items: [
					studioAskAIEnabled
						? {
								id: 'ask-ai',
								value: 'ask-ai',
								label: 'Ask AI',
								onClick: () => {
									closeMenu();
									askAiModalRef.current?.toggle();
								},
								leftItem: null,
								keyHint: keyboardShortcutsDisabled
									? null
									: askAIShortcut || null,
								subMenu: null,
								type: 'item' as const,
								quickSwitcherLabel: 'Ask AI',
							}
						: null,
					'EyeDropper' in window
						? {
								id: 'color-picker',
								value: 'color-picker',
								label: 'Color Picker',
								onClick: () => {
									closeMenu();
									pickColor();
								},
								leftItem: null,
								keyHint: keyboardShortcutsDisabled
									? null
									: colorPickerShortcut || null,
								subMenu: null,
								type: 'item' as const,
								quickSwitcherLabel: 'Show Color Picker',
							}
						: null,
					!canInstallPackages() ||
					(browserStudioOperations === null &&
						(remotion_packageManager === 'unknown' || type !== 'connected'))
						? null
						: {
								id: 'install-packages',
								value: 'install-packages',
								label: 'Install package...',
								onClick: () => {
									closeMenu();
									setSelectedModal({
										type: 'settings',
										initialTab: 'packages',
										initialPublicLicenseKey:
											window.remotion_renderDefaults?.publicLicenseKey ?? null,
									});
								},
								type: 'item' as const,
								keyHint: null,
								leftItem: null,
								subMenu: null,
								quickSwitcherLabel: `Install package...`,
							},
				].filter(Internals.truthy),
				quickSwitcherLabel: null,
			},
			{
				id: 'help' as const,
				label: 'Help',
				ariaLabel: null,
				leaveLeftPadding: false,
				items: [
					{
						id: 'shortcuts',
						value: 'shortcuts',
						label: keyboardShortcutsDisabled
							? 'Shortcuts (disabled)'
							: 'Shortcuts',
						onClick: () => {
							closeMenu();

							setSelectedModal({
								type: 'settings',
								initialTab: 'shortcuts',
								initialPublicLicenseKey:
									window.remotion_renderDefaults?.publicLicenseKey ?? null,
							});
						},
						keyHint: keyboardShortcutsDisabled
							? null
							: showKeyboardShortcutsShortcut || null,
						leftItem: null,
						subMenu: null,
						type: 'item' as const,
						quickSwitcherLabel: keyboardShortcutsDisabled
							? 'Show all Keyboard Shortcuts (disabled)'
							: 'Show all Keyboard Shortcuts',
					},
					{
						id: 'docs',
						value: 'docs',
						label: 'Docs',
						onClick: () => {
							closeMenu();
							openExternal('https://remotion.dev/docs');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Visit Documentation',
					},
					{
						id: 'file-issue',
						value: 'file-issue',
						label: 'File an issue',
						onClick: () => {
							closeMenu();
							openExternal(
								'https://github.com/remotion-dev/remotion/issues/new/choose',
							);
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'File GitHub issue',
					},
					{
						id: 'discord',
						value: 'discord',
						label: 'Join Discord community',
						onClick: () => {
							closeMenu();
							openExternal('https://discord.com/invite/6VzzNDwUwV');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: null,
					},
					{
						id: 'help-divider-6',
						type: 'divider' as const,
					},
					{
						id: 'insta',
						value: 'insta',
						label: 'Instagram',
						onClick: () => {
							closeMenu();
							openExternal('https://instagram.com/remotion');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Follow Remotion on Instagram',
					},
					{
						id: 'x',
						value: 'x',
						label: 'X',
						onClick: () => {
							closeMenu();
							openExternal('https://x.com/remotion');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Follow Remotion on X',
					},
					{
						id: 'youtube',
						value: 'youtube',
						label: 'YouTube',
						onClick: () => {
							closeMenu();
							openExternal('https://www.youtube.com/@remotion_dev');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Watch Remotion on YouTube',
					},
					{
						id: 'linkedin',
						value: 'linkedin',
						label: 'LinkedIn',
						onClick: () => {
							closeMenu();
							openExternal('https://www.linkedin.com/company/remotion-dev/');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Follow Remotion on LinkedIn',
					},
					{
						id: 'tiktok',
						value: 'tiktok',
						label: 'TikTok',
						onClick: () => {
							closeMenu();
							openExternal('https://www.tiktok.com/@remotion');
						},
						type: 'item' as const,
						keyHint: null,
						leftItem: null,
						subMenu: null,
						quickSwitcherLabel: 'Follow Remotion on TikTok',
					},
				],
			},
		].filter(Internals.truthy);
		if (compactMenu) {
			struct = [
				{
					...struct[0],
					items: [
						...struct.slice(1).map((s) => {
							return {
								...s,
								keyHint: null,
								onClick: () => undefined,
								type: 'item' as const,
								value: s.id,
								leftItem: null,
								subMenu: {
									items: s.items,
									leaveLeftSpace: true,
									preselectIndex: 0,
								},
								quickSwitcherLabel: null,
							} as SelectionItem;
						}),
						...struct[0].items,
					],
				},
			];
		}

		return struct;
	}, [
		readOnlyStudio,
		closeMenu,
		type,
		sizePreselectIndex,
		sizes,
		currentComposition,
		resolvedCompositionLocation,
		buildCompositionMenu,
		editorZoomGestures,
		editorShowPixelGrid,
		editorShowRulers,
		editorShowGuides,
		editorSnapping,
		sidebarCollapsedStateLeft,
		sidebarCollapsedStateRight,
		checkerboard,
		audioLevelsMenuItem,
		isFullscreenSupported,
		remotion_packageManager,
		compactMenu,
		placement,
		newCompositionShortcut,
		defaultEditorId,
		defaultEditorName,
		openInApps,
		keyboardShortcutsDisabled,
		studioAskAIEnabled,
		askAIShortcut,
		colorPickerShortcut,
		checkerboardShortcut,
		pixelGridShortcut,
		clearInOutPointsShortcut,
		addMarkerShortcut,
		goToFrameShortcut,
		quickSwitcherShortcut,
		renderShortcut,
		resetZoomShortcut,
		setInPointShortcut,
		setOutPointShortcut,
		showKeyboardShortcutsShortcut,
		toggleSnappingShortcut,
		browserStudioOperations,
		studioConfigEditable,
		size.size,
		setSize,
		setEditorZoomGestures,
		setEditorShowPixelGrid,
		setEditorShowRulers,
		setEditorShowGuides,
		setEditorSnapping,
		setSidebarCollapsedState,
		setCheckerboard,
		setSelectedModal,
	]);

	return structure;
};

export const useMenuStructure = (
	closeMenu: () => void,
	readOnlyStudio: boolean,
	placement: 'toolbar' | 'quick-switcher',
) => {
	const {currentComposition, resolvedCompositionLocation} =
		useCurrentCompositionMenuData();
	return useMenuStructureBase({
		closeMenu,
		readOnlyStudio,
		currentComposition,
		resolvedCompositionLocation,
		buildCompositionMenu: true,
		placement,
	});
};

export const useToolbarMenuStructure = (
	closeMenu: () => void,
	readOnlyStudio: boolean,
) =>
	useMenuStructureBase({
		closeMenu,
		readOnlyStudio,
		currentComposition: null,
		resolvedCompositionLocation: null,
		buildCompositionMenu: false,
		placement: 'toolbar',
	});

const getItemLabel = (item: SelectionItem) => {
	if (item.quickSwitcherLabel !== null) {
		return item.quickSwitcherLabel;
	}

	if (typeof item.label === 'string') {
		return item.label;
	}

	return item.label?.toString() as string;
};

const itemToSearchResult = (
	item: SelectionItem,
	setSelectedModal: (value: React.SetStateAction<ModalState | null>) => void,
	prefixes: string[],
	path: string[],
): TQuickSwitcherResult[] => {
	if (item.disabled) {
		return [];
	}

	if (item.subMenu) {
		return item.subMenu.items
			.map((subItem) => {
				if (subItem.type !== 'item') {
					return null;
				}

				return itemToSearchResult(
					subItem,
					setSelectedModal,
					[...prefixes, getItemLabel(item)],
					[...path, subItem.id],
				);
			})
			.flat(1)
			.filter(NoReactInternals.truthy);
	}

	const label = getItemLabel(item);
	const distinctPrefixes = prefixes.filter(
		(prefix, index) => prefix !== prefixes[index + 1],
	);
	if (
		distinctPrefixes.length > 0 &&
		label.startsWith(`${distinctPrefixes.at(-1)}: `)
	) {
		distinctPrefixes.pop();
	}

	return [
		{
			type: 'menu-item',
			id: path.join(':'),
			onSelected: () => {
				setSelectedModal(null);
				item.onClick(item.id, null);
			},
			title: [...distinctPrefixes, label].join(': '),
		},
	];
};

export const makeSearchResults = (
	actions: Structure,
	setSelectedModal: (value: React.SetStateAction<ModalState | null>) => void,
) => {
	const items: TQuickSwitcherResult[] = actions
		.map((menu) => {
			return menu.items.map((item): TQuickSwitcherResult[] | null => {
				if (item.type !== 'item') {
					return null;
				}

				return itemToSearchResult(
					item,
					setSelectedModal,
					[],
					[menu.id, item.id],
				);
			});
		})
		.flat(Infinity)
		.filter(NoReactInternals.truthy) as TQuickSwitcherResult[];

	return items;
};
