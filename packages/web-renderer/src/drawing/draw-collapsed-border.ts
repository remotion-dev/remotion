import {isWebKit} from './opacity';

// A collapsed cell ends at the center of its shared edge. Limit this
// adjustment to uniform opaque grids, where adjacent cells agree on the
// winning border and repainting the shared strip leaves its color unchanged.
export const getCollapsedBorder = ({
	cell,
	style,
	rect,
	cache,
	snap,
}: {
	cell: HTMLTableCellElement;
	style: CSSStyleDeclaration;
	rect: DOMRect;
	cache: WeakMap<HTMLTableElement, boolean>;
	snap: (box: DOMRect) => DOMRect;
}) => {
	if (
		style.display !== 'table-cell' ||
		style.borderStyle !== 'solid' ||
		!style.borderColor.startsWith('rgb(') ||
		!/^\d+px$/.test(style.borderWidth)
	)
		return null;
	const table = cell.closest('table');
	if (!table) return null;
	let uniform = cache.get(table);
	if (uniform === undefined) {
		const {border} = style;
		uniform =
			getComputedStyle(table).borderCollapse === 'collapse' &&
			Boolean(border) &&
			!table.querySelector('col, colgroup') &&
			[
				table,
				...table.querySelectorAll(':scope > :is(thead,tbody,tfoot)'),
				...table.rows,
			].every((part) => {
				const partStyle = getComputedStyle(part);
				return partStyle.borderStyle === 'none' && partStyle.opacity === '1';
			}) &&
			Array.from(table.rows).every((row) =>
				Array.from(row.cells).every((other) => {
					const otherStyle = getComputedStyle(other);
					return (
						otherStyle.border === border &&
						otherStyle.opacity === '1' &&
						otherStyle.borderRadius === '0px'
					);
				}),
			);
		cache.set(table, uniform);
	}

	if (!uniform) return null;
	const width = parseFloat(style.borderWidth) * (cell.currentCSSZoom ?? 1);
	// WebKit rounds the leading half of odd borders down in layout.
	const inset = isWebKit(navigator.userAgent)
		? Math.floor(width / 2)
		: width / 2;
	const box = snap(
		new DOMRect(
			rect.x - inset,
			rect.y - inset,
			rect.width + width,
			rect.height + width,
		),
	);
	return {box, width, color: style.borderColor};
};

export const drawCollapsedBorder = ({
	ctx,
	box,
	width,
	color,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	box: DOMRect;
	width: number;
	color: string;
}) => {
	// A filled ring avoids antialiased joins on 1px strokes in Firefox.
	const path = new Path2D();
	path.rect(box.x, box.y, box.width, box.height);
	if (box.width > 2 * width && box.height > 2 * width)
		path.rect(
			box.x + width,
			box.y + width,
			box.width - 2 * width,
			box.height - 2 * width,
		);
	const fill = ctx.fillStyle;
	ctx.fillStyle = color;
	ctx.fill(path, 'evenodd');
	ctx.fillStyle = fill;
};
