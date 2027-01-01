import type {InternalState} from '../internal-state';
import {transformIn3d} from './transform-in-3d';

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

	// Firefox can blend neighboring texels when WebGL reflects a layer
	// one-to-one. A half turn with constant depth needs only a flipped copy.
	if (
		matrix.a === -1 &&
		matrix.d === 1 &&
		matrix.b === 0 &&
		matrix.c === 0 &&
		matrix.m14 === 0 &&
		matrix.m24 === 0 &&
		matrix.m44 === 1 &&
		sourceRect.width * scale === tempCanvas.width &&
		sourceRect.height * scale === tempCanvas.height &&
		/Firefox\//.test(navigator.userAgent)
	) {
		const x = (matrix.e - sourceRect.left) * scale - rectAfterTransforms.left;
		const y = (matrix.f + sourceRect.top) * scale - rectAfterTransforms.top;
		if (Number.isInteger(x) && Number.isInteger(y)) {
			const output = new OffscreenCanvas(
				rectAfterTransforms.width,
				rectAfterTransforms.height,
			);
			const ctx = output.getContext('2d');
			if (ctx) {
				ctx.setTransform(-1, 0, 0, 1, x, y);
				ctx.drawImage(tempCanvas, 0, 0);
				return output;
			}
		}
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
