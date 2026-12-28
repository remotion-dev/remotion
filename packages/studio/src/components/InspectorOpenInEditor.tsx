import type {DefaultCodingAgent} from '@remotion/renderer';
import type {EditorPickerId} from '@remotion/studio-shared';
import React, {useCallback, useContext, useMemo, useRef} from 'react';
import type {OriginalPosition} from '../error-overlay/react-overlay/utils/get-source-map';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {LIGHT_TEXT} from '../helpers/colors';
import {copyText} from '../helpers/copy-text';
import {formatFileLocation} from '../helpers/format-file-location';
import {
	getDefaultOpenInTarget,
	openGitSource,
} from '../helpers/get-git-menu-item';
import {
	openInCodingAgent,
	openInGitClient,
	openInTerminal,
	openSourceInEditor,
	resolveSourceLocation,
	type SourceLocationTarget,
} from '../helpers/open-in-editor';
import {CaretDown} from '../icons/caret';
import {EditorIcon} from '../icons/editor';
import {GitHubIcon} from '../icons/github';
import {getAnnotateWithChatGPTMenuItems} from './get-annotate-with-chatgpt-menu-item';
import {getOpenInMenuItems} from './get-open-in-menu-items';
import {inspectorHeaderActionStyle} from './InspectorPanel/common';
import type {ComboboxValue} from './NewComposition/ComboBox';
import {showNotification} from './Notifications/NotificationCenter';
import {openInFileExplorer} from './RenderQueue/actions';
import {SegmentedButton, type SegmentedButtonSegment} from './SegmentedButton';
import {useConfigureDefaultApps} from './use-configure-default-apps';
import {
	useDefaultCodingAgentInfo,
	useEditorOpening,
} from './use-default-editor-info';

const mainSegmentStyle: React.CSSProperties = {
	columnGap: 4,
	fontSize: 11,
	lineHeight: '14px',
	padding: '0 2px 0 4px',
};

const dropdownSegmentStyle: React.CSSProperties = {
	padding: 0,
	width: 20,
};

const labeledMenuStyle: React.CSSProperties = {
	flexShrink: 1,
	marginLeft: -6,
};

const editorButtonIconSize = 18;
const githubButtonIconSize = 16;

