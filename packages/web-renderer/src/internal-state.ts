import type {ProjectedOrigin} from './drawing/calculate-transforms';
import type {BackdropFilter} from './drawing/draw-backdrop-filter';
import {releaseCrop} from './drawing/draw-cropped-image';
import type {ImageCropBuffer} from './drawing/draw-cropped-image';
import {makeProjectedFill} from './drawing/projected-fill';
import {makeRasterImageLoaderState} from './drawing/raster-image-loader';
import type {TextGradient} from './drawing/text/transformed-gradient';
import type {captureSvgVisibility} from './drawing/turn-svg-into-drawable';

export type BackdropLayer = {
	// A root samples its parent for its own filter only. Otherwise descendants
	// can read through this layer, including everything painted here so far.
	root: {element: Element; filter: BackdropFilter} | null;
	outer: BackdropLayer | null;
	// A foreground filter or blend needs the sampled image separately
	// until its own transparent group has finished painting.
	underlay: {canvas: OffscreenCanvas | null} | null;
	canvas: OffscreenCanvas;
	parent: DOMRect;
	parentScale: number;
	rect: DOMRect;
	scale: number;
	matrix: DOMMatrix;
	origin: {x: number; y: number} | null;
	masked: boolean;
};

type HelperCanvas = {
	canvas: OffscreenCanvas;
	gl: WebGLRenderingContext;
	maxTextureSize: number;
	program: WebGLProgram; // Cache the program
	locations: {
		aPosition: number;
		aTexCoord: number;
		uTransform: WebGLUniformLocation | null;
		uResolution: WebGLUniformLocation | null;
		uOffset: WebGLUniformLocation | null;
		uTexture: WebGLUniformLocation | null;
		uSampleRect: WebGLUniformLocation | null;
		uColor: WebGLUniformLocation | null;
		uOutputHeight: WebGLUniformLocation | null;
	};
	cleanup: () => void;
};

export type HelperCanvasState = {
	current: HelperCanvas | null;
};

