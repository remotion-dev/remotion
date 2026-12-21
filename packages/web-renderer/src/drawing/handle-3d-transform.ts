import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {getPreTransformRect} from './get-pretransform-rect';
import {transformIn3d} from './transform-in-3d';

export const getPrecomposeRectFor3DTransform = ({
	filterRoot,
	element,
	onlyRoot,
	projected,
	parentRect,
	matrix,
}: {
	onlyRoot: boolean;
	projected: boolean;
	filterRoot: Element | null;
	element: HTMLElement | SVGElement;
	parentRect: DOMRect;
	matrix: DOMMatrix;
}) => {
	const unclampedBiggestBoundingClientRect = getBiggestBoundingClientRect(
		element,
		{
			includePaintOutsets: true,
			scope: onlyRoot ? 'root' : projected ? 'projected-subtree' : 'subtree',
			filterRoot,
		},
		true,
	);

	const biggestPossiblePretransformRect = getPreTransformRect(
		parentRect,
		matrix,
		unclampedBiggestBoundingClientRect,
	);
	if (!biggestPossiblePretransformRect) {
		return null;
	}

	const preTransformRect = getNarrowerRect({
		firstRect: unclampedBiggestBoundingClientRect,
		secondRect: biggestPossiblePretransformRect,
	});

	if (preTransformRect.width <= 0 || preTransformRect.height <= 0) {
		return null;
	}

	return preTransformRect;
};

export const handle3dTransform = ({
	matrix,
	sourceRect,
	tempCanvas,
	rectAfterTransforms,
	internalState,
	scale,
}: {
	matrix: DOMMatrix;
	sourceRect: DOMRect;
	tempCanvas: OffscreenCanvas;
	rectAfterTransforms: DOMRect;
	internalState: InternalState;
	scale: number;
}) => {
	if (rectAfterTransforms.width <= 0 || rectAfterTransforms.height <= 0) {
		return null;
	}

	// A pure Z translation changes depth ordering but leaves the raster in
	// place. Sampling it through WebGL can soften even pixel-aligned edges.
	if (
		matrix.translate(0, 0, -matrix.m43).isIdentity &&
		sourceRect.x * scale === rectAfterTransforms.x &&
		sourceRect.y * scale === rectAfterTransforms.y &&
		sourceRect.width * scale === rectAfterTransforms.width &&
		sourceRect.height * scale === rectAfterTransforms.height &&
		tempCanvas.width === rectAfterTransforms.width &&
		tempCanvas.height === rectAfterTransforms.height
	) {
		return tempCanvas;
	}

	const transformed = transformIn3d({
		requireTexture: false,
		adjustment: null,
		sourceRect,
		matrix,
		sourceCanvas: tempCanvas,
		destRect: rectAfterTransforms,
		internalState,
		scale,
	});

	return transformed;
};
