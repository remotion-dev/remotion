import React, {
	forwardRef,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
} from 'react';
import {canPremountInHtmlInCanvas} from './can-premount-in-html-in-canvas.js';
import type {SequenceControls} from './CompositionManager.js';
import {DefaultPremountContext} from './DefaultPremountContext.js';
import {effectCanvasGeometries} from './effects/effect-canvas-geometries.js';
import type {EffectsProp, EffectsOutputSize} from './effects/effect-types.js';
import {runEffectChain} from './effects/run-effect-chain.js';
import {useEffectChainState} from './effects/use-effect-chain-state.js';
import {
	useMemoizedEffectDefinitions,
	useMemoizedEffects,
} from './effects/use-memoized-effects.js';
import {addSequenceStackTraces} from './enable-sequence-stack-traces.js';
import {Freeze} from './freeze.js';
import {
	HtmlInCanvasAncestorContext,
	type HtmlInCanvasPaintState,
} from './HtmlInCanvasAncestorContext.js';
import {HtmlInCanvasFallback} from './HtmlInCanvasFallback.js';
import type {
	InteractiveBaseProps,
	InteractiveCropProps,
} from './Interactive.js';
import {
	backgroundSchema,
	baseSchema,
	borderRadiusSchema,
	borderSchema,
	cropSchema,
	transformSchema,
	type InteractivitySchema,
} from './interactivity-schema.js';
import {resolveSequenceDuration} from './resolve-sequence-duration.js';
import {Sequence} from './Sequence.js';
import type {AbsoluteFillLayout} from './Sequence.js';
import {useCropStyle} from './use-crop-style.js';
import {useCurrentFrame} from './use-current-frame.js';
import {useDelayRender, useReportRenderError} from './use-delay-render.js';
import {useVideoEnabled} from './use-media-enabled.js';
import {usePremounting} from './use-premounting.js';
import {useRemotionEnvironment} from './use-remotion-environment.js';
import {withInteractivitySchema} from './with-interactivity-schema.js';

// IDL: https://github.com/WICG/html-in-canvas#idl-changes
// WebGPU's `drawElementImageToTexture` is omitted — `GPUQueue` is not in
// lib.dom.d.ts and would require pulling in `@webgpu/types`.
declare global {
	interface DrawElementImageOptions {
		preserveElementGeometry?: boolean;
	}

	interface WebGLCopyElementImageConfig {
		sx?: GLfloat;
		sy?: GLfloat;
		swidth?: GLfloat;
		sheight?: GLfloat;
		width?: GLsizei;
		height?: GLsizei;
	}

	interface UpdateElementGeometryOptions {
		preserveHitTestOrder?: boolean;
		clip?: DOMRectInit;
		canvasTransform?: DOMMatrixInit;
	}

	interface ElementImage {
		readonly width: number;
		readonly height: number;
		close(): void;
	}

	interface CanvasRenderingContext2D {
		drawElementImage(
			element: Element | ElementImage,
			dx: number,
			dy: number,
			options?: DrawElementImageOptions,
		): void;
		drawElementImage(
			element: Element | ElementImage,
			dx: number,
			dy: number,
			dwidth: number,
			dheight: number,
			options?: DrawElementImageOptions,
		): void;
		drawElementImage(
			element: Element | ElementImage,
			sx: number,
			sy: number,
			swidth: number,
			sheight: number,
			dx: number,
			dy: number,
			options?: DrawElementImageOptions,
		): void;
		drawElementImage(
			element: Element | ElementImage,
			sx: number,
			sy: number,
			swidth: number,
			sheight: number,
			dx: number,
			dy: number,
			dwidth: number,
			dheight: number,
			options?: DrawElementImageOptions,
		): void;
	}

	interface OffscreenCanvasRenderingContext2D {
		drawElementImage(
			element: Element | ElementImage,
			dx: number,
			dy: number,
			options?: DrawElementImageOptions,
		): void;
		drawElementImage(
			element: Element | ElementImage,
			dx: number,
			dy: number,
			dwidth: number,
			dheight: number,
			options?: DrawElementImageOptions,
		): void;
		drawElementImage(
			element: Element | ElementImage,
			sx: number,
			sy: number,
			swidth: number,
			sheight: number,
			dx: number,
			dy: number,
			options?: DrawElementImageOptions,
		): void;
		drawElementImage(
			element: Element | ElementImage,
			sx: number,
			sy: number,
			swidth: number,
			sheight: number,
			dx: number,
			dy: number,
			dwidth: number,
			dheight: number,
			options?: DrawElementImageOptions,
		): void;
	}

	// Augmenting the base interface applies to both WebGL1 and WebGL2.
	interface WebGLRenderingContextBase {
		texElementSubImage2D(
			target: GLenum,
			level: GLint,
			xoffset: GLint,
			yoffset: GLint,
			element: Element | ElementImage,
			config?: WebGLCopyElementImageConfig,
		): void;

		// Older Chromium builds expose texElementImage2D during the migration.
		texElementImage2D(
			target: GLenum,
			level: GLint,
			internalformat: GLint,
			format: GLenum,
			type: GLenum,
			element: Element | ElementImage,
		): void;
		texElementImage2D(
			target: GLenum,
			level: GLint,
			internalformat: GLint,
			width: GLsizei,
			height: GLsizei,
			format: GLenum,
			type: GLenum,
			element: Element | ElementImage,
		): void;
		texElementImage2D(
			target: GLenum,
			level: GLint,
			internalformat: GLint,
			sx: GLfloat,
			sy: GLfloat,
			swidth: GLfloat,
			sheight: GLfloat,
			format: GLenum,
			type: GLenum,
			element: Element | ElementImage,
		): void;
		texElementImage2D(
			target: GLenum,
			level: GLint,
			internalformat: GLint,
			sx: GLfloat,
			sy: GLfloat,
			swidth: GLfloat,
			sheight: GLfloat,
			width: GLsizei,
			height: GLsizei,
			format: GLenum,
			type: GLenum,
			element: Element | ElementImage,
		): void;
	}

	interface HTMLCanvasElementEventMap {
		paint: Event;
	}

	interface HTMLCanvasElement {
		content: string;
		layoutSubtree?: boolean;
		onpaint: ((this: HTMLCanvasElement, ev: Event) => unknown) | null;
		requestPaint?(): void;
		captureElementImage(element: Element): ElementImage;
		updateElementGeometry(
			element: Element | ElementImage,
			options?: UpdateElementGeometryOptions,
		): void;
		clearElementGeometry(element: Element | ElementImage): void;
		getElementTransform(element: Element): DOMMatrix;
	}

	interface OffscreenCanvas {
		updateElementGeometry(
			element: Element | ElementImage,
			options?: UpdateElementGeometryOptions,
		): void;
		clearElementGeometry(element: Element | ElementImage): void;
	}
}

