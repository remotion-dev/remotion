const MAX_LAYER_SIZE = 4096;

export const getPrecomposedLayerGeometry = ({
	precomposeRect,
	totalMatrix,
	parentRect,
	scale,
	is3DPrecomposition,
}: {
	precomposeRect: DOMRect;
	totalMatrix: DOMMatrix;
	parentRect: DOMRect;
	scale: number;
	is3DPrecomposition: boolean;
}) => {
	if (is3DPrecomposition) {
		// Browsers rasterize a plane at the size it is projected to.
		const {left, top, right, bottom, width, height} = precomposeRect;
		const corners = [
			[left, top],
			[right, top],
			[right, bottom],
			[left, bottom],
		].map(([x, y]) => totalMatrix.transformPoint({x, y}));
		const magnification = corners.some((corner) => corner.w <= 0)
			? Infinity
			: Math.max(
					...corners.map((corner, index) => {
						const next = corners[(index + 1) % 4];
						return (
							Math.hypot(
								next.x / next.w - corner.x / corner.w,
								next.y / next.w - corner.y / corner.w,
							) / (index % 2 === 0 ? width : height)
						);
					}),
				);
		return {
			rect: precomposeRect,
			scale:
				scale *
				Math.max(
					1,
					Math.floor(
						Math.min(
							Math.round(magnification),
							MAX_LAYER_SIZE / (Math.max(width, height) * scale),
						),
					),
				),
			pixelWidth: null,
			pixelHeight: null,
		};
	}

	if (
		totalMatrix.b !== 0 ||
		totalMatrix.c !== 0 ||
		!(totalMatrix.a > 0) ||
		totalMatrix.a !== totalMatrix.d
	) {
		return {
			rect: precomposeRect,
			scale,
			pixelWidth: null,
			pixelHeight: null,
		};
	}

	// If the layer is only scaled and translated when it is drawn (e.g. an
	// ancestor has `scale(0.9)`), rasterize it at that scale and align it to
	// the device pixel grid. Otherwise text would be rasterized at 1x and
	// resampled, shifting baselines and blurring edges.
	const layerScale = scale * totalMatrix.a;
	const deviceLeft = Math.floor(
		scale *
			(totalMatrix.a * precomposeRect.left + totalMatrix.e - parentRect.x),
	);
	const deviceTop = Math.floor(
		scale * (totalMatrix.d * precomposeRect.top + totalMatrix.f - parentRect.y),
	);
	const deviceRight = Math.ceil(
		scale *
			(totalMatrix.a * precomposeRect.right + totalMatrix.e - parentRect.x),
	);
	const deviceBottom = Math.ceil(
		scale *
			(totalMatrix.d * precomposeRect.bottom + totalMatrix.f - parentRect.y),
	);
	const pixelWidth = deviceRight - deviceLeft;
	const pixelHeight = deviceBottom - deviceTop;

	return {
		rect: new DOMRect(
			(deviceLeft / scale - totalMatrix.e + parentRect.x) / totalMatrix.a,
			(deviceTop / scale - totalMatrix.f + parentRect.y) / totalMatrix.d,
			pixelWidth / layerScale,
			pixelHeight / layerScale,
		),
		scale: layerScale,
		pixelWidth,
		pixelHeight,
	};
};