export const InspectorOpenInEditor: React.FC<{
	readonly menuTrigger: {
		readonly label: string;
		readonly renderIcon: (color: string) => React.ReactNode;
	} | null;
	readonly annotationName: string | null;
	readonly contextForAgents?: string | null;
	readonly location: OriginalPosition | null;
	readonly sourceTarget: SourceLocationTarget | null;
	readonly label?: React.ReactNode;
	readonly locationType: 'file' | 'folder' | null;
	readonly showTooltips: boolean;
}> = ({
	menuTrigger,
	annotationName,
	contextForAgents = null,
	label,
	location,
	sourceTarget,
	locationType,
	showTooltips,
}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const annotationTarget = useRef<HTMLDivElement>(null);
	const configureDefaultApps = useConfigureDefaultApps();
	const {
		canConfigureApps,
		canOpenInEditor,
		defaultEditorId,
		defaultEditorName,
		editorInfo,
	} = useEditorOpening(previewServerState.type === 'connected');
	const codingAgentInfo = useDefaultCodingAgentInfo(canConfigureApps);
	const defaultOpenInTarget = getDefaultOpenInTarget({canOpenInEditor});

	const openWithEditor = useCallback(
		async (editorId: EditorPickerId) => {
			if (!location?.source) {
				return;
			}

			try {
				await openSourceInEditor({
					originalPosition: {
						source: location.source,
						line: location.line ?? 1,
						column: location.column ?? 1,
					},
					editorId,
					property: sourceTarget?.property ?? null,
					effectIndex: sourceTarget?.effectIndex ?? null,
				});
			} catch (err) {
				showNotification((err as Error).message, 2000);
			}
		},
		[location, sourceTarget],
	);

	const openInGitSource = useCallback(async () => {
		if (!location?.source) return;
		try {
			const resolved = await resolveSourceLocation({
				originalPosition: {
					source: location.source,
					line: location.line ?? 1,
					column: location.column ?? 1,
				},
				property: sourceTarget?.property ?? null,
				effectIndex: sourceTarget?.effectIndex ?? null,
			});
			openGitSource({folder: locationType === 'folder', location: resolved});
		} catch (err) {
			showNotification((err as Error).message, 2000);
		}
	}, [location, locationType, sourceTarget]);

	const openWithCodingAgent = useCallback(
		async (codingAgentId: DefaultCodingAgent, codingAgentName: string) => {
			try {
				const response = await openInCodingAgent(
					codingAgentId,
					codingAgentId === 'copilot' ? null : contextForAgents,
				);
				if (!response.success) {
					showNotification(`Could not open ${codingAgentName}`, 2000);
				}
			} catch (err) {
				showNotification((err as Error).message, 2000);
			}
		},
		[contextForAgents],
	);
	const copyPath = useCallback(() => {
		if (!location?.source) {
			return;
		}

		copyText(location.source)
			.then(() => showNotification('Copied path', 1500))
			.catch((err: Error) => {
				showNotification(`Could not copy path: ${err.message}`, 2000);
			});
	}, [location]);
	const defaultAppName =
		defaultOpenInTarget === 'git-source'
			? 'GitHub'
			: (defaultEditorName ?? 'default editor');
	const canOpenDefault = Boolean(
		location?.source && defaultOpenInTarget !== null,
	);
	const onOpenDefault: React.MouseEventHandler<HTMLButtonElement> = useCallback(
		(event) => {
			event.stopPropagation();
			if (defaultOpenInTarget === 'git-source') {
				openInGitSource();
			} else if (defaultOpenInTarget === 'editor' && defaultEditorId) {
				openWithEditor(defaultEditorId).catch(() => undefined);
			}
		},
		[defaultEditorId, defaultOpenInTarget, openWithEditor, openInGitSource],
	);
	const menuItems = useMemo((): ComboboxValue[] => {
		const items = getOpenInMenuItems({
			canOpenDesktopApps: canConfigureApps,
			codingAgentInfo,
			editorDisabled: !location?.source || !canOpenInEditor,
			editorInfo,
			excludeCodingAgentId: null,
			excludeEditorId: menuTrigger === null ? defaultEditorId : null,
			excludeGitSource:
				menuTrigger === null && defaultOpenInTarget === 'git-source',
			fileManagerDisabled:
				!location?.source || previewServerState.type !== 'connected',
			folder: locationType === 'folder',
			gitSourceDisabled: !location?.source,
			onConfigureApps: configureDefaultApps,
			onCopyPath:
				locationType === 'folder' &&
				location?.source &&
				!window.remotion_isReadOnlyStudio
					? copyPath
					: undefined,
			onOpenInCodingAgent: (codingAgentId, codingAgentName) => {
				openWithCodingAgent(codingAgentId, codingAgentName).catch(
					() => undefined,
				);
			},
			onOpenInEditor: (editorId) => {
				openWithEditor(editorId).catch(() => undefined);
			},
			onOpenInFileExplorer: () => {
				if (!location?.source) {
					return;
				}

				openInFileExplorer({directory: location.source}).catch((err) => {
					showNotification(`Could not open file: ${err.message}`, 2000);
				});
			},
			onOpenInGitClient: (gitClientId) => {
				openInGitClient(gitClientId)
					.then((response) => {
						if (!response.success) {
							showNotification('Could not open Git client', 2000);
						}
					})
					.catch((err) => {
						showNotification(
							`Could not open Git client: ${(err as Error).message}`,
							2000,
						);
					});
			},
			onOpenInGitSource: () => {
				openInGitSource();
			},
			onOpenInTerminal: (terminalId) => {
				if (!location?.source || locationType !== 'folder') {
					return;
				}

				openInTerminal(terminalId, location.source)
					.then((response) => {
						if (!response.success) {
							showNotification('Could not open terminal', 2000);
						}
					})
					.catch((err) => {
						showNotification(
							`Could not open terminal: ${(err as Error).message}`,
							2000,
						);
					});
			},
		});

		return [
			...items,
			...(annotationName
				? getAnnotateWithChatGPTMenuItems({
						id: 'annotate-inspector-source',
						getTarget: () =>
							annotationTarget.current?.closest(
								'[aria-label="Inspector source location"]',
							) ?? null,
						initialComment: null,
						getMetadata: () => ({
							selection: annotationName,
							...(location?.source
								? {
										source:
											formatFileLocation({
												location,
												root: window.remotion_cwd,
											}) ?? location.source,
									}
								: {}),
						}),
					})
				: []),
		];
	}, [
		annotationName,
		codingAgentInfo,
		canConfigureApps,
		canOpenInEditor,
		configureDefaultApps,
		copyPath,
		defaultEditorId,
		defaultOpenInTarget,
		editorInfo,
		location,
		locationType,
		menuTrigger,
		openWithCodingAgent,
		openWithEditor,
		openInGitSource,
		previewServerState.type,
	]);
	const segments = useMemo((): SegmentedButtonSegment[] => {
		if (menuTrigger !== null) {
			return [
				{
					ariaLabel: menuTrigger.label,
					buttonId: null,
					disabled: !location?.source,
					idleColor: LIGHT_TEXT,
					leaveLeftSpace: true,
					onOpenChange: null,
					renderContent: (color) => (
						<>
							{label}
							{menuTrigger.renderIcon(color)}
						</>
					),
					segmentId: 'source-location',
					selectedId: null,
					style: label ? null : inspectorHeaderActionStyle,
					tooltipLabel: showTooltips
						? (formatFileLocation({location, root: window.remotion_cwd}) ??
							location?.source ??
							null)
						: null,
					type: 'menu',
					values: menuItems,
				},
			];
		}

		const result: SegmentedButtonSegment[] = [
			{
				ariaLabel: `Open in ${defaultAppName}`,
				buttonId: null,
				disabled: !canOpenDefault,
				idleColor: LIGHT_TEXT,
				onClick: onOpenDefault,
				onPointerDown: null,
				renderContent: () => (
					<>
						{label}
						{defaultOpenInTarget === 'git-source' ? (
							<GitHubIcon size={githubButtonIconSize} />
						) : (
							<EditorIcon
								editorId={defaultEditorId}
								size={editorButtonIconSize}
							/>
						)}
					</>
				),
				segmentId: 'default-editor',
				style: mainSegmentStyle,
				tooltipLabel: showTooltips ? `Open in ${defaultAppName}` : null,
				type: 'action',
			},
		];

		if (menuItems.length > 0) {
			result.push({
				ariaLabel: 'Open in...',
				buttonId: null,
				disabled: !location?.source && !contextForAgents,
				idleColor: LIGHT_TEXT,
				leaveLeftSpace: true,
				onOpenChange: null,
				renderContent: (color) => <CaretDown color={color} />,
				segmentId: 'another-app',
				selectedId: null,
				style: dropdownSegmentStyle,
				tooltipLabel: showTooltips ? 'Open in...' : null,
				type: 'menu',
				values: menuItems,
			});
		}

		return result;
	}, [
		canOpenDefault,
		contextForAgents,
		defaultAppName,
		defaultEditorId,
		defaultOpenInTarget,
		label,
		location,
		menuItems,
		menuTrigger,
		onOpenDefault,
		showTooltips,
	]);

	if (
		getBrowserStudioOperations() !== null ||
		(previewServerState.type !== 'connected' && defaultOpenInTarget === null) ||
		(menuTrigger !== null && menuItems.length === 0)
	) {
		return menuTrigger ? (label ?? null) : null;
	}

	return (
		<div ref={annotationTarget} style={{display: 'flex', minWidth: 0}}>
			<SegmentedButton
				segments={segments}
				style={menuTrigger && label ? labeledMenuStyle : null}
			/>
		</div>
	);
};