export type HtmlInCanvasOnPaintParams = {
	/**
	 * The paint target. During rendering, its pixels are copied to the layout
	 * `<canvas>` after painting; during preview, it controls that canvas directly.
	 */
	readonly canvas: OffscreenCanvas;
	readonly element: HTMLDivElement;
	readonly elementImage: ElementImage;
	readonly pixelDensity: number;
};

// `transferControlToOffscreen()` may only be called once per canvas — a second
// call throws an `InvalidStateError`. The layout effect that needs the
// `OffscreenCanvas` can run more than once for the same canvas element: its
// dependencies (e.g. the paint callback) can change identity without the
// canvas remounting, and React StrictMode intentionally double-invokes
// effects. Cache the transferred `OffscreenCanvas` per canvas element so
// re-runs reuse it instead of throwing.
const transferredOffscreenCanvases = new WeakMap<
	HTMLCanvasElement,
	OffscreenCanvas
>();

const getTransferredOffscreenCanvas = (
	canvas: HTMLCanvasElement,
): OffscreenCanvas => {
	const existing = transferredOffscreenCanvases.get(canvas);
	if (existing) {
		return existing;
	}

	const offscreen = canvas.transferControlToOffscreen();
	transferredOffscreenCanvases.set(canvas, offscreen);
	return offscreen;
};

// Memoize the support check across the session — neither the platform
// capability nor the chrome://flags toggle can change between calls.
// SSR results are not cached so the check runs again once `document` exists.
let cachedSupport: boolean | null = null;

export const isHtmlInCanvasSupported = (): boolean => {
	if (cachedSupport !== null) {
		return cachedSupport;
	}

	if (typeof document === 'undefined') {
		return false;
	}

	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d');
	cachedSupport =
		typeof ctx?.drawElementImage === 'function' &&
		typeof canvas.requestPaint === 'function' &&
		typeof canvas.captureElementImage === 'function' &&
		'transferControlToOffscreen' in HTMLCanvasElement.prototype;
	return cachedSupport;
};

const MINIMUM_CHROME_VERSION_FOR_NESTED_HTML_IN_CANVAS = 157;

export const isHtmlInCanvasNestingSupported = (): boolean => {
	if (!isHtmlInCanvasSupported() || typeof navigator === 'undefined') {
		return false;
	}

	const chromeVersion = navigator.userAgent.match(
		/(?:Chrome|Chromium)\/(\d+)/,
	)?.[1];
	return (
		chromeVersion !== undefined &&
		Number(chromeVersion) >= MINIMUM_CHROME_VERSION_FOR_NESTED_HTML_IN_CANVAS
	);
};

/** Generic fallback for consumers that cannot inspect the current browser. */
export const HTML_IN_CANVAS_UNSUPPORTED_MESSAGE =
	'HTML in Canvas requires Chrome 149 or newer with Canvas Draw Element enabled at chrome://flags/#canvas-draw-element.';

export const getHtmlInCanvasUnsupportedMessage = (): string => {
	if (typeof document === 'undefined') {
		return `HTML in Canvas is unavailable because there is no browser document. ${HTML_IN_CANVAS_UNSUPPORTED_MESSAGE}`;
	}

	const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
	const chromiumVersion = userAgent.match(/(?:Chrome|Chromium)\/(\d+)/)?.[1];
	let browser = 'this browser';
	if (userAgent.includes('Edg/')) {
		browser = 'Microsoft Edge';
	} else if (userAgent.includes('Chromium/')) {
		browser = 'Chromium';
	} else if (chromiumVersion) {
		browser = 'Chrome';
	} else if (userAgent.includes('Firefox/')) {
		browser = 'Firefox';
	} else if (userAgent.includes('Safari/')) {
		browser = 'Safari';
	}

	if (chromiumVersion && Number(chromiumVersion) >= 149) {
		const flagUrl =
			browser === 'Microsoft Edge'
				? 'edge://flags/#canvas-draw-element'
				: 'chrome://flags/#canvas-draw-element';
		return `HTML in Canvas is unavailable. Enable Canvas Draw Element at ${flagUrl} and fully restart ${browser}.`;
	}

	if (chromiumVersion) {
		return `HTML in Canvas is not supported in ${browser} ${chromiumVersion}. Use a Chromium-based browser running version 149 or newer.`;
	}

	return `HTML in Canvas is not supported in ${browser}. Use Chrome 149 or newer.`;
};

export type HtmlInCanvasOnPaint = (
	params: HtmlInCanvasOnPaintParams,
) => void | Promise<void>;

export type HtmlInCanvasOnInitCleanup = () => void;

export type HtmlInCanvasOnInit = (
	params: HtmlInCanvasOnPaintParams,
) => HtmlInCanvasOnInitCleanup | Promise<HtmlInCanvasOnInitCleanup>;

export type HtmlInCanvasPixelDensity = number;

function assertHtmlInCanvasDimensions(width: unknown, height: unknown): void {
	if (typeof width !== 'number' || typeof height !== 'number') {
		throw new Error(
			`HtmlInCanvas: \`width\` and \`height\` must be numbers. Received width=${String(width)}, height=${String(height)}.`,
		);
	}

	if (!Number.isInteger(width) || width <= 0) {
		throw new Error(
			`HtmlInCanvas: \`width\` must be a positive integer. Received: ${String(width)}.`,
		);
	}

	if (!Number.isInteger(height) || height <= 0) {
		throw new Error(
			`HtmlInCanvas: \`height\` must be a positive integer. Received: ${String(height)}.`,
		);
	}
}

function resolveHtmlInCanvasPixelDensity(
	pixelDensity: HtmlInCanvasPixelDensity | undefined,
): number {
	if (pixelDensity === undefined) {
		return 1;
	}

	if (
		typeof pixelDensity !== 'number' ||
		!Number.isFinite(pixelDensity) ||
		pixelDensity <= 0
	) {
		throw new Error(
			`HtmlInCanvas: \`pixelDensity\` must be a positive finite number. Received: ${String(pixelDensity)}.`,
		);
	}

	return pixelDensity;
}

const isMissingPaintRecordError = (error: unknown): boolean => {
	return error instanceof DOMException && error.name === 'InvalidStateError';
};

const missingPaintRecordMessage =
	'HtmlInCanvas: Expected the element to be inside the viewport during rendering, but Chrome had no cached paint record for it.';

type HtmlInCanvasPaintTarget = HTMLCanvasElement | OffscreenCanvas;

const resizePaintTarget = ({
	target,
	width,
	height,
}: {
	target: HtmlInCanvasPaintTarget;
	width: number;
	height: number;
}) => {
	if (target.width !== width) {
		target.width = width;
	}

	if (target.height !== height) {
		target.height = height;
	}
};

const defaultOnPaint = ({
	canvas,
	elementImage,
}: Omit<HtmlInCanvasOnPaintParams, 'canvas'> & {
	readonly canvas: HtmlInCanvasPaintTarget;
}) => {
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Failed to acquire 2D context for <HtmlInCanvas> canvas');
	}

	ctx.reset();
	ctx.drawElementImage(elementImage, 0, 0);
};

