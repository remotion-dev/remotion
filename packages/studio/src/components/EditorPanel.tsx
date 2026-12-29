import {PlayerInternals} from '@remotion/player';
import React, {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {AudioContextMode, CanvasContent} from 'remotion';
import {Internals} from 'remotion';
import {
	BORDER_TIMELINE_DROP_BLUE,
	TIMELINE_DROP_BLUE_ALPHA_12,
	TIMELINE_BACKGROUND_COLOR,
	WHITE,
} from '../helpers/colors';
import {isMac} from '../helpers/is-mac';
import {ResolveCompositionConfigInStudio} from '../ResolveCompositionConfigInStudio';
import {CanvasRefsContext, createCanvasRefs} from '../state/canvas-ref';
import {CompositionListProvider} from '../state/composition-list';
import {
	ActivePanelContext,
	canvasTabDragMimeType,
	EditorPanelContext,
	EditorPanelsContext,
	type EditorPanel as Panel,
} from '../state/editor-panels';
import {
	PanelSidebarProvider,
	type SidebarCollapsedState,
} from '../state/sidebar';
import {Editor} from './Editor';
import {PanelContexts} from './EditorContexts';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import {
	TimelineRefsContext,
	createTimelineRefs,
} from './Timeline/timeline-refs';

declare global {
	interface Window {
		remotion_audioContextMode: AudioContextMode | undefined;
	}
}

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	minHeight: 0,
	minWidth: 0,
	position: 'relative',
};

