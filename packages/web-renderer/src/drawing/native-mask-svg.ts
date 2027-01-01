import {withScaffoldVisible} from './with-scaffold-visible';

// A native HTML masking target with disjoint white reference and capture paint.
// Keep layout/reference padding separate so alpha edges are painted once.
export const createNativeMaskSvg = ({
	transform,
	ownerDocument,
	paintCapturePadding,
	maskRect,
	precomposeRect,
	referenceRect,
	width,
	height,
	scale,
}: {
	transform: DOMMatrix | null;
	ownerDocument: Document;
	paintCapturePadding: boolean | null;
	maskRect: DOMRect;
	precomposeRect: DOMRect;
	referenceRect: DOMRect;
	width: number;
	height: number;
	scale: number;
}) => {
	const namespace = 'http://www.w3.org/2000/svg';
	const svg = ownerDocument.createElementNS(namespace, 'svg');
	svg.setAttribute('width', String(width));
	svg.setAttribute('height', String(height));
	svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
	const foreignObject = ownerDocument.createElementNS(
		namespace,
		'foreignObject',
	);
	foreignObject.setAttribute('x', '0');
	foreignObject.setAttribute('y', '0');
	foreignObject.setAttribute('width', String(width));
	foreignObject.setAttribute('height', String(height));
	const htmlNamespace = 'http://www.w3.org/1999/xhtml';
	const viewport = ownerDocument.createElementNS(
		htmlNamespace,
		'div',
	) as HTMLDivElement;
	// Lay out at the content's scale so the browser snaps to canvas pixels.
	// Snapping in CSS pixels and scaling afterwards shifts fractional edges.
	Object.assign(viewport.style, {
		position: 'relative',
		width: `${precomposeRect.width}px`,
		height: `${precomposeRect.height}px`,
		zoom: transform ? '1' : String(scale),
	});
	const target = ownerDocument.createElementNS(
		htmlNamespace,
		'div',
	) as HTMLDivElement;
	Object.assign(target.style, {
		position: 'absolute',
		left: `${maskRect.left - precomposeRect.left}px`,
		top: `${maskRect.top - precomposeRect.top}px`,
		width: `${maskRect.width}px`,
		height: `${maskRect.height}px`,
	});
	// Descendant layout and filter overflow determine the native reference box
	// in Firefox; the clipped element's own paint padding must not enlarge it.
	const white = ownerDocument.createElementNS(
		htmlNamespace,
		'div',
	) as HTMLDivElement;
	Object.assign(white.style, {
		position: 'absolute',
		left: `${referenceRect.left - maskRect.left}px`,
		top: `${referenceRect.top - maskRect.top}px`,
		width: `${referenceRect.width}px`,
		height: `${referenceRect.height}px`,
		backgroundColor: 'white',
	});
	target.appendChild(white);
	viewport.appendChild(target);
	foreignObject.appendChild(viewport);
	svg.appendChild(foreignObject);
	if (transform) {
		Object.assign(target.style, {
			left: '0px',
			top: '0px',
			transformOrigin: '0 0',
			transform: transform.toString(),
		});
		return {svg, target, white};
	}

	if (paintCapturePadding === false) return {svg, target, white};

	// Paint capture padding without overlapping the reference rectangle. Two
	// white surfaces otherwise blend antialiased clip edges twice in Firefox.
	const paint = ownerDocument.createElementNS(
		htmlNamespace,
		'div',
	) as HTMLDivElement;
	Object.assign(paint.style, {
		position: 'fixed',
		left: '0',
		top: '0',
		width: `${precomposeRect.width}px`,
		height: `${precomposeRect.height}px`,
		boxSizing: 'border-box',
		borderStyle: 'solid',
		borderColor: 'white',
		borderTopWidth: `${Math.max(0, referenceRect.top - precomposeRect.top)}px`,
		borderRightWidth: `${Math.max(0, precomposeRect.right - referenceRect.right)}px`,
		borderBottomWidth: `${Math.max(0, precomposeRect.bottom - referenceRect.bottom)}px`,
		borderLeftWidth: `${Math.max(0, referenceRect.left - precomposeRect.left)}px`,
	});
	target.appendChild(paint);

	return {svg, target, white};
};

export const appendResourceDefs = (
	svg: SVGSVGElement,
	defs: SVGDefsElement,
	ownerViewport: SVGSVGElement | null,
) => {
	if (ownerViewport) {
		const resourceViewport = svg.ownerDocument.createElementNS(
			'http://www.w3.org/2000/svg',
			'svg',
		);
		withScaffoldVisible(ownerViewport, () => {
			const style = getComputedStyle(ownerViewport);
			resourceViewport.setAttribute('width', style.width);
			resourceViewport.setAttribute('height', style.height);
		});
		for (const attribute of ['viewBox', 'preserveAspectRatio'] as const) {
			const value = ownerViewport.getAttribute(attribute);
			if (value !== null) resourceViewport.setAttribute(attribute, value);
		}

		resourceViewport.appendChild(defs);
		svg.insertBefore(resourceViewport, svg.firstChild);
	} else {
		svg.insertBefore(defs, svg.firstChild);
	}
};