/* eslint-disable react/require-default-props -- optional fields mirror `<Sequence>` / canvas hooks API */
export type HtmlInCanvasProps = Omit<InteractiveBaseProps, 'children'> &
	InteractiveCropProps &
	Omit<AbsoluteFillLayout, 'layout'> & {
		readonly durationInFrames?: number;
		readonly width: number;
		readonly height: number;
		readonly effects?: EffectsProp;
		readonly effectsOutputSize?: EffectsOutputSize;
		readonly children: React.ReactNode;
		readonly onPaint?: HtmlInCanvasOnPaint;
		readonly onInit?: HtmlInCanvasOnInit;
		readonly pixelDensity?: HtmlInCanvasPixelDensity;
		/** Transparent space on each side of the captured children, in CSS pixels. */
		readonly growBounds?: number;
		// captureElementImage() only accepts immediate children of the layout canvas.
		readonly _remotionInternalCanvasSiblings?: React.ReactNode;
		readonly _remotionInternalFallbackLabel?: string;
	};
/* eslint-enable react/require-default-props */

export const useHtmlInCanvasUnsupportedMessage = (): string | null => {
	const ancestorPaintState = useContext(HtmlInCanvasAncestorContext);
	if (!isHtmlInCanvasSupported()) {
		return getHtmlInCanvasUnsupportedMessage();
	}

	if (ancestorPaintState && !isHtmlInCanvasNestingSupported()) {
		return `Nested <HtmlInCanvas> components require Chrome ${MINIMUM_CHROME_VERSION_FOR_NESTED_HTML_IN_CANVAS} or newer with HTML-in-canvas enabled.`;
	}

	return null;
};

type HtmlInCanvasContentProps = {
	readonly outlineRef: React.RefObject<Element | null>;
	readonly growBounds: number;
	readonly width: number;
	readonly height: number;
	readonly effects: EffectsProp;
	readonly effectsOutputSize: EffectsOutputSize | null;
	readonly children: React.ReactNode;
	readonly canvasSiblings: React.ReactNode | null;
	readonly onPaint: HtmlInCanvasOnPaint | undefined;
	readonly onInit: HtmlInCanvasOnInit | undefined;
	readonly pixelDensity: HtmlInCanvasPixelDensity | undefined;
	readonly controls: SequenceControls | undefined;
	readonly style: React.CSSProperties | undefined;
};

const HtmlInCanvasContent = forwardRef<
	HTMLCanvasElement,
	HtmlInCanvasContentProps & {readonly renderFrame: number | null}
