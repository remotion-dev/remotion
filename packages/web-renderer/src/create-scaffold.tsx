import {
	createRef,
	useLayoutEffect,
	useEffect,
	useState,
	type ComponentType,
	type ReactNode,
} from 'react';
import {flushSync} from 'react-dom';
import ReactDOM, {type Root, type RootOptions} from 'react-dom/client';
import type {PreferredEffectBackend} from 'remotion';
import type {Codec, DelayRenderScope, LogLevel, TRenderAsset} from 'remotion';
import {Internals} from 'remotion';
import type {$ZodObject} from 'zod/v4/core';
import type {HtmlInCanvasContext} from './html-in-canvas';
import {
	containsLayoutSubtreeCanvas,
	setupHtmlInCanvas,
	teardownHtmlInCanvas,
} from './html-in-canvas';
import type {TimeUpdaterRef} from './update-time';
import {UpdateTime} from './update-time';

export type WebRenderScope = DelayRenderScope & {
	afterCommit: ((done: () => void) => void) | null;
	errorHolder: ErrorHolder | null;
};

// Schedule a sibling update in the same root as the composition. A timer can
// otherwise capture the previous frame after setState() and continueRender().
const CommitObserver = ({scope}: {readonly scope: WebRenderScope}) => {
	const [notify, setNotify] = useState<(() => void) | null>(null);
	useLayoutEffect(() => {
		scope.afterCommit = (done) => setNotify(() => done);
		return () => {
			scope.afterCommit = null;
			// An uncaught render error can unmount the observer before it commits.
			scope.remotion_onRenderReady?.();
		};
	}, [scope]);

	useEffect(() => {
		// Effects in the composition can still acquire a hold or cancel this frame.
		if (notify) queueMicrotask(notify);
	}, [notify]);
	return null;
};

export type ErrorHolder = {
	error: Error | null;
};

// React 19 currently reports this wrapper message through onUncaughtError()
// for some uncaught render failures. This string is not part of a public API,
// so keep this list in sync when upgrading React.
const GENERIC_REACT_RENDER_ERROR_MESSAGES = new Set([
	'Error thrown during rendering',
]);

const isMessageLikeObject = (
	err: unknown,
): err is {
	message: string;
} => {
	return (
		typeof err === 'object' &&
		err !== null &&
		'message' in err &&
		typeof err.message === 'string'
	);
};

const unknownErrorToMessage = (err: unknown): string => {
	if (typeof err === 'string') {
		return err;
	}

	if (isMessageLikeObject(err)) {
		return err.message;
	}

	try {
		const serialized = JSON.stringify(err);
		if (serialized) {
			return serialized;
		}
	} catch {
		// ignore
	}

	return String(err);
};

const setErrorCause = (error: Error, cause: unknown) => {
	try {
		Object.defineProperty(error, 'cause', {
			value: cause,
			enumerable: false,
			configurable: true,
			writable: true,
		});
	} catch {
		// ignore
	}
};

const appendComponentStack = (
	error: Error,
	componentStack: string | undefined,
): Error => {
	if (!componentStack?.trim()) {
		return error;
	}

	const normalizedComponentStack = componentStack.trim();
	const stack = error.stack ?? `${error.name}: ${error.message}`;
	if (stack.includes(normalizedComponentStack)) {
		return error;
	}

	const errorTitle = `${error.name}: ${error.message}`;
	const stackWithoutTitle = stack.startsWith(errorTitle)
		? stack.slice(errorTitle.length).trimStart()
		: stack;
	const stackBody =
		stackWithoutTitle.length > 0 ? `\n${stackWithoutTitle}` : '';
	error.stack = `${errorTitle}\nFor the likely root cause, see "React component stack:" after the JavaScript stack trace below.${stackBody}\nReact component stack:\n${normalizedComponentStack}`;
	return error;
};

