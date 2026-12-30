import type {DisplayList, OverflowClip} from './display-list';
import type {ProjectedOrigin} from './drawing/calculate-transforms';
import {releaseCrop} from './drawing/draw-cropped-image';
import type {ImageCropBuffer} from './drawing/draw-cropped-image';
import {makeProjectedFill} from './drawing/projected-fill';
import {makeRasterImageLoaderState} from './drawing/raster-image-loader';
import type {BackdropInput} from './drawing/render-pass';
import type {TextGradient} from './drawing/text/transformed-gradient';
import type {PlaneOrientation} from './drawing/transform';
import type {captureSvgVisibility} from './drawing/turn-svg-into-drawable';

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
		displayList: null as DisplayList | null,
		faceTransform: null as PlaneOrientation | null,
		textAncestorY: 0,
		rotatedTextLayer: false,
		textPivotOffsetX: 0,
		textPivotOffsetY: 0,
		textPivotRoot: null as Element | null,
		textPivotY: null as number | null,
		projectedOrigin: null as ProjectedOrigin | null,
		willBeProjected: false,
		flatProjection: null as {
			root: Element;
			solid: {rect: DOMRect; color: string} | null;
		} | null,
		// Layer boundaries affect paint, not CSS inheritance or float layout.
		layoutRoot: null as Element | null,
		// A surface always composites its own mask and blend mode. Simple
		// filters and clips can instead be applied directly to the source.
		layerEffects: null as {
			element: Element;
			filter: boolean;
			clip: boolean;
		} | null,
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
		overflowClips: new Map<
			OverflowClip,
			(node: Node, scope: 'box' | 'subtree' | 'siblings') => (() => void) | null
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
		backdropInput: null as BackdropInput | null,
		backdropForeground: null as {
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