export const makeInternalState = ({
	signal = null,
	maskImageTimeoutInMilliseconds = 30_000,
}: {
	signal?: AbortSignal | null;
	maskImageTimeoutInMilliseconds?: number;
} = {}) => {
	let shadowViewport: {width: number; height: number} | null = null;
	let backgroundPixel: OffscreenCanvasRenderingContext2D | null = null;
	let maskSurface: OffscreenCanvasRenderingContext2D | null = null;
	const releaseMaskSurface = () => {
		if (!maskSurface) return;
		maskSurface.canvas.width = 0;
		maskSurface.canvas.height = 0;
		maskSurface = null;
	};

	let drawnPrecomposedPixels = 0;
	let precomposedTextures = 0;

	let waitForReadyTime = 0;
	let addSampleTime = 0;
	let createFrameTime = 0;
	let audioMixingTime = 0;

	const projectedFill = makeProjectedFill(signal);
	const imageCropBuffer: ImageCropBuffer = new Map();
	const helperCanvasState: HelperCanvasState = {
		current: null,
	};
	const rasterImageLoaderState = makeRasterImageLoaderState({
		signal,
		timeoutInMilliseconds: maskImageTimeoutInMilliseconds,
	});

	return {
		// Keep a resize during a media export from changing the shadow grid.
		getShadowViewport: () => {
			shadowViewport ??= {
				width: window.innerWidth,
				height: window.innerHeight,
			};
			return shadowViewport;
		},
		textAncestorY: 0,
		rotatedTextLayer: false,
		textPivotOffsetX: 0,
		textPivotOffsetY: 0,
		textPivotRoot: null as Element | null,
		textPivotY: null as number | null,
		projectedOrigin: null as ProjectedOrigin | null,
		containmentCameras: new WeakMap<Element, DOMMatrix>(),
		willBeProjected: false,
		flatProjection: null as {
			root: Element;
			solid: {rect: DOMRect; color: string} | null;
		} | null,
		// Layer boundaries affect paint, not CSS inheritance or float layout.
		layoutRoot: null as Element | null,
		filteredLayer: null as Element | null,
		promotedClip: null as Element | null,
		filterRoot: null as Element | null,
		layoutTranslation: {x: 0, y: 0, scrollRoot: null as Element | null},
		disableTextSnap: null as boolean | null,
		hasTextEffect: false,
		translatedTextLayer: false,
		zoomedCanvas: null as HTMLCanvasElement | null,
		rotatedCanvas: null as Element | null,
		textMaskLayer: null as {host: Element; factor: number} | null,
		uniformCellBorders: new WeakMap<HTMLTableElement, boolean>(),
		fillClips: new WeakMap<Element, DOMRect>(),
		overflowClips: new Set<
			(
				context: OffscreenCanvasRenderingContext2D,
				node: Node,
				scope: 'box' | 'subtree',
			) => (() => void) | null
		>(),
		textGradients: new WeakMap<Text, TextGradient>(),
		visibility: Object.assign(new WeakMap<Element, string>(), {
			backgrounds: new WeakMap<Element, string>(),
			svgInstances: new WeakMap<
				SVGSVGElement,
				ReturnType<typeof captureSvgVisibility>
			>(),
			useVariables: new WeakMap<Element, Map<string, string>>(),
			visibleInstances: new WeakSet<Element>(),
		}),
		projectedBackdrop: null as BackdropLayer | null,
		backdropRoot: null as {
			element: Element;
			tinted: boolean;
			snapClip: (box: DOMRect) => DOMRect;
		} | null,
		onBackdropBlurFailure: null as (() => void) | null,
		getDrawn3dPixels: () => drawnPrecomposedPixels,
		getPrecomposedTiles: () => precomposedTextures,
		addPrecompose: ({
			canvasWidth,
			canvasHeight,
		}: {
			canvasWidth: number;
			canvasHeight: number;
		}) => {
			drawnPrecomposedPixels += canvasWidth * canvasHeight;
			precomposedTextures++;
		},
		getMaskSurface: (width: number, height: number) => {
			if (
				maskSurface?.canvas.width === width &&
				maskSurface.canvas.height === height
			)
				return maskSurface;
			releaseMaskSurface();
			maskSurface = new OffscreenCanvas(width, height).getContext('2d', {
				willReadFrequently: true,
			});
			return maskSurface;
		},
		getBackgroundPixel: () => {
			if (!backgroundPixel) {
				backgroundPixel = new OffscreenCanvas(1, 1).getContext('2d');
				if (!backgroundPixel)
					throw new Error('Could not create background compositing context');
			}

			return backgroundPixel;
		},
		projectedFill,
		helperCanvasState,
		imageCropBuffer,
		rasterImageLoaderState,
		[Symbol.dispose]: () => {
			projectedFill[Symbol.dispose]();
			backgroundPixel = null;
			releaseMaskSurface();
			for (const image of imageCropBuffer.keys())
				releaseCrop(imageCropBuffer, image);

			if (helperCanvasState.current) {
				helperCanvasState.current.cleanup();
			}

			rasterImageLoaderState[Symbol.dispose]();
		},
		getWaitForReadyTime: () => waitForReadyTime,
		addWaitForReadyTime: (time: number) => {
			waitForReadyTime += time;
		},
		getAddSampleTime: () => addSampleTime,
		addAddSampleTime: (time: number) => {
			addSampleTime += time;
		},
		getCreateFrameTime: () => createFrameTime,
		addCreateFrameTime: (time: number) => {
			createFrameTime += time;
		},
		getAudioMixingTime: () => audioMixingTime,
		addAudioMixingTime: (time: number) => {
			audioMixingTime += time;
		},
	};
};

export type InternalState = ReturnType<typeof makeInternalState>;

export type VisibilitySnapshot = WeakMap<Element, string> & {
	backgrounds: WeakMap<Element, string>;
	svgInstances: WeakMap<
		SVGSVGElement,
		ReturnType<typeof captureSvgVisibility>
	> | null;
	useVariables: WeakMap<Element, Map<string, string>>;
	visibleInstances: WeakSet<Element> | null;
};