const normalizeUncaughtReactError = (
	err: unknown,
	componentStack: string | undefined,
): Error => {
	if (err instanceof Error) {
		const {cause} = err;
		const shouldUnwrapCause =
			cause instanceof Error &&
			GENERIC_REACT_RENDER_ERROR_MESSAGES.has(err.message);

		// Only unwrap known generic wrappers so intentional custom wrappers can
		// still bubble up unchanged.
		const errorToThrow = shouldUnwrapCause ? cause : err;
		return appendComponentStack(errorToThrow, componentStack);
	}

	const normalized = new Error(unknownErrorToMessage(err));
	setErrorCause(normalized, err);
	return appendComponentStack(normalized, componentStack);
};

// Development tooling can retain an unmounted React root. Keep its callback
// outside the scaffold's scope so it owns no resolved props or component.
const createUncaughtErrorHandler = (
	errorHolder: ErrorHolder,
): NonNullable<RootOptions['onUncaughtError']> => {
	return (err, errorInfo) => {
		errorHolder.error = normalizeUncaughtReactError(
			err,
			errorInfo?.componentStack,
		);
	};
};

// React's development component stacks can retain the synchronous render
// callback after unmount. Clear the only tree reference that callback owns.
const renderScaffold = (root: Root, treeHolder: {current: ReactNode}): void => {
	try {
		flushSync(() => root.render(treeHolder.current));
	} finally {
		treeHolder.current = null;
	}
};

export function checkForError(errorHolder: ErrorHolder): void {
	if (errorHolder.error) {
		throw errorHolder.error;
	}
}

