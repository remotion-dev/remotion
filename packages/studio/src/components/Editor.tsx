import {PlayerInternals} from '@remotion/player';
import React, {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useState,
} from 'react';
import {createPortal} from 'react-dom';
import {Internals} from 'remotion';
import {setErrorOverlayCanvas} from '../error-overlay/remotion-overlay';
import {useStudioConfigRevision} from '../helpers/client-id';
import {isSpecialTab} from '../helpers/is-special-tab';
import {getStudioCurrentScaleContext} from '../helpers/studio-fit-padding';
import {getStudioBufferStateDelayInMilliseconds} from '../helpers/studio-runtime-config';
import {
	drawRef,
	CanvasRefsContext,
	RefreshCanvasSizeContext,
} from '../state/canvas-ref';
import {CompositionListContext} from '../state/composition-list';
import {ActivePanelContext, EditorPanelContext} from '../state/editor-panels';
import {ScaleLockProvider} from '../state/scale-lock';
import {TimelineZoomContext} from '../state/timeline-zoom';
import {useZIndex} from '../state/z-index';
import {PublishActivePanel} from './ActivePanel';
import {CanvasCaptureDropHandler} from './CanvasCaptureDropHandler';
import {EditorContent} from './EditorContent';
import {ElementInstallRequestHandler} from './ElementInstallRequestHandler';
import {Modals} from './Modals';
import {RenderErrorContext} from './RenderErrorContext';
import {SequencePropsSubscriptionProvider} from './SequencePropsSubscriptionProvider';
import {TopPanel} from './TopPanel';

const RootCompositionLoader: React.FC<{
	readonly Root: React.FC;
}> = ({Root}) => {
	return (
		<>
			<Root />
			<CompositionListRenderMarker />
		</>
	);
};

const CompositionListRenderMarker: React.FC = () => {
	const {compositionListRenderedRef} = useContext(CompositionListContext);
	useLayoutEffect(() => {
		compositionListRenderedRef.current = true;

		return () => {
			compositionListRenderedRef.current = false;
		};
	}, [compositionListRenderedRef]);

	return null;
};

export const Editor: React.FC<{
	readonly Root: React.FC;
	readonly readOnlyStudio: boolean;
}> = ({Root, readOnlyStudio}) => {
	useStudioConfigRevision();
	const active = useContext(ActivePanelContext);
	const {getPortal} = useZIndex();
	const views = useContext(EditorPanelContext)?.views;
	const setFrameWithoutSeek = Internals.useTimelineSetFrameWithoutSeek();
	useLayoutEffect(() => {
		if (!views) {
			return;
		}

		const saved = Object.values(views.current);
		if (!saved.length) {
			return;
		}

		setFrameWithoutSeek((current) => ({
			...current,
			...Object.fromEntries(saved.map((view) => [view.videoId, view.frame])),
		}));
	}, [views, setFrameWithoutSeek]);
	const {canvasContent} = useContext(Internals.CompositionManager);
	const canvasRefs = useContext(CanvasRefsContext);
	const [drawElement, setDrawElement] = useState<HTMLDivElement | null>(null);
	const size = PlayerInternals.useElementSize(drawElement, {
		triggerOnWindowResize: false,
		shouldApplyCssTransforms: true,
	});

	const [canvasMounted, setCanvasMounted] = React.useState(false);

	const onMounted = useCallback(() => {
		setCanvasMounted(true);
	}, []);

	// Use a callback ref so the late-mounted canvas container triggers a render
	// and useElementSize() can observe it. See GitHub issue #8098.
	const setDrawRef = useCallback(
		(node: HTMLDivElement | null) => {
			canvasRefs.drawRef.current = node;
			setDrawElement(node);
		},
		[canvasRefs],
	);

	useLayoutEffect(() => {
		if (active) {
			drawRef.current = drawElement;
			setErrorOverlayCanvas(drawElement);
		}
	}, [active, drawElement]);

	const value = useMemo(() => {
		if (!size) {
			return null;
		}

		return getStudioCurrentScaleContext(size);
	}, [size]);

	const MemoRoot = useMemo(() => {
		return React.memo(Root);
	}, [Root]);

	const [renderError, setRenderError] = useState<Error | null>(null);

	const clearError = useCallback(() => {
		setRenderError(null);
	}, []);

	const compositionRenderErrorContextValue = useMemo(
		() => ({setError: setRenderError, clearError}),
		[clearError],
	);

	const renderErrorContextValue = useMemo(
		() => ({error: renderError}),
		[renderError],
	);

	return (
		<TimelineZoomContext>
			<SequencePropsSubscriptionProvider>
				<RefreshCanvasSizeContext.Provider value={size?.refresh ?? null}>
					<Internals.CurrentScaleContext.Provider value={value}>
						{active ? (
							<>
								<PublishActivePanel />
								<CanvasCaptureDropHandler readOnlyStudio={readOnlyStudio} />
							</>
						) : null}
						<ScaleLockProvider>
							<Internals.CompositionRenderErrorContext.Provider
								value={compositionRenderErrorContextValue}
							>
								{canvasMounted || isSpecialTab(canvasContent) ? (
									<RootCompositionLoader Root={MemoRoot} />
								) : null}
							</Internals.CompositionRenderErrorContext.Provider>
							<Internals.CanUseRemotionHooksProvider>
								<RenderErrorContext.Provider value={renderErrorContextValue}>
									<EditorContent>
										<TopPanel
											drawRef={setDrawRef}
											bufferStateDelayInMilliseconds={getStudioBufferStateDelayInMilliseconds()}
											onMounted={onMounted}
											readOnlyStudio={readOnlyStudio}
										/>
									</EditorContent>
								</RenderErrorContext.Provider>
							</Internals.CanUseRemotionHooksProvider>
						</ScaleLockProvider>
					</Internals.CurrentScaleContext.Provider>
				</RefreshCanvasSizeContext.Provider>
				{active ? (
					<>
						<ElementInstallRequestHandler />
						{createPortal(
							<Modals readOnlyStudio={readOnlyStudio} />,
							getPortal(),
						)}
					</>
				) : null}
			</SequencePropsSubscriptionProvider>
		</TimelineZoomContext>
	);
};
