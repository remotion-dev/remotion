import {scaleFilterLengths} from './handle-filter';

export const setFilter = ({
	ctx,
	filter,
	scale,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	filter: string;
	scale: number;
}) => {
	// A zero-radius Canvas filter still rasterizes a transformed path into an intermediate surface.
	const previousFilter = ctx.filter;
	if (filter && filter !== 'none' && filter !== 'blur(0px)') {
		ctx.filter = scaleFilterLengths(filter, scale);
	}

	return () => {
		ctx.filter = previousFilter;
	};
};
