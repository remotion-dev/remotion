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
} from '../helpers/colors';
import {useCompositionsWithoutPendingDeletions} from '../helpers/optimistic-composition-operations';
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
import {
	getCompositionDragData,
	isCompositionDragEvent,
} from './drop-handler-data';
import {Editor} from './Editor';
import {PanelContexts} from './EditorContexts';
import {MENU_TOOLBAR_HEIGHT} from './menu-toolbar-height';
import {
	TimelineRefsContext,
	createTimelineRefs,
	useTimelineRefs,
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
	const {activeId, dispatch, panels} = useContext(EditorPanelsContext);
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
		() => ({
			panelId: panel.instanceId,
			tabId: panel.selected?.tabId ?? null,
			canvasContent: panel.selected,
			setCanvasContent,
			active,
		}),
		[active, panel.instanceId, panel.selected, setCanvasContent],
	);

	return (
		<ActivePanelContext.Provider value={active}>
			<EditorPanelContext.Provider value={panel}>
				<CanvasRefsContext.Provider value={canvasRefs}>
					<TimelineRefsContext.Provider value={timelineRefs}>
						<PanelSidebarProvider
							width={!split ? null : (size?.width ?? 0)}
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
										<PanelSurface panelRef={ref}>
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
										</PanelSurface>
									</Internals.CompositionManagerProvider>
								</Internals.CompositionPortalContext.Provider>
							</Internals.StudioCanvasContext.Provider>
						</PanelSidebarProvider>
					</TimelineRefsContext.Provider>
				</CanvasRefsContext.Provider>
			</EditorPanelContext.Provider>
		</ActivePanelContext.Provider>
	);
};

const PanelSurface: React.FC<{
	readonly panelRef: React.Ref<HTMLDivElement>;
	readonly children: React.ReactNode;
}> = ({panelRef, children}) => {
	const active = useContext(ActivePanelContext);
	const {panels, dispatch, draggedTab} = useContext(EditorPanelsContext);
	const panel = useContext(EditorPanelContext)!;
	const split = panels.length > 1;
	const {canvasRef} = useContext(CanvasRefsContext);
	const {timelineVerticalScroll} = useTimelineRefs();
	const compositions = useCompositionsWithoutPendingDeletions(
		useContext(Internals.CompositionManager),
	);
	const [dropTarget, setDropTarget] = useState<'split' | 'panel' | null>(null);
	const showingDropTarget = dropTarget !== null;

	useEffect(() => {
		if (!showingDropTarget) {
			return;
		}

		const controller = new AbortController();
		const options = {capture: true, signal: controller.signal};
		const clear = () => setDropTarget(null);
		window.addEventListener('dragend', clear, options);
		window.addEventListener('drop', clear, options);
		window.addEventListener('blur', clear, options);
		window.addEventListener(
			'remotion-browser-studio-pointerleave',
			clear,
			options,
		);
		return () => controller.abort();
	}, [showingDropTarget]);

	const isLayerTarget = (target: Node) =>
		canvasRef.current?.contains(target) ||
		timelineVerticalScroll.current?.contains(target);

	const getDropTarget = (event: React.DragEvent<HTMLDivElement>) => {
		const {target} = event;
		if (
			event.defaultPrevented ||
			!(target instanceof Node) ||
			!event.currentTarget.contains(target)
		) {
			return null;
		}

		const source = event.dataTransfer.types.includes(canvasTabDragMimeType)
			? draggedTab.current
			: null;
		if (
			!source &&
			(!isCompositionDragEvent(event.nativeEvent) || isLayerTarget(target))
		) {
			return null;
		}

		const bounds = event.currentTarget.getBoundingClientRect();
		const toolbar = event.clientY < bounds.top + MENU_TOOLBAR_HEIGHT;
		const splitRight =
			!split &&
			panel.selected !== null &&
			!toolbar &&
			event.clientX >= bounds.left + bounds.width / 2;
		if (
			source &&
			(toolbar || (split ? source.panelId === panel.id : !splitRight))
		) {
			return null;
		}

		return {
			source,
			splitRight,
			move:
				source !== null && !event.altKey && (split || panel.tabs.length > 1),
		};
	};

	const onDragOver = (event: React.DragEvent<HTMLDivElement>) => {
		const target = getDropTarget(event);
		if (!target) {
			setDropTarget(null);
			return;
		}

		event.preventDefault();
		event.dataTransfer.dropEffect = target.move ? 'move' : 'copy';
		setDropTarget(target.splitRight ? 'split' : 'panel');
	};

	const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
		const target = getDropTarget(event);
		setDropTarget(null);
		if (!target) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		let content = target.source?.content;
		if (!content) {
			const composition = getCompositionDragData(event.nativeEvent);
			if (
				!composition ||
				!compositions.some(({id}) => id === composition.compositionId)
			) {
				return;
			}

			content = {type: 'composition', compositionId: composition.compositionId};
		}

		if (target.source || target.splitRight) {
			dispatch({
				type: 'beside',
				panelId: target.source?.panelId ?? panel.id,
				content,
				move: target.move,
				index: null,
			});
			draggedTab.current = null;
		} else {
			dispatch({type: 'open', panelId: panel.id, content, index: null});
		}
	};

	const firstPanel = panels[0].id === panel.id;
	const focus = useCallback(() => {
		if (!active) {
			dispatch({type: 'focus', panelId: panel.id});
		}
	}, [active, dispatch, panel.id]);

	return (
		<div
			ref={panelRef}
			style={container}
			role="region"
			aria-label={!split ? 'Editor' : firstPanel ? 'Left panel' : 'Right panel'}
			data-active-panel={active}
			onPointerDownCapture={focus}
			onFocusCapture={focus}
			onDragEnter={onDragOver}
			onDragOver={onDragOver}
			onDragLeave={(event) => {
				const next = event.relatedTarget;
				if (
					!(next instanceof Node) ||
					!event.currentTarget.contains(next) ||
					(!draggedTab.current && isLayerTarget(next))
				) {
					setDropTarget(null);
				}
			}}
			onDrop={onDrop}
		>
			{children}
			{dropTarget === null ? null : (
				<div
					aria-hidden
					style={{
						pointerEvents: 'none',
						position: 'absolute',
						top: MENU_TOOLBAR_HEIGHT,
						bottom: 0,
						left: dropTarget === 'split' ? '50%' : 0,
						right: 0,
						zIndex: 5,
						border: BORDER_TIMELINE_DROP_BLUE,
						backgroundColor: TIMELINE_DROP_BLUE_ALPHA_12,
					}}
				/>
			)}
		</div>
	);
};