>(
	(
		{
			width,
			height,
			growBounds,
			effects,
			effectsOutputSize,
			children,
			canvasSiblings,
			onPaint,
			onInit,
			pixelDensity,
			controls,
			style,
			renderFrame,
			outlineRef,
		},
		ref,
	) => {
		const ancestorPaintState = useContext(HtmlInCanvasAncestorContext);
		const inheritedPremountInSeconds = useContext(DefaultPremountContext);
		const canPremount = useMemo(canPremountInHtmlInCanvas, []);
		if (ancestorPaintState && !isHtmlInCanvasNestingSupported()) {
			throw new Error(
				`Nested <HtmlInCanvas> components require Chrome ${MINIMUM_CHROME_VERSION_FOR_NESTED_HTML_IN_CANVAS} or newer with HTML-in-canvas enabled.`,
			);
		}

		const resolvedPixelDensity = resolveHtmlInCanvasPixelDensity(pixelDensity);
		const canvasWidth = Math.ceil(width * resolvedPixelDensity);
		const canvasHeight = Math.ceil(height * resolvedPixelDensity);
		const canvasSizeKey = `${canvasWidth}x${canvasHeight}@${resolvedPixelDensity}`;
		const committedCanvasSizeRef = useRef(canvasSizeKey);
		const {delayRender, continueRender, cancelRender} = useDelayRender();
		const reportRenderError = useReportRenderError();
		const {isClientSideRendering, isRendering} = useRemotionEnvironment();
		const canRetryMissingPaintRecord = !isRendering || isClientSideRendering;
		const usesDirectLayoutCanvas =
			onPaint === undefined && onInit === undefined;
		// Keep a nested drawable canvas separate from the bitmap captured by its
		// parent. Reusing it for both can crash Chromium during raster invalidation.
		const paintTargetMode =
			ancestorPaintState || !usesDirectLayoutCanvas ? 'copied' : 'direct';
		const customPreview =
			!ancestorPaintState && !isRendering && !usesDirectLayoutCanvas;
		const refOnOutput = paintTargetMode === 'copied' && !customPreview;

		if (!isHtmlInCanvasSupported()) {
			cancelRender(new Error(getHtmlInCanvasUnsupportedMessage()));
		}

		const canvas2dRef = useRef<HTMLCanvasElement | null>(null);
		const previewRef = useRef<HTMLDivElement>(null);
		const outputCanvasRef = useRef<HTMLCanvasElement | null>(null);
		const paintTargetRef = useRef<HtmlInCanvasPaintTarget | null>(null);
		const divRef = useRef<HTMLDivElement | null>(null);
		const paintState = useMemo<HtmlInCanvasPaintState>(() => {
			const state: HtmlInCanvasPaintState = {
				pendingChildren: 0,
				generation: 0,
				release: null,
				blockPaint: () => {
					state.pendingChildren++;
					state.generation++;
					if (state.release === null) {
						const handle = delayRender('waiting for nested HtmlInCanvas paint');
						const releaseAncestor = ancestorPaintState?.blockPaint();
						state.release = () => {
							continueRender(handle);
							releaseAncestor?.();
						};
					}

					let released = false;
					return () => {
						if (released) {
							return;
						}

						released = true;
						state.pendingChildren--;
						if (state.pendingChildren === 0) {
							// A child can finish asynchronously after our paint record was
							// taken. Keep capture blocked until we paint its finished pixels.
							canvas2dRef.current?.requestPaint?.();
						}
					};
				},
			};
			return state;
		}, [continueRender, delayRender, ancestorPaintState]);

		const setPublicCanvasRef = useCallback(
			(node: HTMLCanvasElement | null) => {
				if (refOnOutput) {
					outputCanvasRef.current = node;
				} else {
					canvas2dRef.current = node;
				}

				if (typeof ref === 'function') {
					ref(node);
				} else if (ref) {
					(ref as React.RefObject<HTMLCanvasElement | null>).current = node;
				}
			},
			[ref, refOnOutput],
		);

		const effectWidth = effectsOutputSize?.width;
		const effectHeight = effectsOutputSize?.height;
		const effectGeometry = useMemo(() => {
			if (
				growBounds === 0 &&
				(effectWidth ?? canvasWidth) * height ===
					(effectHeight ?? canvasHeight) * width
			) {
				return null;
			}

			// The requested resolution applies to the element. Process the padding at the same density.
			const textureWidth =
				effectWidth === undefined
					? canvasWidth
					: Math.ceil((effectWidth * width) / (width - 2 * growBounds));
			const textureHeight =
				effectHeight === undefined
					? canvasHeight
					: Math.ceil((effectHeight * height) / (height - 2 * growBounds));
			const x = (growBounds * textureWidth) / width;
			const y = (growBounds * textureHeight) / height;
			return {
				width: textureWidth,
				height: textureHeight,
				contentRect: {
					x,
					y,
					width: textureWidth - 2 * x,
					height: textureHeight - 2 * y,
				},
			};
		}, [
			canvasWidth,
			canvasHeight,
			width,
			height,
			growBounds,
			effectWidth,
			effectHeight,
		]);
		const chainState = useEffectChainState(effectsOutputSize, effectGeometry);

		useLayoutEffect(() => {
			const visibleCanvas =
				paintTargetMode === 'copied'
					? outputCanvasRef.current
					: canvas2dRef.current;
			// Measure the full styled wrapper in Studio. Only the output bitmap is a snapshot source.
			// The public preview ref must still expose the drawable for hit testing.
			outlineRef.current = customPreview ? previewRef.current : visibleCanvas;
			// Studio reads the outline node for UV handles and the bitmap for thumbnails.
			const targets = customPreview
				? [outlineRef.current, visibleCanvas]
				: [visibleCanvas];
			for (const target of targets) {
				if (target && effectGeometry)
					effectCanvasGeometries.set(target, effectGeometry);
			}

			return () => {
				outlineRef.current = null;
				for (const target of targets) {
					if (target) effectCanvasGeometries.delete(target);
				}
			};
		}, [effectGeometry, paintTargetMode, outlineRef, customPreview]);

		const memoizedEffects = useMemoizedEffects({
			effects,
			overrideId: controls?.overrideId ?? null,
			runtimeValues: controls?.runtimeValues ?? null,
			videoConfigValues: controls?.videoConfigValues ?? null,
		});

		// Refs so the paint handler always reads fresh values.
		const effectsRef = useRef(memoizedEffects);
		effectsRef.current = memoizedEffects;
		const onPaintRef = useRef(onPaint);
		onPaintRef.current = onPaint;
		const onInitRef = useRef(onInit);
		onInitRef.current = onInit;
		const initializedSizeRef = useRef<string | null>(null);
		const onInitCleanupRef = useRef<HtmlInCanvasOnInitCleanup | null>(null);
		const unmountedRef = useRef(false);
		const pendingPaintReleases = useRef(new Set<() => void>());
		const paintOwnerRef = useRef({reportRenderError, retired: false});
		const initializingOwnerRef = useRef<typeof paintOwnerRef.current | null>(
			null,
		);
		const effectScratchCanvasesRef = useRef<{
			source: HTMLCanvasElement;
			previousOutput: HTMLCanvasElement;
		} | null>(null);
		const resizeSnapshotRef = useRef<HTMLCanvasElement | null>(null);
		const previousBitmapPaddingRef = useRef(0);
		const paintingTargets = useRef(
			new WeakMap<
				HtmlInCanvasPaintTarget,
				{repaint: boolean; owner: typeof paintOwnerRef.current}
			>(),
		);

		useLayoutEffect(() => {
			const owner = {reportRenderError, retired: false};
			paintOwnerRef.current = owner;
			const paintReleases = pendingPaintReleases.current;
			const paintTargets = paintingTargets.current;
			return () => {
				owner.retired = true;
				if (initializingOwnerRef.current === owner) {
					initializingOwnerRef.current = null;
					initializedSizeRef.current = null;
				}

				for (const release of paintReleases) release();
				const target = paintTargetRef.current;
				if (target && paintTargets.get(target)?.owner === owner)
					paintTargets.delete(target);
			};
		}, [reportRenderError]);

		const onPaintCb = useCallback(async () => {
			const owner = paintOwnerRef.current;
			if (owner.retired || owner.reportRenderError !== reportRenderError)
				return;
			const isCurrentOwner = () =>
				paintOwnerRef.current === owner && !owner.retired;
			if (isRendering && paintState.pendingChildren > 0) {
				return;
			}

			const childrenGeneration = paintState.generation;
			const element = divRef.current;

			if (!element) {
				throw new Error('Canvas or scene element not found');
			}

			const paintTarget = paintTargetRef.current;
			if (!paintTarget) {
				throw new Error(
					'HtmlInCanvas: paint target is not ready because the canvas is remounting',
				);
			}

			const inProgress = paintingTargets.current.get(paintTarget);
			const serializePaint = isRendering || onInitRef.current !== undefined;
			if (serializePaint && inProgress) {
				// In particular, do not run onPaint while an earlier event is still
				// awaiting onInit (e.g. a WebGPU device).
				inProgress.repaint = true;
				return;
			}

			const painting = {repaint: false, owner};
			if (serializePaint) {
				paintingTargets.current.set(paintTarget, painting);
			}

			resizePaintTarget({
				target: paintTarget,
				width: canvasWidth,
				height: canvasHeight,
			});

			const releaseAncestor = isRendering
				? ancestorPaintState?.blockPaint()
				: null;
			let canReleasePaint = false;
			let handle: number | null = null;
			// Retain the allocating scope's continuation until this paint finishes
			// or its subtree is removed after a handled failure.
			const releasePaint = () => {
				if (handle !== null) {
					continueRender(handle);
					handle = null;
				}

				// Ancestor barriers belong to this paint too; retirement must not
				// leave its replacement waiting for an obsolete promise.
				releaseAncestor?.();
				pendingPaintReleases.current.delete(releasePaint);
			};

			try {
				const placeholderCanvas = canvas2dRef.current;
				if (!placeholderCanvas) {
					throw new Error('Canvas not found');
				}

				const outputCanvas = outputCanvasRef.current;
				handle = delayRender('onPaint');
				pendingPaintReleases.current.add(releasePaint);
				if (initializedSizeRef.current !== canvasSizeKey) {
					onInitCleanupRef.current?.();
					onInitCleanupRef.current = null;
					initializedSizeRef.current = null;
					const currentOnInit = onInitRef.current;
					if (!currentOnInit) {
						initializedSizeRef.current = canvasSizeKey;
					} else {
						// `onInit` may be async (e.g. WebGPU
						// `requestAdapter`/`requestDevice`). Do not reuse this capture for
						// `onPaint`: awaiting initialization can invalidate its paint context.
						let initImage: ElementImage;
						try {
							initImage = placeholderCanvas.captureElementImage(element);
						} catch (error) {
							if (
								isMissingPaintRecordError(error) &&
								canRetryMissingPaintRecord
							) {
								// The web renderer explicitly drives additional paint cycles, so a
								// transient missing record can be retried without failing the render.
								canReleasePaint = true;
								releasePaint();
								return;
							}

							if (isMissingPaintRecordError(error)) {
								throw new Error(missingPaintRecordMessage);
							}

							throw error;
						}

						initializedSizeRef.current = canvasSizeKey;
						try {
							if (paintTarget instanceof HTMLCanvasElement) {
								throw new Error(
									'HtmlInCanvas: onInit requires an OffscreenCanvas paint target',
								);
							}

							initializingOwnerRef.current = owner;
							const cleanup = await currentOnInit({
								canvas: paintTarget,
								element,
								elementImage: initImage,
								pixelDensity: resolvedPixelDensity,
							});
							if (typeof cleanup !== 'function') {
								throw new Error(
									'HtmlInCanvas: when `onInit` is provided, it must return a cleanup function, or a Promise that resolves to one.',
								);
							}

							if (
								!isCurrentOwner() ||
								unmountedRef.current ||
								paintTargetRef.current !== paintTarget ||
								committedCanvasSizeRef.current !== canvasSizeKey
							) {
								cleanup();
								if (
									initializingOwnerRef.current === owner &&
									paintTargetRef.current === paintTarget
								) {
									initializingOwnerRef.current = null;
									initializedSizeRef.current = null;
								}

								painting.repaint = true;
								releasePaint();
								return;
							}

							initializingOwnerRef.current = null;
							onInitCleanupRef.current = cleanup;
						} finally {
							initImage.close();
						}
					}
				}

				let elImage: ElementImage;
				try {
					elImage = placeholderCanvas.captureElementImage(element);
				} catch (error) {
					// `captureElementImage` throws `InvalidStateError` when the
					// element is outside the viewport (no cached paint record).
					// Skip this paint cycle — the canvas retains its last state.
					if (isMissingPaintRecordError(error) && canRetryMissingPaintRecord) {
						canReleasePaint = true;
						releasePaint();
						return;
					}

					if (isMissingPaintRecordError(error)) {
						throw new Error(missingPaintRecordMessage);
					}

					throw error;
				}

				let effectSourceCanvas: HTMLCanvasElement | null = null;
				try {
					const currentOnPaint = onPaintRef.current;
					if (currentOnPaint) {
						if (paintTarget instanceof HTMLCanvasElement) {
							throw new Error(
								'HtmlInCanvas: onPaint requires an OffscreenCanvas paint target',
							);
						}

						const paintResult = currentOnPaint({
							canvas: paintTarget,
							element,
							elementImage: elImage,
							pixelDensity: resolvedPixelDensity,
						});
						if (paintResult) {
							await paintResult;
						}

						if (
							!isCurrentOwner() ||
							committedCanvasSizeRef.current !== canvasSizeKey
						) {
							painting.repaint = true;
							releasePaint();
							return;
						}
					} else if (
						paintTarget instanceof HTMLCanvasElement &&
						effectsRef.current.some(
							(effect) => !(effect.params as {disabled?: boolean}).disabled,
						)
					) {
						// The element image can only be drawn into the visible layout
						// canvas, but effects finish asynchronously (e.g. while the
						// WebGPU device initializes). Move the unprocessed pixels to a
						// scratch canvas and restore the previous output within this task,
						// so the browser never presents the HTML without its effects.
						effectScratchCanvasesRef.current ??= {
							source: document.createElement('canvas'),
							previousOutput: document.createElement('canvas'),
						};
						const {source: effectSource, previousOutput} =
							effectScratchCanvasesRef.current;
						resizePaintTarget({
							target: effectSource,
							width: canvasWidth,
							height: canvasHeight,
						});
						resizePaintTarget({
							target: previousOutput,
							width: canvasWidth,
							height: canvasHeight,
						});
						const effectSourceCtx = effectSource.getContext('2d');
						const previousOutputCtx = previousOutput.getContext('2d');
						const paintTargetCtx = paintTarget.getContext('2d');
						if (!effectSourceCtx || !previousOutputCtx || !paintTargetCtx) {
							throw new Error(
								'Failed to acquire 2D context for <HtmlInCanvas> canvas',
							);
						}

						previousOutputCtx.reset();
						previousOutputCtx.drawImage(paintTarget, 0, 0);
						defaultOnPaint({
							canvas: paintTarget,
							element,
							elementImage: elImage,
							pixelDensity: resolvedPixelDensity,
						});
						effectSourceCtx.reset();
						effectSourceCtx.drawImage(paintTarget, 0, 0);
						paintTargetCtx.reset();
						paintTargetCtx.drawImage(previousOutput, 0, 0);
						effectSourceCanvas = effectSource;
					} else {
						defaultOnPaint({
							canvas: paintTarget,
							element,
							elementImage: elImage,
							pixelDensity: resolvedPixelDensity,
						});
					}

					// `null` once unmounted, e.g. when an async `onPaint` resolves late.
					const state = chainState.get(canvasWidth, canvasHeight);
					if (state) {
						await runEffectChain({
							state,
							source: effectSourceCanvas ?? paintTarget,
							effects: effectsRef.current,
							output: paintTarget,
							width: canvasWidth,
							height: canvasHeight,
						});
					}
				} finally {
					elImage.close();
				}

				if (!isCurrentOwner()) {
					releasePaint();
					return;
				}

				if (
					paintTargetMode === 'copied' &&
					paintTargetRef.current === paintTarget &&
					outputCanvas
				) {
					const ctx = outputCanvas.getContext('2d');
					if (!ctx) {
						throw new Error(
							'HtmlInCanvas: could not get layout canvas context',
						);
					}

					// A transferred OffscreenCanvas submits its pixels asynchronously.
					// Copy before releasing the render handle so capture sees this paint.
					// drawImage preserves the source for handlers that paint incrementally.
					ctx.reset();
					ctx.drawImage(paintTarget, 0, 0);
				}

				canReleasePaint = true;
				releasePaint();
			} catch (error) {
				if (
					!isCurrentOwner() ||
					unmountedRef.current ||
					paintTargetRef.current !== paintTarget
				) {
					releasePaint();
				} else {
					reportRenderError(error);
				}
			} finally {
				if (
					canReleasePaint &&
					isCurrentOwner() &&
					paintState.pendingChildren === 0 &&
					paintState.generation === childrenGeneration
				) {
					const {release} = paintState;
					paintState.release = null;
					release?.();
				}

				releaseAncestor?.();
				if (paintingTargets.current.get(paintTarget) === painting)
					paintingTargets.current.delete(paintTarget);
				if (
					isCurrentOwner() &&
					painting.repaint &&
					paintTargetRef.current === paintTarget
				) {
					canvas2dRef.current?.requestPaint?.();
				}
			}
		}, [
			canvasHeight,
			canvasWidth,
			canvasSizeKey,
			chainState,
			continueRender,
			reportRenderError,
			delayRender,
			resolvedPixelDensity,
			canRetryMissingPaintRecord,
			paintTargetMode,
			isRendering,
			paintState,
			ancestorPaintState,
		]);

		useLayoutEffect(() => {
			return () => {
				paintState.release?.();
				paintState.release = null;
			};
		}, [paintState]);

		// Non-nested default handlers paint directly on the layout canvas. Nested
		// canvases and custom handlers retain a transferred target because an
		// ElementImage can only be drawn into its associated canvas. Nested canvases
		// and custom handlers copy it to a separate visible canvas without waiting for
		// the transferred canvas to present.
		useLayoutEffect(() => {
			const placeholder = canvas2dRef.current;
			if (!placeholder) {
				throw new Error('Canvas not found');
			}

			placeholder.setAttribute('content', 'drawable');
			placeholder.layoutSubtree = true;
			divRef.current?.setAttribute('drawable', '');

			const paintTarget =
				paintTargetMode === 'direct'
					? placeholder
					: getTransferredOffscreenCanvas(placeholder);

			paintTargetRef.current = paintTarget;
			previousBitmapPaddingRef.current = 0;
			initializedSizeRef.current = null;
			unmountedRef.current = false;
			const paintReleases = pendingPaintReleases.current;

			return () => {
				paintTargetRef.current = null;
				initializedSizeRef.current = null;
				unmountedRef.current = true;
				for (const release of paintReleases) {
					release();
				}

				onInitCleanupRef.current?.();
				onInitCleanupRef.current = null;
			};
		}, [paintTargetMode]);

		useLayoutEffect(() => {
			committedCanvasSizeRef.current = canvasSizeKey;
			const paintTarget = paintTargetRef.current!;
			let snapshot: HTMLCanvasElement | null = null;
			if (
				paintTargetMode === 'direct' &&
				(paintTarget.width !== canvasWidth ||
					paintTarget.height !== canvasHeight)
			) {
				resizeSnapshotRef.current ??= document.createElement('canvas');
				snapshot = resizeSnapshotRef.current;
				resizePaintTarget({
					target: snapshot,
					width: paintTarget.width,
					height: paintTarget.height,
				});
				const context = snapshot.getContext('2d');
				if (!context) {
					throw new Error('Failed to acquire 2D context for canvas resize');
				}

				context.reset();
				context.drawImage(paintTarget, 0, 0);
			}

			resizePaintTarget({
				target: paintTarget,
				width: canvasWidth,
				height: canvasHeight,
			});
			const padding = growBounds * resolvedPixelDensity;
			if (snapshot) {
				const context = paintTarget.getContext('2d');
				if (!context) {
					throw new Error('Failed to acquire 2D context for canvas resize');
				}

				// Keep the previous frame aligned with the child while its new bounds paint.
				const previousPadding = previousBitmapPaddingRef.current;
				const scaleX =
					(canvasWidth - 2 * padding) / (snapshot.width - 2 * previousPadding);
				const scaleY =
					(canvasHeight - 2 * padding) /
					(snapshot.height - 2 * previousPadding);
				context.drawImage(
					snapshot,
					padding - previousPadding * scaleX,
					padding - previousPadding * scaleY,
					snapshot.width * scaleX,
					snapshot.height * scaleY,
				);
			}

			previousBitmapPaddingRef.current = padding;
		}, [
			canvasWidth,
			canvasHeight,
			canvasSizeKey,
			paintTargetMode,
			growBounds,
			resolvedPixelDensity,
		]);

		useLayoutEffect(() => {
			const placeholder = canvas2dRef.current!;
			placeholder.addEventListener('paint', onPaintCb);
			return () => {
				placeholder.removeEventListener('paint', onPaintCb);
			};
		}, [onPaintCb, paintTargetMode]);

		const onPaintChangedRef = useRef(false);
		useLayoutEffect(() => {
			if (!onPaintChangedRef.current) {
				onPaintChangedRef.current = true;
				return;
			}

			const canvas = canvas2dRef.current;
			if (!canvas) {
				return;
			}

			canvas.requestPaint?.();
		}, [onPaint, memoizedEffects]);

		useLayoutEffect(() => {
			const canvas = canvas2dRef.current;
			if (!canvas) {
				return;
			}

			// Block capture before the paint event begins, including updates that
			// keep the same canvas. onPaintCb holds its own handle through async work.
			const handle = delayRender('waiting for HtmlInCanvas paint');
			const releaseAncestor = isRendering
				? ancestorPaintState?.blockPaint()
				: null;
			const onPainted = () => {
				continueRender(handle);
				releaseAncestor?.();
			};

			canvas.addEventListener('paint', onPainted, {once: true});
			canvas.requestPaint?.();

			return () => {
				canvas.removeEventListener('paint', onPainted);
				onPainted();
			};
		}, [
			width,
			height,
			continueRender,
			delayRender,
			canvasWidth,
			canvasHeight,
			canvasSizeKey,
			paintTargetMode,
			renderFrame,
			isRendering,
			ancestorPaintState,
		]);

		const innerStyle = useMemo(() => {
			return {
				width,
				height,
			};
		}, [width, height]);

		const canvasStyle = useMemo(() => {
			return {
				width,
				height,
				...(style ?? {}),
			};
		}, [height, style, width]);

		// Apply positioning and transforms once. The drawable owns hit testing and
		// the forwarded ref, while the bitmap shares its grid cell.
		// Let the replaced elements determine an automatic dimension from their
		// content box. Transfer constraints across axes only if both are automatic.
		const intrinsic =
			!canvasStyle.aspectRatio ||
			String(canvasStyle.aspectRatio)
				.toLowerCase()
				.split(/\s+/)
				.includes('auto');
		const autoWidth = intrinsic && canvasStyle.width === 'auto';
		const autoHeight = intrinsic && canvasStyle.height === 'auto';
		// With both axes auto, a grid can stretch the wrapper to the
		// entire track. Flex items must remain eligible for cross-axis stretch.
		const alignedPreview = useRef<HTMLElement | null>(null);
		useLayoutEffect(() => {
			const wrapper = customPreview ? previewRef.current : null;
			const parent = wrapper?.parentElement;
			if (!wrapper || !parent) return;
			// React commits new styles before layout cleanup. Clear only fallback
			// axes that the latest render did not explicitly set.
			if (alignedPreview.current === wrapper && !canvasStyle.placeSelf) {
				if (!canvasStyle.alignSelf) wrapper.style.removeProperty('align-self');
				if (!canvasStyle.justifySelf)
					wrapper.style.removeProperty('justify-self');
			}

			alignedPreview.current = null;
			if (!autoWidth || !autoHeight) return;
			const layout = getComputedStyle(parent);
			if (!layout.display.endsWith('grid')) return;

			// Inline styles and stylesheets can resolve just one axis. Leave
			// that axis alone while keeping the other at its intrinsic size.
			const {alignSelf, justifySelf} = getComputedStyle(wrapper);
			if (alignSelf === 'auto' && layout.alignItems === 'normal') {
				wrapper.style.alignSelf = 'start';
			}

			if (justifySelf === 'auto' && layout.justifyItems === 'normal') {
				wrapper.style.justifySelf = 'start';
			}

			alignedPreview.current = wrapper;
		});
		const outOfFlow =
			canvasStyle.position === 'absolute' || canvasStyle.position === 'fixed';
		const blockDisplay =
			canvasStyle.display && !canvasStyle.display.startsWith('inline');
		const previewLayer: React.CSSProperties = {
			gridArea: '1 / 1',
			objectFit: 'inherit',
			objectPosition: 'inherit',
			// Preserve the drawable's logical dimensions even at high pixel density.
			// Clamp to the shared cell when CSS resizes the preview.
			width:
				autoWidth && autoHeight
					? canvasWidth
					: autoWidth
						? 'auto'
						: autoHeight
							? '100%'
							: width,
			height:
				autoWidth && !autoHeight
					? '100%'
					: canvasStyle.width === width && canvasStyle.height === height
						? height
						: 'auto',
			minWidth: '100%',
			maxWidth: '100%',
			minHeight: '100%',
			maxHeight: '100%',
		};
		const drawable = (
			<canvas
				key={paintTargetMode}
				ref={refOnOutput ? canvas2dRef : setPublicCanvasRef}
				data-remotion-preview-drawable={customPreview ? '' : undefined}
				style={
					customPreview
						? {
								...previewLayer,
								// The drawable can still have its default 300 × 150 backing
								// store before setup. Match the output's intrinsic ratio.
								aspectRatio:
									autoWidth || autoHeight
										? `${canvasWidth} / ${canvasHeight}`
										: undefined,
								filter: 'opacity(0)',
							}
						: paintTargetMode === 'copied'
							? {
									...canvasStyle,
									position: 'absolute',
									// Hide the source canvas while keeping its drawable children
									// visible to captureElementImage. opacity: 0 drops paint records.
									visibility: 'hidden',
									pointerEvents: 'none',
								}
							: canvasStyle
				}
			>
				<DefaultPremountContext.Provider
					value={canPremount ? inheritedPremountInSeconds : 0}
				>
					<div
						ref={divRef}
						style={
							paintTargetMode === 'copied' && !customPreview
								? {...innerStyle, visibility: 'visible'}
								: innerStyle
						}
					>
						{children}
					</div>
					{canvasSiblings}
				</DefaultPremountContext.Provider>
			</canvas>
		);
		const canvases = (
			<>
				{customPreview ? (
					// A drawable forms a stacking context even when the canvas is hidden.
					// Keep its native hit targets inside a single in-flow replaced element
					// so earlier positioned siblings stay above both preview layers.
					// The bitmap sizes the grid. Start the SVG at zero to avoid its
					// default 300 × 150 size, then fill the resolved cell.
					<svg
						width={0}
						height={0}
						style={{
							gridArea: '1 / 1',
							minWidth: '100%',
							minHeight: '100%',
							objectFit: 'inherit',
							objectPosition: 'inherit',
						}}
					>
						<foreignObject
							width="100%"
							height="100%"
							style={{objectFit: 'inherit', objectPosition: 'inherit'}}
						>
							{drawable}
						</foreignObject>
					</svg>
				) : (
					drawable
				)}
				{paintTargetMode === 'copied' ? (
					<canvas
						key="output"
						ref={refOnOutput ? setPublicCanvasRef : outputCanvasRef}
						width={canvasWidth}
						height={canvasHeight}
						style={
							customPreview
								? {...previewLayer, pointerEvents: 'none'}
								: canvasStyle
						}
					/>
				) : null}
			</>
		);
		return (
			<HtmlInCanvasAncestorContext.Provider value={paintState}>
				{customPreview ? (
					<div
						ref={previewRef}
						style={{
							...canvasStyle,
							// A block fills its parent by default. Use the intrinsic
							// canvas width when the replaced element would size itself.
							width:
								autoWidth && (outOfFlow || blockDisplay)
									? 'max-content'
									: canvasStyle.width,
							height:
								autoHeight && outOfFlow ? 'max-content' : canvasStyle.height,

							// Expose the natural content-box ratio for grid alignment,
							// flex minimums and percentage sizes that resolve to auto.
							aspectRatio: intrinsic
								? `auto ${canvasWidth} / ${canvasHeight}`
								: canvasStyle.aspectRatio,
							// Float the grid inside a formatting context so its row
							// baseline does not propagate to the inline block. The outer
							// edge supplies the canvas baseline without layout containment,
							// which would paint over earlier positioned siblings.
							overflow: 'clip',
							overflowClipMargin: 'content-box',
							display:
								canvasStyle.display === 'none'
									? 'none'
									: blockDisplay
										? 'flow-root'
										: 'inline-block',
						}}
					>
						<div
							style={{
								display: 'grid',
								float: 'left',
								width: '100%',
								height: '100%',
								gridTemplateColumns: '100%',
								gridTemplateRows: '100%',
							}}
						>
							{canvases}
						</div>
					</div>
				) : (
					canvases
				)}
			</HtmlInCanvasAncestorContext.Provider>
		);
	},
);

