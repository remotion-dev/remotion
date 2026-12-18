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
		const layer = svg.ownerDocument.createElement('div');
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
	wrapper.append(mask, svg);
	return wrapper;
};