export function createScaffold<Props extends Record<string, unknown>>({
	width,
	height,
	delayRenderTimeoutInMilliseconds,
	logLevel,
	resolvedProps,
	id,
	mediaCacheSizeInBytes,
	preferredEffectBackend,
	durationInFrames,
	fps,
	initialFrame,
	schema,
	Component,
	audioEnabled,
	videoEnabled,
	defaultCodec,
	defaultOutName,
	useHtmlInCanvas,
	pixelDensity,
	sampleRate,
	frameRange,
	isSparseFrameRender,
}: {
	width: number;
	height: number;
	delayRenderTimeoutInMilliseconds: number;
	logLevel: LogLevel;
	resolvedProps: Record<string, unknown>;
	id: string;
	mediaCacheSizeInBytes: number | null;
	preferredEffectBackend: PreferredEffectBackend;
	initialFrame: number;
	durationInFrames: number;
	fps: number;
	schema: $ZodObject | null;
	Component: ComponentType<Props>;
	audioEnabled: boolean;
	videoEnabled: boolean;
	defaultCodec: Codec | null;
	defaultOutName: string | null;
	useHtmlInCanvas: boolean;
	pixelDensity: number;
	sampleRate: number | null;
	frameRange: readonly [number, number] | null;
	isSparseFrameRender: boolean;
}): {
	delayRenderScope: WebRenderScope;
	div: HTMLDivElement;
	timeUpdater: React.RefObject<TimeUpdaterRef | null>;
	collectAssets: () => TRenderAsset[];
	errorHolder: ErrorHolder;
	htmlInCanvasContext: HtmlInCanvasContext | null;
	[Symbol.dispose]: () => void;
} {
	if (!ReactDOM.createRoot) {
		throw new Error('@remotion/web-renderer requires React 18 or higher');
	}

	const wrapper = document.createElement('div');
	wrapper.style.position = 'fixed';
	wrapper.style.inset = '0';
	wrapper.style.overflow = 'hidden';
	wrapper.style.visibility = 'hidden';
	// A filter keeps visible layout subtrees transparent on screen without
	// suppressing the paint records that CSS opacity:0 would remove.
	wrapper.style.filter = 'opacity(0)';
	wrapper.style.pointerEvents = 'none';
	wrapper.style.zIndex = '-9999';

	const div = document.createElement('div');
	div.dataset.remotionScaffold = '';

	div.style.position = 'absolute';
	div.style.top = '0';
	div.style.left = '0';
	div.style.display = 'flex';
	div.style.flexDirection = 'column';
	div.style.backgroundColor = 'transparent';
	div.style.width = `${width}px`;
	div.style.height = `${height}px`;

	const scaffoldClassName = `remotion-scaffold-${Math.random().toString(36).substring(2, 15)}`;
	div.className = scaffoldClassName;

	const cleanupCSS = Internals.CSSUtils.injectRenderCSS(
		Internals.CSSUtils.makeDefaultPreviewCSS(`.${scaffoldClassName}`, 'white'),
		logLevel,
	);

	wrapper.appendChild(div);
	document.body.appendChild(wrapper);

	const htmlInCanvasContext = useHtmlInCanvas
		? setupHtmlInCanvas({wrapper, div, width, height, pixelDensity})
		: null;
	const updateFallbackVisibility = () => {
		// Chromium does not create paint records for a visibility:hidden subtree.
		// Only expose the composition root when the DOM-composer fallback contains
		// an <HtmlInCanvas>; keeping other scaffolds hidden avoids affecting canvas
		// paint scheduling in compositions such as <ThreeCanvas>.
		const visibility = containsLayoutSubtreeCanvas(div) ? 'visible' : '';
		if (div.style.visibility !== visibility) {
			div.style.visibility = visibility;
		}
	};

	const updateScaffold = () => {
		if (htmlInCanvasContext) {
			// Chromium can crash while compositing a hidden backface under an
			// effect inside a drawable canvas, before drawElementImage() runs.
			// Check after DOM updates, including while waiting for delayRender() (#14137).
			const {layoutCanvas} = htmlInCanvasContext;
			for (const node of div.querySelectorAll('*')) {
				if (getComputedStyle(node).backfaceVisibility === 'hidden') {
					if (div.parentElement === layoutCanvas) {
						wrapper.moveBefore(div, layoutCanvas);
					}

					updateFallbackVisibility();

					return;
				}
			}

			if (div.parentElement !== layoutCanvas) {
				div.style.visibility = '';
				layoutCanvas.moveBefore(div, null);
			}

			return;
		}

		updateFallbackVisibility();
	};

	// The DOM composer temporarily rewrites transforms for each element.
	// Coalesce those mutations before paint instead of scanning the entire tree
	// after each individual measurement. Outside compose (including delayRender)
	// keep checking immediately after each mutation batch.
	let composing = false;
	let pendingCheck: number | null = null;
	const scaffoldObserver = new MutationObserver((records) => {
		if (
			!composing ||
			records.some((record) => record.attributeName !== 'style')
		) {
			updateScaffold();
			return;
		}

		if (pendingCheck === null) {
			pendingCheck = requestAnimationFrame(() => {
				pendingCheck = null;
				updateScaffold();
			});
		}
	});
	if (htmlInCanvasContext) {
		htmlInCanvasContext.beginDomComposition = () => {
			composing = true;
			return {
				[Symbol.dispose]() {
					composing = false;
					if (pendingCheck !== null) {
						cancelAnimationFrame(pendingCheck);
						pendingCheck = null;
						updateScaffold();
					}
				},
			};
		};
	}

	scaffoldObserver.observe(div, {
		childList: true,
		subtree: true,
		attributes: Boolean(htmlInCanvasContext),
	});

	const errorHolder: ErrorHolder = {error: null};

	const root = ReactDOM.createRoot(div, {
		onUncaughtError: createUncaughtErrorHandler(errorHolder),
	});

	const delayRenderScope: WebRenderScope = {
		afterCommit: null,
		errorHolder,
		remotion_renderReady: true,
		remotion_delayRenderTimeouts: {},
		remotion_puppeteerTimeout: delayRenderTimeoutInMilliseconds,
		remotion_attempt: 0,
		remotion_delayRenderHandles: [],
	};

	const timeUpdater = createRef<TimeUpdaterRef | null>();

	const assetCollector = createRef<{
		collectAssets: () => TRenderAsset[];
	}>();
	const renderResourceManager =
		Internals.makeRenderResourceManager(isSparseFrameRender);

	renderScaffold(root, {
		current: (
			<Internals.RenderResourceManagerContext.Provider
				value={{manager: renderResourceManager, frameRange}}
			>
				<Internals.PreferredEffectBackendContext.Provider
					value={Internals.validatePreferredEffectBackend(
						preferredEffectBackend,
					)}
				>
					<Internals.MaxMediaCacheSizeContext.Provider
						value={mediaCacheSizeInBytes}
					>
						<Internals.RemotionEnvironmentContext.Provider
							value={{
								isStudio: false,
								isRendering: true,
								isPlayer: false,
								isReadOnlyStudio: false,
								isClientSideRendering: true,
							}}
						>
							<Internals.DelayRenderContextType.Provider
								value={delayRenderScope}
							>
								<CommitObserver scope={delayRenderScope} />
								<Internals.CompositionManager.Provider
									value={{
										compositions: [
											{
												id,
												// @ts-expect-error
												component: Component,
												order: null,
												defaultProps: {},
												folderName: null,
												parentFolderName: null,
												schema: schema ?? null,
												calculateMetadata: null,
												durationInFrames,
												fps,
												height,
												width,
											},
										],
										canvasContent: {
											type: 'composition',
											compositionId: id,
										},
										currentAssetMetadata: null,
										currentCompositionMetadata: {
											props: resolvedProps,
											durationInFrames,
											fps,
											height,
											width,
											defaultCodec: defaultCodec ?? null,
											defaultOutName: defaultOutName ?? null,
											defaultVideoImageFormat: null,
											defaultPixelFormat: null,
											defaultProResProfile: null,
											defaultSampleRate: null,
										},
										folders: [],
									}}
								>
									<Internals.PixelDensityContext.Provider value={pixelDensity}>
										<Internals.RenderAssetManagerProvider
											collectAssets={assetCollector}
										>
											<UpdateTime
												audioEnabled={audioEnabled}
												sampleRate={sampleRate}
												videoEnabled={videoEnabled}
												logLevel={logLevel}
												compId={id}
												initialFrame={initialFrame}
												timeUpdater={timeUpdater}
											>
												<Internals.CanUseRemotionHooks.Provider value>
													{/**
													 * @ts-expect-error	*/}
													<Component {...resolvedProps} />
												</Internals.CanUseRemotionHooks.Provider>
											</UpdateTime>
										</Internals.RenderAssetManagerProvider>
									</Internals.PixelDensityContext.Provider>
								</Internals.CompositionManager.Provider>
							</Internals.DelayRenderContextType.Provider>
						</Internals.RemotionEnvironmentContext.Provider>
					</Internals.MaxMediaCacheSizeContext.Provider>
				</Internals.PreferredEffectBackendContext.Provider>
			</Internals.RenderResourceManagerContext.Provider>
		),
	});
	updateScaffold();

	return {
		delayRenderScope,
		div,
		errorHolder,
		htmlInCanvasContext,
		[Symbol.dispose]: () => {
			scaffoldObserver.disconnect();
			try {
				root.unmount();
			} finally {
				Internals.disposeDelayRenderScope(delayRenderScope);
				try {
					renderResourceManager.dispose();
				} finally {
					if (htmlInCanvasContext) {
						teardownHtmlInCanvas({htmlInCanvasContext, wrapper, div});
					}

					div.remove();
					wrapper.remove();
					cleanupCSS();
				}
			}
		},
		timeUpdater,
		collectAssets: () => {
			checkForError(errorHolder);
			if (!assetCollector.current) {
				throw new Error('The composition unmounted during frame capture.');
			}

			return assetCollector.current.collectAssets();
		},
	};
}