HtmlInCanvasContent.displayName = 'HtmlInCanvasContent';

// Subscribe to frame changes only while rendering. Preview keeps relying on
// the browser's paints and does not need a capture barrier on every frame.
const HtmlInCanvasContentForRendering = forwardRef<
	HTMLCanvasElement,
	HtmlInCanvasContentProps
>((props, ref) => {
	const frame = useCurrentFrame();
	return <HtmlInCanvasContent {...props} ref={ref} renderFrame={frame} />;
});

HtmlInCanvasContentForRendering.displayName = 'HtmlInCanvasContentForRendering';

const HtmlInCanvasInner = forwardRef<
	HTMLCanvasElement,
	HtmlInCanvasProps & {
		readonly controls: SequenceControls | undefined;
	}
>(
	(
		{
			width,
			height,
			effects = [],
			effectsOutputSize,
			children,
			onPaint,
			onInit,
			pixelDensity,
			growBounds,
			_remotionInternalCanvasSiblings,
			_remotionInternalFallbackLabel = 'Effects are not visible',
			controls,
			style,
			cropLeft,
			cropRight,
			cropTop,
			cropBottom,
			durationInFrames,
			premountFor,
			postmountFor,
			styleWhilePremounted,
			styleWhilePostmounted,
			name,
			...sequenceProps
		},
		ref,
	) => {
		const {isRendering} = useRemotionEnvironment();
		const videoEnabled = useVideoEnabled();
		const unsupportedMessage = useHtmlInCanvasUnsupportedMessage();
		const showFallback = !isRendering && unsupportedMessage !== null;
		const ancestorPaintState = useContext(HtmlInCanvasAncestorContext);
		const isNestedUnsupported = Boolean(
			ancestorPaintState && !isHtmlInCanvasNestingSupported(),
		);
		assertHtmlInCanvasDimensions(width, height);
		resolveHtmlInCanvasPixelDensity(pixelDensity);
		if (
			growBounds !== undefined &&
			(!Number.isFinite(growBounds) || growBounds < 0)
		) {
			throw new Error(
				`HtmlInCanvas: \`growBounds\` must be a non-negative finite number. Received: ${String(growBounds)}.`,
			);
		}

		const Content = isRendering
			? HtmlInCanvasContentForRendering
			: HtmlInCanvasContent;
		const memoizedEffectDefinitions = useMemoizedEffectDefinitions(effects);
		// Automatic discovery sees two canvases in a custom preview, even without padding.
		const needsCanvasOutline =
			growBounds !== undefined ||
			(!isRendering &&
				!ancestorPaintState &&
				(onInit !== undefined || onPaint !== undefined));
		const actualRef = useRef<Element | null>(null);
		const {
			effectivePremountFor,
			effectivePostmountFor,
			freezeFrame,
			isPremountingOrPostmounting,
			premountingActive,
			postmountingActive,
			premountingStyle,
		} = usePremounting({
			from: sequenceProps.from ?? 0,
			durationInFrames: resolveSequenceDuration({
				durationInFrames,
				playbackRate: sequenceProps.playbackRate,
				loop: sequenceProps.loop,
			}),
			premountFor: premountFor ?? null,
			postmountFor: postmountFor ?? null,
			style: style ?? null,
			styleWhilePremounted: styleWhilePremounted ?? null,
			styleWhilePostmounted: styleWhilePostmounted ?? null,
			hideWhilePremounted: 'opacity',
		});
		const croppedStyle = useCropStyle({
			cropLeft,
			cropRight,
			cropTop,
			cropBottom,
			style: premountingStyle,
			componentName: '<HtmlInCanvas />',
		});

		// Keep the padded layout mounted when an animated growBounds reaches zero.
		const padding = growBounds ?? 0;
		const paintWidth = width + padding * 2;
		const paintHeight = height + padding * 2;
		const content = (
			<Content
				ref={ref}
				outlineRef={actualRef}
				renderFrame={null}
				width={paintWidth}
				height={paintHeight}
				growBounds={padding}
				effects={effects}
				effectsOutputSize={effectsOutputSize ?? null}
				onPaint={onPaint}
				onInit={onInit}
				pixelDensity={pixelDensity}
				canvasSiblings={_remotionInternalCanvasSiblings ?? null}
				controls={controls}
				style={
					growBounds === undefined
						? (croppedStyle ?? undefined)
						: {
								position: 'absolute',
								left: 0,
								top: 0,
								transform: `translate(${-padding}px, ${-padding}px)`,
								width: `calc(100% + ${padding * 2}px)`,
								height: `calc(100% + ${padding * 2}px)`,
							}
				}
			>
				{growBounds === undefined ? (
					children
				) : (
					<div
						style={{
							position: 'relative',
							transform: `translate(${padding}px, ${padding}px)`,
							width,
							height,
						}}
					>
						{children}
					</div>
				)}
			</Content>
		);

		return (
			<Freeze
				frame={freezeFrame}
				active={isPremountingOrPostmounting}
				_remotionInternalIsPremounting={premountingActive}
			>
				<Sequence
					layout="none"
					durationInFrames={durationInFrames}
					name={name ?? '<HtmlInCanvas>'}
					documentationLink="https://www.remotion.dev/docs/remotion/html-in-canvas"
					controls={controls}
					_remotionInternalEffects={memoizedEffectDefinitions}
					{...sequenceProps}
					refForOutline={
						needsCanvasOutline && videoEnabled && !showFallback
							? actualRef
							: null
					}
					_remotionInternalPremountDisplay={effectivePremountFor || null}
					_remotionInternalPostmountDisplay={effectivePostmountFor || null}
					_remotionInternalIsPremounting={premountingActive}
					_remotionInternalIsPostmounting={postmountingActive}
				>
					{!videoEnabled ? (
						// Audio-only frame: keep the children mounted for their audio, but
						// skip the canvas paint and effect chain.
						<DefaultPremountContext.Provider value={0}>
							{children}
						</DefaultPremountContext.Provider>
					) : showFallback ? (
						<HtmlInCanvasFallback
							style={{width, height, ...croppedStyle}}
							title={
								isNestedUnsupported
									? 'Nested HTML-in-canvas is unavailable'
									: 'HTML-in-canvas is not available'
							}
							label={_remotionInternalFallbackLabel}
						>
							<DefaultPremountContext.Provider value={0}>
								<div style={{width, height}}>{children}</div>
							</DefaultPremountContext.Provider>
						</HtmlInCanvasFallback>
					) : growBounds === undefined ? (
						content
					) : (
						<div
							style={{
								width,
								height,
								...croppedStyle,
								display:
									!croppedStyle?.display || croppedStyle.display === 'inline'
										? 'inline-block'
										: croppedStyle.display,
							}}
						>
							<div
								style={{
									position: 'relative',
									width: '100%',
									height: '100%',
									aspectRatio: `${width} / ${height}`,
								}}
							>
								{content}
							</div>
						</div>
					)}
				</Sequence>
			</Freeze>
		);
	},
);

