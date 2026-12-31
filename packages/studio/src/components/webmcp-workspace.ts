import {
	normalizeHttpUrl,
	type StudioElementLibrary,
} from '@remotion/studio-shared';
import type {ContextType} from 'react';
import {flushSync} from 'react-dom';
import type {CanvasContent} from 'remotion';
import {Internals} from 'remotion';
import {getElementLibrary} from '../helpers/element-libraries';
import {getTabKey} from '../helpers/get-tab-key';
import type {EditorPanel, EditorPanelsContext} from '../state/editor-panels';
import type {useRevealBufferingHandle} from './buffering-diagnostics';
import type {RenderQueueActionsContext} from './RenderQueue/context';
import {
	getOutputForRenderJob,
	getRenderJobForOutput,
} from './RenderQueue/get-render-job-for-output';

type PanelState = {
	readonly compositions: readonly {id: string}[];
	readonly staticFiles: readonly {name: string}[];
	readonly elementLibraries: readonly StudioElementLibrary[];
	readonly renderQueueActions: ContextType<typeof RenderQueueActionsContext>;
	readonly revealBufferingHandle: ReturnType<typeof useRevealBufferingHandle>;
	readonly isPreviewReady: () => boolean;
	readonly inspectorVisible: boolean;
};

type Workspace = ContextType<typeof EditorPanelsContext>;
type Input = Record<string, unknown>;

type Tool = {
	readonly name: string;
	readonly title: string;
	readonly description: string;
	readonly inputSchema: {
		readonly type: 'object';
		readonly properties: Record<string, unknown>;
		readonly required?: string[];
		readonly additionalProperties: false;
	};
	readonly annotations: {readonly readOnlyHint: boolean};
	readonly execute: (input: Input) => Promise<object>;
};

export type ScopedTool<State> = Omit<Tool, 'execute'> & {
	readonly scope: 'studio' | 'panel' | 'source';
	readonly execute: (input: Input, state: State) => Promise<object>;
};

export type WebMcpModelContext = {
	registerTool: (
		tool: Tool,
		options: {readonly signal: AbortSignal},
	) => Promise<void>;
};

export const requireAssetPath = (
	assetPath: unknown,
	staticFiles: readonly {readonly name: string}[],
) => {
	if (typeof assetPath !== 'string' || assetPath.length === 0) {
		throw new Error('assetPath must be a non-empty path relative to public/.');
	}

	if (!staticFiles.some((file) => file.name === assetPath)) {
		throw new Error(`Asset ${assetPath} was not found in public/.`);
	}

	return assetPath;
};

export const serializeContent = (content: CanvasContent) => {
	switch (content.type) {
		case 'composition':
			return {type: content.type, compositionId: content.compositionId};
		case 'asset':
			return {type: content.type, assetPath: content.asset};
		case 'element-library':
			return {type: content.type, libraryUrl: content.libraryUrl};
		case 'elements':
		case 'settings':
		case 'new':
			return {type: content.type};
		case 'output':
			return {type: content.type, outputPath: content.path};
		case 'output-blob':
			return {
				type: content.type,
				displayName: content.displayName,
				width: content.width,
				height: content.height,
				sizeInBytes: content.sizeInBytes,
			};
		default:
			throw new Error('Unknown tab type.');
	}
};

const panelIdSchema = {
	type: 'string',
	minLength: 1,
	description:
		'The panel ID from get_workspace. Required when more than one panel is open.',
};

const tabIdSchema = {
	type: 'string',
	minLength: 1,
	description: 'The tab ID from get_workspace.',
};

