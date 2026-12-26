import type {LogLevel} from 'remotion';
import {Internals} from 'remotion';
import {compose} from './compose';
import {getCapturePlan} from './drawing/capture-plan';
import {needsSolidFillSurface, solidFillSurfaces} from './drawing/opacity';
import {scopeCollidingIds} from './drawing/scope-colliding-ids';
import type {HtmlInCanvasContext} from './html-in-canvas';
import {drawWithHtmlInCanvas} from './html-in-canvas';
import type {InternalState} from './internal-state';

const activeCaptureRoots = new Set<Element>();

export type HtmlInCanvasLayerOutcome =
	| {native: true}
	| {native: false; reason: string; shouldWarn: boolean; paintTimedOut?: true};

export const createLayer = async ({
	cssFilterSurface,
	element,
	scale,
	logLevel,
	internalState,
	onlyBackgroundClipText,
	cutout,
	transparent,
	htmlInCanvasContext,
	onHtmlInCanvasLayerOutcome,
	waitForPageResponsiveness,
	onlyRoot,
}: {
	cssFilterSurface: boolean;
	element: HTMLElement | SVGElement;
	scale: number;
	logLevel: LogLevel;
	internalState: InternalState;
	onlyBackgroundClipText: boolean;
	cutout: DOMRect;
	transparent: boolean;
	htmlInCanvasContext?: HtmlInCanvasContext | null;
	onHtmlInCanvasLayerOutcome?: (outcome: HtmlInCanvasLayerOutcome) => void;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	onlyRoot: boolean;
}) => {
	// Only scope colliding IDs at the top-level capture root so nested layers
	// inside compose() never treat an earlier sibling ID in the same composition
	// as an external collision (even when the top-level fast path found none).
	const isTopLevelCapture = !Array.from(activeCaptureRoots).some(
		(active) => active === element || active.contains(element),
	);
	using _captureRoot = isTopLevelCapture
		? (() => {
				activeCaptureRoots.add(element);
				return {
					[Symbol.dispose]: () => {
						activeCaptureRoots.delete(element);
					},
				};
			})()
		: null;
	using _scopedIds = isTopLevelCapture ? scopeCollidingIds(element) : null;
	const scaledWidth = Math.ceil(cutout.width * scale);
	const scaledHeight = Math.ceil(cutout.height * scale);
	const drawDom = async (state: InternalState) => {
		const canvas = new OffscreenCanvas(scaledWidth, scaledHeight);
		const willReadFrequently =
			!onlyBackgroundClipText && !onlyRoot && needsSolidFillSurface(element);
		const context = canvas.getContext('2d', {
			alpha: transparent,
			// WebKit rounds accelerated SVG filter colors differently from CSS paint.
			willReadFrequently: willReadFrequently || cssFilterSurface,
		});
		if (willReadFrequently) solidFillSurfaces.add(canvas);

		if (!context) {
			throw new Error('Could not get context');
		}

		// WebKit may retain alpha despite the context option. Initialize the opaque
		// backdrop explicitly; intermediate layers explicitly retain alpha.
		if (!transparent) {
			context.fillRect(0, 0, scaledWidth, scaledHeight);
		}

		using _composition = htmlInCanvasContext?.beginDomComposition?.();
		await compose({
			element,
			context,
			logLevel,
			parentRect: cutout,
			internalState: state,
			onlyBackgroundClipText,
			scale,
			waitForPageResponsiveness,
			onlyRoot,
		});

		return context;
	};

	if (
		onlyBackgroundClipText ||
		!(element instanceof HTMLElement) ||
		!htmlInCanvasContext ||
		!onHtmlInCanvasLayerOutcome
	) {
		// Await before returning so `using _scopedIds` stays active during compose.
		const layer = await drawDom(internalState);
		return layer;
	}

	const plan = getCapturePlan(element, scale, {
		type: 'layer',
		context: htmlInCanvasContext,
	});
	if (plan && !plan.retryNative) {
		if (plan.outcome) onHtmlInCanvasLayerOutcome(plan.outcome);
		const layer = await drawDom(internalState);
		return layer;
	}

	let fallback: OffscreenCanvasRenderingContext2D | null = null;
	// A content security policy can block the rounded tint image. Keep
	// the composed frame in case the native retry also fails. Scope the
	// signal to this layer and restore the scaffold before native paint.
	if (plan && !plan.overlay) {
		let failed = false;
		fallback = await drawDom({
			...internalState,
			onBackdropBlurFailure: () => {
				failed = true;
			},
		});
		if (!failed) {
			onHtmlInCanvasLayerOutcome(plan.outcome);
			return fallback;
		}

		internalState.rasterImageLoaderState.signal?.throwIfAborted();
	}

	try {
		const capture = () =>
			drawWithHtmlInCanvas({
				scale,
				htmlInCanvasContext,
				element,
				scaledWidth: cutout.width * scale,
				scaledHeight: cutout.height * scale,
				signal: internalState.rasterImageLoaderState.signal,
				transparent,
				timeoutInMilliseconds:
					internalState.rasterImageLoaderState.timeoutInMilliseconds,
			});
		let offCtx: OffscreenCanvasRenderingContext2D | undefined;
		if (plan?.overlay) {
			using blur = plan.overlay();
			if (!blur.hidden) throw new Error('Cannot isolate the blur panel');
			const background = await capture();
			try {
				await blur.paint(background);
				offCtx = background;
			} catch (err) {
				if (internalState.rasterImageLoaderState.signal?.aborted) throw err;
				Internals.Log.verbose(
					{logLevel, tag: '@remotion/web-renderer'},
					'Backdrop blur failed, retrying native capture with the panel visible',
					err,
				);
			}
		}

		// Dispose the temporary animations before retrying a failed blur.
		offCtx ??= await capture();
		onHtmlInCanvasLayerOutcome({native: true});
		return offCtx;
	} catch (err) {
		if (internalState.rasterImageLoaderState.signal?.aborted) {
			throw err;
		}

		const detail = err instanceof Error ? err.message : JSON.stringify(err);
		onHtmlInCanvasLayerOutcome({
			native: false,
			reason: `drawElementImage failed (${detail}); falling back to the built-in DOM composer.`,
			shouldWarn: true,
			...(htmlInCanvasContext.paintTimedOut ? {paintTimedOut: true} : {}),
		});
		Internals.Log.verbose(
			{logLevel, tag: '@remotion/web-renderer'},
			'HTML-in-canvas capture failed, falling back to software compose',
			err,
		);
		if (fallback) return fallback;
		const layer = await drawDom(internalState);
		return layer;
	}
};