HtmlInCanvasInner.displayName = 'HtmlInCanvas';

export const htmlInCanvasSchema = {
	...baseSchema,
	pixelDensity: {
		type: 'number',
		min: 1,
		max: 3,
		step: 0.1,
		default: 1,
		description: 'Pixel density',
		hiddenFromList: false,
	},
	growBounds: {
		type: 'number',
		min: 0,
		step: 1,
		default: 0,
		description: 'Grow bounds',
		hiddenFromList: false,
		keyframable: false,
	},
	...transformSchema,
	...backgroundSchema,
	...borderSchema,
	...borderRadiusSchema,
	...cropSchema,
} as const satisfies InteractivitySchema;

const HtmlInCanvasWrapped = withInteractivitySchema({
	Component: HtmlInCanvasInner,
	componentName: '<HtmlInCanvas>',
	componentIdentity: 'dev.remotion.remotion.HtmlInCanvas',
	schema: htmlInCanvasSchema,
	supportsEffects: true,
});

export const HtmlInCanvas = Object.assign(HtmlInCanvasWrapped, {
	isSupported: isHtmlInCanvasSupported,
	isNestingSupported: isHtmlInCanvasNestingSupported,
}) as React.ForwardRefExoticComponent<
	HtmlInCanvasProps & React.RefAttributes<HTMLCanvasElement>
> & {
	readonly isSupported: typeof isHtmlInCanvasSupported;
	readonly isNestingSupported: typeof isHtmlInCanvasNestingSupported;
};

HtmlInCanvas.displayName = 'HtmlInCanvas';

addSequenceStackTraces(HtmlInCanvas);