export const getWebMcpTools = <State extends PanelState>({
	workspace,
	states,
	tools,
}: {
	workspace: React.RefObject<Workspace>;
	states: Map<string, State>;
	tools: ScopedTool<State>[];
}): Tool[] => {
	const getState = (panel: EditorPanel) => {
		const state = states.get(panel.instanceId);
		if (!state) {
			throw new Error('Panel is not ready. Call get_workspace and retry.');
		}

		return state;
	};

	const getPanel = (id: unknown) => {
		const {panels} = workspace.current;
		if (id === undefined && panels.length === 1) {
			return panels[0];
		}

		const panel = panels.find((candidate) => candidate.instanceId === id);
		if (!panel) {
			throw new Error('Supply a valid panelId from get_workspace.');
		}

		return panel;
	};

	const getTab = (id: unknown) => {
		for (const panel of workspace.current.panels) {
			const tab = panel.tabs.find((candidate) => candidate.tabId === id);
			if (tab) {
				return {panel, tab};
			}
		}

		throw new Error('Supply a valid tabId from get_workspace.');
	};

	const getWorkspace = () => {
		const {panels, activeId} = workspace.current;
		return {
			activePanelId: panels.find((panel) => panel.id === activeId)!.instanceId,
			panels: panels.map((panel) => {
				const state = states.get(panel.instanceId);
				return {
					id: panel.instanceId,
					activeTabId: panel.selected?.tabId ?? null,
					inspectorVisible: state?.inspectorVisible ?? false,
					previewReady: state?.isPreviewReady() ?? false,
					tabs: panel.tabs.map((tab) => ({
						id: tab.tabId,
						...serializeContent(tab),
						...(tab.type === 'output' || tab.type === 'output-blob'
							? {
									jobId:
										getRenderJobForOutput({
											jobs: state?.renderQueueActions.getJobs() ?? [],
											canvasContent: tab,
										})?.id ?? null,
								}
							: {}),
					})),
				};
			}),
		};
	};

	const navigate = (action: Parameters<Workspace['dispatch']>[0]) => {
		flushSync(() => workspace.current.dispatch(action));
		return Promise.resolve(getWorkspace());
	};

	const navigation: Tool[] = [
		{
			name: 'reveal_buffering_handle',
			title: 'Reveal buffering handle',
			description:
				'Pause, seek and reveal a recorded layer in its original panel. If that view is gone or has changed, supply a destination panelId to open the recorded composition there.',
			inputSchema: {
				type: 'object',
				properties: {
					eventId: {type: 'integer', minimum: 1},
					handleId: {type: 'integer', minimum: 1},
					panelId: {
						type: 'string',
						description: 'Explicit destination instead of the original view.',
					},
				},
				required: ['eventId', 'handleId'],
				additionalProperties: false,
			},
			annotations: {readOnlyHint: false},
			execute: async ({eventId, handleId, panelId}) => {
				const event = Internals.bufferingDiagnostics
					.getSnapshot()
					.events.find((item) => item.id === eventId);
				const handle = event?.handles.find((item) => item.id === handleId);
				if (!event || !handle) {
					throw new Error('This buffering record is no longer available.');
				}

				const panel =
					panelId === undefined
						? workspace.current.panels.find(
								(candidate) =>
									candidate.instanceId === event.panelId &&
									candidate.selected?.tabId === event.tabId,
							)
						: getPanel(panelId);
				if (!panel) {
					throw new Error(
						'The original view is unavailable. Supply a destination panelId from get_workspace.',
					);
				}

				const state = getState(panel);
				if (
					!state.compositions.some((item) => item.id === event.compositionId)
				) {
					throw new Error('The recorded composition is no longer available.');
				}

				if (
					panel.selected?.type === 'composition' &&
					panel.selected.compositionId === event.compositionId
				) {
					flushSync(() =>
						workspace.current.dispatch({type: 'focus', panelId: panel.id}),
					);
				}

				const revealed = await state.revealBufferingHandle(event.id, handle.id);
				return {
					...revealed,
					panelId: panel.instanceId,
					tabId: getPanel(panel.instanceId).selected?.tabId ?? null,
				};
			},
		},
		{
			name: 'get_workspace',
			title: 'Get Studio workspace',
			description:
				'List Studio panels from left to right, their open tabs, active tab IDs, inspector visibility and playback readiness. Use the returned IDs for panel and tab actions.',
			inputSchema: {
				type: 'object',
				properties: {},
				additionalProperties: false,
			},
			annotations: {readOnlyHint: true},
			execute: () => Promise.resolve(getWorkspace()),
		},
		{
			name: 'open_tab',
			title: 'Open Studio tab',
			description:
				'Open or select a composition, public asset, completed render output, Elements, element library, Settings or the New tab in the specified panel. Use compositionId, assetPath, jobId or libraryUrl for the corresponding type. Returns the updated workspace.',
			inputSchema: {
				type: 'object',
				properties: {
					panelId: panelIdSchema,
					type: {
						type: 'string',
						enum: [
							'composition',
							'asset',
							'output',
							'elements',
							'element-library',
							'settings',
							'new',
						],
					},
					compositionId: {
						type: 'string',
						description: 'The composition name from get_compositions.',
					},
					assetPath: {
						type: 'string',
						description: 'An exact path relative to public/.',
					},
					libraryUrl: {
						type: 'string',
						description: 'The URL of a library in Saved or Explore.',
					},
					jobId: {
						type: 'string',
						description:
							'A completed video or still job ID from get_render_jobs.',
					},
				},
				required: ['type'],
				additionalProperties: false,
			},
			annotations: {readOnlyHint: false},
			execute: ({
				panelId,
				type,
				compositionId,
				assetPath,
				jobId,
				libraryUrl,
			}) => {
				const panel = getPanel(panelId);
				const {
					compositions,
					staticFiles,
					renderQueueActions,
					elementLibraries,
				} = getState(panel);
				let content: CanvasContent;
				switch (type) {
					case 'composition': {
						const composition = compositions.find(
							(item) => item.id === compositionId,
						);
						if (!composition) {
							throw new Error(
								'Supply a valid compositionId from get_compositions.',
							);
						}

						content = {type, compositionId: composition.id};
						break;
					}

					case 'asset':
						content = {type, asset: requireAssetPath(assetPath, staticFiles)};
						break;
					case 'output': {
						const job = renderQueueActions
							.getJobs()
							.find((item) => item.id === jobId);
						const output = job && getOutputForRenderJob(job);
						if (!output) {
							throw new Error(
								'Supply a completed, available render jobId from get_render_jobs.',
							);
						}

						content = output;
						break;
					}

					case 'element-library': {
						const url = normalizeHttpUrl(libraryUrl);
						if (!url || !getElementLibrary(url, elementLibraries)) {
							throw new Error('Supply a libraryUrl from Saved or Explore.');
						}

						content = {type, libraryUrl: url};
						break;
					}

					case 'elements':
					case 'settings':
					case 'new':
						content = {type};
						break;
					default:
						throw new Error(
							'type must be composition, asset, output, elements, element-library, settings or new.',
						);
				}

				return navigate({
					type: 'open',
					panelId: panel.id,
					content,
					index: null,
				});
			},
		},
		{
			name: 'select_tab',
			title: 'Select Studio tab',
			description:
				'Activate an existing tab and its panel. Returns the updated workspace.',
			inputSchema: {
				type: 'object',
				properties: {tabId: tabIdSchema},
				required: ['tabId'],
				additionalProperties: false,
			},
			annotations: {readOnlyHint: false},
			execute: ({tabId}) => {
				const {panel, tab} = getTab(tabId);
				return navigate({
					type: 'activate',
					panelId: panel.id,
					tab,
				});
			},
		},
		{
			name: 'split_panel',
			title: 'Split Studio panel',
			description:
				'Copy the selected tab and its view into a new panel to its right. Studio supports two panels. Returns the updated workspace.',
			inputSchema: {
				type: 'object',
				properties: {panelId: panelIdSchema},
				additionalProperties: false,
			},
			annotations: {readOnlyHint: false},
			execute: ({panelId}: Input = {}) => {
				const panel = getPanel(panelId);
				if (workspace.current.panels.length >= 2) {
					throw new Error('Studio already has two panels.');
				}

				if (!panel.selected) {
					throw new Error('Open a tab before splitting the panel.');
				}

				return navigate({
					type: 'beside',
					panelId: panel.id,
					content: panel.selected,
					move: false,
					index: null,
				});
			},
		},
		{
			name: 'move_tab',
			title: 'Move Studio tab',
			description:
				'Pass index to reorder a tab in its panel without changing selection or focus. Pass toPanelId to move it to another panel. With one panel, omit both to move the tab to a new panel. Returns the updated workspace.',
			inputSchema: {
				type: 'object',
				properties: {
					tabId: tabIdSchema,
					toPanelId: {
						type: 'string',
						description: 'The destination panel ID from get_workspace.',
					},
					index: {
						type: 'integer',
						minimum: 0,
						description: 'The zero-based position in the final tab order.',
					},
				},
				required: ['tabId'],
				additionalProperties: false,
			},
			annotations: {readOnlyHint: false},
			execute: ({tabId, toPanelId, index}) => {
				const {panel, tab} = getTab(tabId);
				let dropIndex: number | null = null;
				if (index !== undefined) {
					const target = toPanelId === undefined ? panel : getPanel(toPanelId);
					const key = getTabKey(tab);
					const previous = target.tabs.findIndex((t) => getTabKey(t) === key);
					const max = target.tabs.length - (previous === -1 ? 0 : 1);
					if (
						typeof index !== 'number' ||
						!Number.isInteger(index) ||
						index < 0 ||
						index > max
					) {
						throw new Error(`index must be an integer from 0 to ${max}.`);
					}

					dropIndex = previous !== -1 && previous < index ? index + 1 : index;
					if (target === panel) {
						return navigate({
							type: 'reorder',
							panelId: panel.id,
							content: tab,
							index: dropIndex,
						});
					}
				} else if (
					workspace.current.panels.length === 1 &&
					toPanelId === undefined
				) {
					if (panel.tabs.length === 1) {
						throw new Error('Use split_panel to copy the only open tab.');
					}
				} else if (getPanel(toPanelId) === panel) {
					throw new Error('Supply index to reorder a tab in its own panel.');
				}

				return navigate({
					type: 'beside',
					panelId: panel.id,
					content: tab,
					move: true,
					index: dropIndex,
				});
			},
		},
		{
			name: 'close_tab',
			title: 'Close Studio tab',
			description:
				'Close a tab. Closing the last tab of a split panel also closes that panel. Returns the updated workspace.',
			inputSchema: {
				type: 'object',
				properties: {tabId: tabIdSchema},
				required: ['tabId'],
				additionalProperties: false,
			},
			annotations: {readOnlyHint: false},
			execute: ({tabId}) => {
				const {panel, tab} = getTab(tabId);
				return navigate({type: 'close', panelId: panel.id, content: tab});
			},
		},
		{
			name: 'close_panel',
			title: 'Close Studio panel',
			description:
				'Close one of two panels and its tabs. Returns the updated workspace.',
			inputSchema: {
				type: 'object',
				properties: {panelId: panelIdSchema},
				required: ['panelId'],
				additionalProperties: false,
			},
			annotations: {readOnlyHint: false},
			execute: ({panelId}) => {
				const panel = getPanel(panelId);
				if (workspace.current.panels.length === 1) {
					throw new Error('Cannot close the last Studio panel.');
				}

				return navigate({type: 'close-panel', panelId: panel.id});
			},
		},
	];

	return [
		...navigation,
		...tools.map(({scope, execute, ...tool}): Tool => {
			if (scope === 'studio') {
				return {
					...tool,
					execute: (input = {}) => {
						const {activeId, panels} = workspace.current;
						return execute(
							input,
							getState(panels.find((panel) => panel.id === activeId)!),
						);
					},
				};
			}

			return {
				...tool,
				inputSchema: {
					...tool.inputSchema,
					properties: {
						panelId: panelIdSchema,
						tabId: {
							...tabIdSchema,
							description:
								'The expected selected tab ID. Studio rejects a call if the tab has changed.',
						},
						...tool.inputSchema.properties,
					},
					...(scope === 'source'
						? {required: ['tabId', ...(tool.inputSchema.required ?? [])]}
						: {}),
				},
				execute: async (input = {}) => {
					const panel = getPanel(input.panelId);
					const tabId = panel.selected?.tabId ?? null;
					if (
						(scope === 'source' || input.tabId !== undefined) &&
						(tabId === null || tabId !== input.tabId)
					) {
						throw new Error(
							'The selected tab does not match tabId. Refresh get_workspace.',
						);
					}

					const result = await execute(input, getState(panel));
					return {panelId: panel.instanceId, tabId, ...result};
				},
			};
		}),
	];
};