export const EditorPanel: React.FC<{
	readonly panel: Panel;
	readonly readOnlyStudio: boolean;
	readonly Root: React.FC;
}> = ({panel, readOnlyStudio, Root}) => {
	const {activeId, dispatch, panels, draggedTab} =
		useContext(EditorPanelsContext);
	const active = panel.id === activeId;
	const split = panels.length > 1;
	const [timelineRefs] = useState(createTimelineRefs);
	const [canvasRefs] = useState(createCanvasRefs);
	const [portal] = useState(Internals.createCompositionPortal);
	const editorProps = useContext(Internals.EditorPropsContext);
	const ref = useRef<HTMLDivElement>(null);
	const size = PlayerInternals.useElementSize(ref, {
		triggerOnWindowResize: true,
		shouldApplyCssTransforms: true,
	});
	const firstPanel = panels[0].id === panel.id;
	const [dropOperation, setDropOperation] = useState<'copy' | 'move' | null>(
		null,
	);
	useEffect(() => {
		if (!dropOperation) {
			return;
		}

		const clear = () => setDropOperation(null);
		window.addEventListener('dragend', clear);
		window.addEventListener('drop', clear);
		return () => {
			window.removeEventListener('dragend', clear);
			window.removeEventListener('drop', clear);
		};
	}, [dropOperation]);

	const focus = useCallback(() => {
		if (!active) {
			dispatch({type: 'focus', panelId: panel.id});
		}
	}, [active, dispatch, panel.id]);

	const setCanvasContent = useCallback(
		(content: React.SetStateAction<CanvasContent | null>) => {
			dispatch({type: 'select', panelId: panel.id, content});
		},
		[dispatch, panel.id],
	);
	const setInspector = useCallback(
		(state: React.SetStateAction<SidebarCollapsedState>) => {
			dispatch({type: 'inspector', panelId: panel.id, state});
		},
		[dispatch, panel.id],
	);
	const canvas = useMemo(
		() => ({canvasContent: panel.selected, setCanvasContent, active}),
		[active, panel.selected, setCanvasContent],
	);

	const onDragOver = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			const source = draggedTab.current;
			if (
				!source ||
				!event.dataTransfer.types.includes(canvasTabDragMimeType)
			) {
				return;
			}

			const bounds = event.currentTarget.getBoundingClientRect();
			if (
				event.clientY < bounds.top + MENU_TOOLBAR_HEIGHT ||
				(split
					? source.panelId === panel.id
					: event.clientX < bounds.left + bounds.width / 2)
			) {
				setDropOperation(null);
				return;
			}

			event.preventDefault();
			const operation =
				event.altKey || (!split && panel.tabs.length === 1) ? 'copy' : 'move';
			event.dataTransfer.dropEffect = operation;
			setDropOperation(operation);
		},
		[draggedTab, panel.id, panel.tabs.length, split],
	);

	const onDrop = useCallback(
		(event: React.DragEvent<HTMLDivElement>) => {
			const source = draggedTab.current;
			if (
				!source ||
				!dropOperation ||
				!event.dataTransfer.types.includes(canvasTabDragMimeType)
			) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			dispatch({
				type: 'beside',
				panelId: source.panelId,
				content: source.content,
				move: dropOperation === 'move',
				index: null,
			});
			draggedTab.current = null;
			setDropOperation(null);
		},
		[dispatch, draggedTab, dropOperation],
	);

	return (
		<div
			ref={ref}
			style={container}
			role="region"
			aria-label={
				split ? (firstPanel ? 'Left panel' : 'Right panel') : 'Editor'
			}
			data-active-panel={active}
			onPointerDownCapture={focus}
			onFocusCapture={focus}
			onDragOver={onDragOver}
			onDragLeave={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
					setDropOperation(null);
				}
			}}
			onDrop={onDrop}
			onDragEnd={() => setDropOperation(null)}
		>
			<ActivePanelContext.Provider value={active}>
				<EditorPanelContext.Provider value={panel}>
					<CanvasRefsContext.Provider value={canvasRefs}>
						<TimelineRefsContext.Provider value={timelineRefs}>
							<PanelSidebarProvider
								width={split ? (size?.width ?? 0) : null}
								inspector={panel.inspector}
								setInspector={setInspector}
							>
								<Internals.StudioCanvasContext.Provider value={canvas}>
									<Internals.CompositionPortalContext.Provider value={portal}>
										<Internals.CompositionManagerProvider
											onlyRenderComposition={null}
											currentCompositionMetadata={null}
											initialCompositions={[]}
											initialCanvasContent={null}
										>
											<Internals.RemotionRootContexts
												frameState={null}
												audioEnabled={window.remotion_audioEnabled}
												videoEnabled={window.remotion_videoEnabled}
												logLevel={window.remotion_logLevel ?? 'info'}
												numberOfAudioTags={window.remotion_numberOfAudioTags}
												audioLatencyHint={
													window.remotion_audioLatencyHint ?? 'playback'
												}
												previewSampleRate={window.remotion_previewSampleRate}
												audioContextMode={
													window.remotion_audioContextMode ??
													'suspend-when-idle'
												}
											>
												<Internals.EditorPropsContext.Provider
													value={editorProps}
												>
													<ResolveCompositionConfigInStudio>
														<PanelContexts>
															<CompositionListProvider>
																<Editor
																	readOnlyStudio={readOnlyStudio}
																	Root={Root}
																/>
															</CompositionListProvider>
														</PanelContexts>
													</ResolveCompositionConfigInStudio>
												</Internals.EditorPropsContext.Provider>
											</Internals.RemotionRootContexts>
										</Internals.CompositionManagerProvider>
									</Internals.CompositionPortalContext.Provider>
								</Internals.StudioCanvasContext.Provider>
							</PanelSidebarProvider>
						</TimelineRefsContext.Provider>
					</CanvasRefsContext.Provider>
				</EditorPanelContext.Provider>
			</ActivePanelContext.Provider>
			{dropOperation ? (
				<div
					aria-hidden
					style={{
						pointerEvents: 'none',
						position: 'absolute',
						top: MENU_TOOLBAR_HEIGHT,
						bottom: 0,
						left: split ? 0 : '50%',
						right: 0,
						zIndex: 5,
						border: BORDER_TIMELINE_DROP_BLUE,
						backgroundColor: TIMELINE_DROP_BLUE_ALPHA_12,
						display: 'flex',
						justifyContent: 'center',
						alignItems: 'flex-start',
					}}
				>
					<div
						className="css-reset"
						style={{
							marginTop: 12,
							backgroundColor: TIMELINE_BACKGROUND_COLOR,
							color: WHITE,
							borderRadius: 6,
							fontSize: 12,
							padding: '6px 10px',
						}}
					>
						{dropOperation === 'copy' ? 'Open in ' : 'Move to '}
						{!split ? 'new panel' : firstPanel ? 'left panel' : 'right panel'}
						{dropOperation === 'move' ? (
							<span
								style={{
									font: 'inherit',
									color: 'inherit',
									opacity: 0.65,
									marginLeft: 8,
								}}
							>
								{isMac ? '⌥' : 'Alt'} to copy
							</span>
						) : null}
					</div>
				</div>
			) : null}
		</div>
	);
};
