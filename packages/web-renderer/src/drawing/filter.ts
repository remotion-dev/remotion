import {scaleFilterLengths} from './filter-outsets';

export const setFilter = ({
	ctx,
	filter,
	scale,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	filter: string;
	scale: number;
}) => {
	const previousFilter = ctx.filter;
	if (filter && filter !== 'none') {
		ctx.filter = scaleFilterLengths(filter, scale);
	}

	return () => {
		ctx.filter = previousFilter;
	};
};
