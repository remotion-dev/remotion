import type {parseBoxShadow} from './draw-box-shadow';

// WebKit can reverse the vertical offset of box shadows in SVG images.
// For sharp rectangular shadows, paint each expanded box behind the SVG.
// Cut out the entire border box even where the background is transparent.
export const wrapShadowedSvg = ({
	svg,
	filter,
	margin,
	box,
	shadows,
}: {
	svg: SVGSVGElement;
	filter: string;
	margin: {left: number; top: number};
	box: {width: number; height: number};
	shadows: ReturnType<typeof parseBoxShadow>;
}) => {
	const createLayer = (properties: Record<string, string>) => {
		// Neutral HTML boxes keep authored selectors such as div > svg
		// from matching an ancestor introduced only for shadow paint.
		const layer = svg.ownerDocument.createElement('remotionshadowlayer');
		layer.style.setProperty('all', 'initial', 'important');
		for (const [key, value] of Object.entries(properties))
			layer.style.setProperty(key, value, 'important');
		return layer;
	};

	const wrapper = createLayer({
		position: 'relative',
		width: '100%',
		height: '100%',
		display: 'flow-root',
		filter,
	});
	const {left, top} = margin;
	const right = left + box.width;
	const bottom = top + box.height;
	const mask = createLayer({
		position: 'absolute',
		inset: '0',
		'clip-path': `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${left}px ${top}px,${right}px ${top}px,${right}px ${bottom}px,${left}px ${bottom}px,${left}px ${top}px)`,
	});
	for (const {offsetX, offsetY, spreadRadius, color} of shadows) {
		const width = box.width + 2 * spreadRadius;
		const height = box.height + 2 * spreadRadius;
		if (width <= 0 || height <= 0) continue;
		mask.prepend(
			createLayer({
				position: 'absolute',
				top: top + offsetY - spreadRadius + 'px',
				left: left + offsetX - spreadRadius + 'px',
				width: width + 'px',
				height: height + 'px',
				'background-color': color,
			}),
		);
	}

	svg.style.setProperty('filter', 'none', 'important');
	svg.style.setProperty('box-shadow', 'none', 'important');
	svg.style.setProperty('position', 'relative', 'important');
	// Shadow paint must not change :only-child or :nth-child on the SVG.
	const content = createLayer({display: 'contents'});
	content.appendChild(svg);
	wrapper.append(mask, content);
	return wrapper;
};

// Blob images cannot carry the synthetic foreignObject. Shadowed gradients
// accept only sharp rectangular shadows and color/opacity filters, so paint
// the disjoint outer region with the same filter in a standalone SVG.
export const fallbackShadows = new WeakMap<
	HTMLImageElement,
	{
		image: HTMLImageElement;
		left: number;
		top: number;
		width: number;
		height: number;
	}
>();

export const loadFallbackShadow = async ({
	drawable,
	box,
	margin,
	filter,
	shadows,
}: {
	drawable: HTMLImageElement;
	box: {width: number; height: number};
	margin: {left: number; top: number; bottom: number; right: number};
	filter: string;
	shadows: ReturnType<typeof parseBoxShadow>;
}) => {
	const {left, top} = margin;
	const width = left + box.width + margin.right;
	const height = top + box.height + margin.bottom;
	const ns = 'http://www.w3.org/2000/svg';
	const root = document.createElementNS(ns, 'svg');
	root.setAttribute('width', String(width));
	root.setAttribute('height', String(height));
	root.style.filter = filter;
	for (const {offsetX, offsetY, spreadRadius, color} of shadows) {
		const w = box.width + 2 * spreadRadius;
		const h = box.height + 2 * spreadRadius;
		if (w <= 0 || h <= 0) continue;
		const rect = document.createElementNS(ns, 'rect');
		rect.setAttribute('x', String(left + offsetX - spreadRadius));
		rect.setAttribute('y', String(top + offsetY - spreadRadius));
		rect.setAttribute('width', String(w));
		rect.setAttribute('height', String(h));
		rect.style.fill = color;
		root.prepend(rect);
	}

	const url = URL.createObjectURL(
		new Blob([new XMLSerializer().serializeToString(root)], {
			type: 'image/svg+xml',
		}),
	);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		fallbackShadows.set(drawable, {image, left, top, width, height});
	} finally {
		URL.revokeObjectURL(url);
	}
};
