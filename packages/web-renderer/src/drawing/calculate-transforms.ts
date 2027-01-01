import type {TransformNode} from '../display-list';
import {selectorFor} from '../get-element-selector';
import type {InternalState} from '../internal-state';
import {
	resolveLengthPercentage,
	splitAtTopLevel,
} from './background-image-rect';
import {chromiumPadding} from './get-padding-box';
import {MAX_SCALE_FACTOR} from './get-pretransform-rect';
import {
	canApplyCssTransforms,
	hasAnyTransformCssValue,
	hasTransformCssValue,
} from './has-transform';
import {preserves3d} from './isolation';
import {makeDOMMatrix} from './make-dom-matrix';
import {resolveSourceEffects} from './paint-effects';
import {parseTransformOrigin} from './parse-transform-origin';
import {svgInheritedEffects} from './svg-inherited-effects';

const contentInsets = (style: CSSStyleDeclaration, element: Element) => {
	if (style.transformBox !== 'content-box' && style.transformBox !== 'fill-box')
		return null;
	// Percentage translations use the same layout grid as the painted content box.
	const zoom = element.currentCSSZoom ?? 1;
	const chromium = /Chrome\/|Chromium\//.test(
		element.ownerDocument.defaultView?.navigator.userAgent ?? '',
	);
	const padding = (value: string, property: string) =>
		chromium
			? chromiumPadding(element, parseFloat(value), zoom, property) / zoom
			: parseFloat(value);
	return {
		left:
			padding(style.paddingLeft, 'padding-left') +
			parseFloat(style.borderLeftWidth),
		top:
			padding(style.paddingTop, 'padding-top') +
			parseFloat(style.borderTopWidth),
		right:
			padding(style.paddingRight, 'padding-right') +
			parseFloat(style.borderRightWidth),
		bottom:
			padding(style.paddingBottom, 'padding-bottom') +
			parseFloat(style.borderBottomWidth),
	};
};

type Transform = {
	insets: ReturnType<typeof contentInsets>;
	perspective: boolean;
	translate: string | null;
	unresolved: CSSTransformValue | null;
	matrices: DOMMatrix[];
	element: Element;
	transformOrigin: string;
	boundingClientRect: DOMRect | null;
};

type TransformStyle = Pick<
	CSSStyleDeclaration,
	| 'backgroundClip'
	| 'position'
	| 'display'
	| 'offsetPath'
	| 'overflow'
	| 'rotate'
	| 'scale'
	| 'transform'
	| 'transformOrigin'
	| 'translate'
	| 'perspective'
	| 'perspectiveOrigin'
> & {
	insets: ReturnType<typeof contentInsets>;
	matrix: DOMMatrixReadOnly | CSSTransformValue | null;
	preserves3d: boolean;
	hasTransitions: boolean;
	filtered: boolean;
};

export type TransformStyleCache = WeakMap<Element, TransformStyle>;

export const is2dMatrix = (matrix: DOMMatrixReadOnly) =>
	matrix.m13 === 0 &&
	matrix.m14 === 0 &&
	matrix.m23 === 0 &&
	matrix.m24 === 0 &&
	matrix.m31 === 0 &&
	matrix.m32 === 0 &&
	matrix.m33 === 1 &&
	matrix.m34 === 0 &&
	matrix.m43 === 0 &&
	matrix.m44 === 1;

// Typed OM retains the 3D operation flag even when the coefficients
// are planar. Normalize both direct and percentage-resolved matrices.
const normalizeTransform = (matrix: DOMMatrix) =>
	!matrix.is2D && is2dMatrix(matrix)
		? new DOMMatrix([
				matrix.a,
				matrix.b,
				matrix.c,
				matrix.d,
				matrix.e,
				matrix.f,
			])
		: matrix;

const getTypedTransformMatrix = (
	element: Element,
): DOMMatrixReadOnly | CSSTransformValue | null => {
	if (
		typeof CSSTransformValue === 'undefined' ||
		!('computedStyleMap' in element)
	)
		return null;
	const value = element.computedStyleMap().get('transform');
	if (!(value instanceof CSSTransformValue)) return null;
	try {
		return DOMMatrixReadOnly.fromMatrix(normalizeTransform(value.toMatrix()));
	} catch (error) {
		// Typed OM cannot convert percentage translations to a pixel matrix.
		if (error instanceof TypeError) return value;
		throw error;
	}
};

// If an important rule wins over an animation, we need an inline override.
// Flush just the transitions that override starts, including on restoration.
const trackProbeTransitions = (
	element: Element,
	properties: {has: (name: string) => boolean},
) => {
	const before = new Set(element.getAnimations());
	return () => {
		for (const animation of element.getAnimations()) {
			if (
				animation instanceof CSSTransition &&
				!before.has(animation) &&
				properties.has(animation.transitionProperty)
			)
				animation.cancel();
		}
	};
};

const pathTransition = (element: Element) => {
	for (const animation of element.getAnimations()) {
		const {effect} = animation;
		if (
			animation instanceof CSSTransition &&
			animation.transitionProperty === 'offset-path' &&
			effect instanceof KeyframeEffect &&
			effect.target === element &&
			!effect.pseudoElement
		)
			return effect;
	}

	return null;
};

const setPathSample = (effect: KeyframeEffect, offsetPath: string) =>
	effect.setKeyframes([{offsetPath}, {offsetPath}]);

type MotionPathMeasurement = {
	element: HTMLElement | SVGElement;
	path: string;
	matrix: DOMMatrix;
	pathOverride: KeyframeEffect | null;
	sampledPath: KeyframeEffect | null;
	useAnimation: boolean;
};

const enableMotionPath = ({
	element,
	path,
	sampledPath,
	pathOverride,
}: MotionPathMeasurement) => {
	if (sampledPath) setPathSample(sampledPath, path);
	else if (pathOverride) pathOverride.target = null;
	else element.style.setProperty('offset-path', path, 'important');
};

// A rotated bounding box loses the path tangent and inflates the layer.
// Measure after resetting the ancestor transforms so the displacement is
// local to this path. Collapsing the box to its pivot also handles a custom
// offset-anchor without parsing the path or resolving its length ourselves.
const measureMotionPath = (measurement: MotionPathMeasurement) => {
	const {element, matrix, pathOverride} = measurement;
	const {style} = element;
	const transform = style.getPropertyValue('transform');
	const priority = style.getPropertyPriority('transform');
	const cancelProbeTransitions = measurement.useAnimation
		? trackProbeTransitions(element, new Set(['transform']))
		: null;
	const setProbe = (value: string) => {
		style.setProperty('transform', value, 'important');
		cancelProbeTransitions?.();
	};

	try {
		setProbe('scale(0)');
		const origin = element.getBoundingClientRect();
		enableMotionPath(measurement);
		const pivot = element.getBoundingClientRect();
		matrix.translateSelf(pivot.left - origin.left, pivot.top - origin.top);
		const angle = getComputedStyle(element).offsetRotate;
		if (angle && !angle.includes('auto') && !angle.includes('reverse')) {
			matrix.multiplySelf(makeDOMMatrix(`rotate(${angle})`));
			return;
		}

		// CSSOM leaves auto and reverse unresolved. A long local X axis
		// keeps float rounding of the two DOMRects small relative to its length.
		setProbe('translateX(4096px) scale(0)');
		const end = element.getBoundingClientRect();
		matrix.rotateFromVectorSelf(end.left - pivot.left, end.top - pivot.top);
	} finally {
		style.setProperty('transform', transform, priority);
		cancelProbeTransitions?.();
		if (measurement.sampledPath) setPathSample(measurement.sampledPath, 'none');
		else if (pathOverride) pathOverride.target = element;
		else style.setProperty('offset-path', 'none', 'important');
	}
};

export const snapshotTransformStyle = (
	computedStyle: CSSStyleDeclaration,
	element: Element,
	hasTransitions: boolean,
): TransformStyle => {
	return {
		hasTransitions,
		backgroundClip: computedStyle.backgroundClip,
		position: computedStyle.position,
		display: computedStyle.display,
		filtered: computedStyle.filter !== 'none',
		offsetPath: computedStyle.offsetPath,
		overflow: computedStyle.overflow,
		insets: contentInsets(computedStyle, element),
		rotate: computedStyle.rotate,
		scale: computedStyle.scale,
		transform: computedStyle.transform,
		matrix: hasTransformCssValue(computedStyle)
			? getTypedTransformMatrix(element)
			: null,
		transformOrigin: computedStyle.transformOrigin,
		translate: computedStyle.translate,
		perspective: computedStyle.perspective,
		perspectiveOrigin: computedStyle.perspectiveOrigin,
		preserves3d: preserves3d(element, computedStyle),
	};
};

const getTranslation = (matrices: DOMMatrix[]) => {
	const combined = matrices.length === 1 ? matrices[0] : new DOMMatrix();
	if (matrices.length > 1) {
		for (const matrix of matrices) combined.multiplySelf(matrix);
	}

	// Inverse rotations can leave one rounding step on the diagonal.
	return combined.is2D &&
		Math.abs(combined.a - 1) <= Number.EPSILON &&
		Math.abs(combined.d - 1) <= Number.EPSILON &&
		Math.abs(combined.b) <= Number.EPSILON &&
		Math.abs(combined.c) <= Number.EPSILON
		? combined
		: null;
};

export const getIndividualTranslateZ = (translate: string) => {
	if (!translate || translate === 'none') return 0;
	const parts = splitAtTopLevel(translate.trim(), ' ');
	return parts.length === 3 ? parseFloat(parts[2]) || 0 : 0;
};

// Remove only the sampled values. Changing timing or cancelling
// the transition would dispatch events during an async capture.
const suspendSamples = (element: Element, properties: string[]) => {
	const suspended: (() => void)[] = [];
	for (const animation of element.getAnimations()) {
		if (
			animation instanceof CSSTransition &&
			animation.effect instanceof KeyframeEffect &&
			animation.effect.target === element &&
			!animation.effect.pseudoElement &&
			properties.includes(animation.transitionProperty)
		) {
			const {effect} = animation;
			const frames = effect.getKeyframes();
			suspended.push(() => effect.setKeyframes(frames));
			effect.setKeyframes([]);
		}
	}

	return () => {
		for (const restore of suspended) restore();
	};
};

// A stylesheet-only box must remain attribute-free during measurement.
// In particular, adding style="" can change both its layout and its paint.
const temporaryRule = (
	element: Element,
	declarations: string,
	matches: (style: CSSStyleDeclaration) => boolean,
) => {
	const root = element.getRootNode();
	if (!(root instanceof Document || root instanceof ShadowRoot)) return null;
	const sheet = new element.ownerDocument.defaultView!.CSSStyleSheet();
	sheet.replaceSync(selectorFor(element, root) + '{' + declarations + '}');
	root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
	const remove = () => {
		getComputedStyle(element).getPropertyValue('transform');
		root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
			(entry) => entry !== sheet,
		);
	};

	// An important declaration in a higher priority cascade layer can win.
	let applied = false;
	try {
		applied = matches(getComputedStyle(element));
		return applied ? remove : null;
	} finally {
		if (!applied) remove();
	}
};

const resetTransforms = (
	element: HTMLElement | SVGElement,
	{scale, rotate, translate, offsetPath}: TransformStyle,
	motionPath: boolean,
	{
		resetTranslation,
		hasTransitions,
		useAnimation,
	}: {
		resetTranslation: boolean;
		hasTransitions: boolean;
		useAnimation: boolean;
	},
) => {
	const {style} = element;
	const properties = ['transform'];
	if (scale !== 'none') properties.push('scale');
	if (rotate !== 'none') properties.push('rotate');
	// Layout already includes X/Y. Keep its inline priority intact unless
	// this measurement must actually remove a translation.
	const resetTranslate =
		translate !== 'none' &&
		(resetTranslation || getIndividualTranslateZ(translate) !== 0);
	if (resetTranslate) properties.push('translate');
	if (motionPath) {
		// Pending var() substitutions in the offset shorthand have no serialized longhand.
		properties.push(
			style.getPropertyValue('offset') && !style.getPropertyValue('offset-path')
				? 'offset'
				: 'offset-path',
		);
	}

	const resumeEffects = hasTransitions
		? suspendSamples(element, properties)
		: null;
	const originals = properties.map((property) => ({
		property,
		value: style.getPropertyValue(property),
		priority: style.getPropertyPriority(property),
	}));

	const transform = element instanceof HTMLElement ? 'translateX(0px)' : 'none';
	const translation =
		translate === 'none'
			? 'none'
			: resetTranslation
				? '0px'
				: splitAtTopLevel(translate.trim(), ' ')
						.filter(Boolean)
						.slice(0, 2)
						.join(' ');
	// A mixed !important shorthand may leave no writable timing or property
	// longhand. A stationary animation doesn't start a CSS transition.
	if (useAnimation) {
		const frame: Keyframe = {transform};
		if (scale !== 'none') frame.scale = 'none';
		if (rotate !== 'none') frame.rotate = 'none';
		if (motionPath) frame.offsetPath = 'none';
		if (resetTranslate) frame.translate = translation;
		const overrides = new Map<string, string>();
		const cancelProbeTransitions = trackProbeTransitions(element, overrides);

		const effect = new KeyframeEffect(element, [frame, frame], {
			duration: 1,
			fill: 'both',
		});
		const animation = new Animation(effect, element.ownerDocument.timeline);
		animation.currentTime = 0;
		// A stylesheet !important declaration can still win over the effect.
		// Override only a transform that remains active after applying the frame.
		const residual = makeDOMMatrix(getComputedStyle(element).transform);
		// Both path measurements must win even against a stylesheet
		// that pins the transform to identity.
		const probePath = offsetPath && offsetPath !== 'none';
		if (probePath || !residual.isIdentity)
			overrides.set('transform', transform);

		// Individual transform properties participate in the cascade independently.
		const computed = getComputedStyle(element);
		if (scale !== 'none' && computed.scale !== 'none')
			overrides.set('scale', 'none');
		if (motionPath) overrides.set('offset-path', 'none');
		if (rotate !== 'none' && computed.rotate !== 'none')
			overrides.set('rotate', 'none');
		if (resetTranslate) overrides.set('translate', translation);
		const removeRule =
			overrides.size && !motionPath && !element.hasAttribute('style')
				? temporaryRule(
						element,
						Array.from(
							overrides,
							([name, value]) => name + ':' + value + '!important',
						).join(';'),
						(probe) =>
							makeDOMMatrix(probe.transform).isIdentity &&
							probe.scale === 'none' &&
							probe.rotate === 'none' &&
							(!resetTranslate ||
								(resetTranslation
									? probe.translate === '0px'
									: getIndividualTranslateZ(probe.translate) === 0)),
					)
				: null;
		if (!removeRule) {
			for (const [property, value] of overrides)
				style.setProperty(property, value, 'important');
		}

		if (overrides.size) cancelProbeTransitions();

		return () => {
			// The motion path probe also writes inline transform and offset-path.
			if (removeRule) removeRule();
			else
				for (const {property, value, priority} of originals) {
					if (overrides.has(property) || motionPath)
						style.setProperty(property, value, priority);
				}

			if (overrides.size) cancelProbeTransitions();
			animation.cancel();
			resumeEffects?.();
		};
	}

	style.setProperty('transform', transform, 'important');
	if (scale !== 'none') style.setProperty('scale', 'none', 'important');
	if (rotate !== 'none') style.setProperty('rotate', 'none', 'important');
	if (motionPath) style.setProperty('offset-path', 'none', 'important');
	if (resetTranslate) style.setProperty('translate', translation, 'important');
	return () => {
		for (const {property, value, priority} of originals) {
			style.setProperty(property, value, priority);
		}

		resumeEffects?.();
	};
};

const getInternalTransformOrigin = (transform: Transform) => {
	const centerX = transform.boundingClientRect!.width / 2;
	const centerY = transform.boundingClientRect!.height / 2;

	const origin = parseTransformOrigin(transform.transformOrigin);
	if (!origin) return {x: centerX, y: centerY};
	// The box is measured in zoomed layout pixels, while CSSOM resolves the
	// pivot in the element's own CSS pixels.
	const zoom = transform.element.currentCSSZoom ?? 1;
	return {x: origin.x * zoom, y: origin.y * zoom};
};

// CSSOM rounds resolved pixel values (100.0625px can become 100.062px).
// Resolve percentage pivots against the original, unsnapped layout box.
const projectedPivot = (transform: Transform, rect: DOMRect) => {
	const content = rect !== transform.boundingClientRect;
	const origin = getInternalTransformOrigin(transform);
	if (!content && Number.isInteger(rect.width) && Number.isInteger(rect.height))
		return origin;
	const property = transform.perspective
		? 'perspective-origin'
		: 'transform-origin';
	const values = transform.element
		.computedStyleMap?.()
		.get(property)
		?.toString()
		.split(' ');
	if (!values || values.length !== 2) return origin;
	const resolve = (token: string, size: number, fallback: number) =>
		/^-?\d+(?:\.\d+)?%$/.test(token)
			? (parseFloat(token) / 100) * size
			: fallback;
	return {
		x: (content ? rect.x : 0) + resolve(values[0], rect.width, origin.x),
		y: (content ? rect.y : 0) + resolve(values[1], rect.height, origin.y),
	};
};

// Convert a fresh CSS matrix into layout coordinates. Uniform zoom
// scales distances and inversely scales the perspective coefficients,
// leaving rotation and scale untouched.
const inLayoutPixels = (matrix: DOMMatrix, zoom: number) => {
	if (zoom === 1) return matrix;
	matrix.e *= zoom;
	matrix.f *= zoom;
	if (!matrix.is2D) {
		matrix.m43 *= zoom;
		matrix.m14 /= zoom;
		matrix.m24 /= zoom;
		matrix.m34 /= zoom;
	}

	return matrix;
};

// The serialized matrix rounds rotation coefficients. Resolve translations
// once the reference box is measured so we can keep the typed rotations.
const resolveProjectedTransform = (
	value: CSSTransformValue,
	bounds: DOMRect,
	fallback: DOMMatrix,
	zoom: number,
) => {
	const matrix = new DOMMatrix();
	try {
		for (const operation of value) {
			if (
				typeof CSSTranslate !== 'undefined' &&
				operation instanceof CSSTranslate
			) {
				matrix.translateSelf(
					resolveLengthPercentage({
						value: operation.x.toString(),
						percentageBasis: bounds.width / zoom,
					}),
					resolveLengthPercentage({
						value: operation.y.toString(),
						percentageBasis: bounds.height / zoom,
					}),
					operation.z.to('px').value,
				);
			} else {
				matrix.multiplySelf(operation.toMatrix());
			}
		}

		return inLayoutPixels(normalizeTransform(matrix), zoom);
	} catch (error) {
		if (error instanceof TypeError) return fallback;
		throw error;
	}
};

export type TextMeasurement = {
	scrollRoot: Element | null;
	preserveBaseline: boolean | null;
	layerTop: number | null;
	pivotY: number | null;
	pivotRoot: Element | null;
	individualY: number;
	disableTextSnap: boolean | null;
	translatedTextLayer: boolean;
	upscaled: boolean | null;
	onlyBackgroundClipText: boolean | null;
};

// Individual scale and rotate properties can cancel the transform list.
// Only the resulting linear part determines whether the layer snaps.

// Client rects include the individual translate as a float. Recover
// Blink's 1/64px layout units before snapping, or 0.9px - 0.4px can
// land just below the 0.5px boundary and shift the entire text layer.
const layoutPixels = (value: number) => Math.round(value * 64) / 64;
export const snapTextOffset = (offset: number) =>
	Math.round(layoutPixels(offset));

const getIndividualTranslation = (
	translate: string | null,
	width: number,
	height: number,
	zoom: number,
) => {
	const [tx, ty] = translate ? splitAtTopLevel(translate, ' ') : [];
	const dx = tx
		? resolveLengthPercentage({value: tx, percentageBasis: width / zoom})
		: 0;
	const dy = ty
		? resolveLengthPercentage({
				value: ty,
				percentageBasis: height / zoom,
			})
		: 0;
	return {dx: dx * zoom, dy: dy * zoom};
};

export type ProjectedOrigin = {
	root: Element;
	includesTranslation: boolean;
	pendingX: number | null;
	pendingY: number | null;
	x: number;
	y: number;
};

const textOrigin = (pivotY: number | null): TextMeasurement => ({
	layerTop: null,
	pivotRoot: null,
	pivotY,
	individualY: 0,
	upscaled: null,
	scrollRoot: null,
	preserveBaseline: null,
	disableTextSnap: null,
	translatedTextLayer: false,
	onlyBackgroundClipText: null,
});

const composeTransforms = ({
	transforms,
	snapLayers,
	text,
	scrollBetween,
	inherited: offset,
}: {
	transforms: Transform[];
	snapLayers: boolean;
	text: TextMeasurement | null;
	scrollBetween: ((child: Element, parent: Element | null) => number) | null;
	inherited: {x: number; y: number} | ProjectedOrigin | null;
}) => {
	const matrix = new DOMMatrix();
	let left = 0;
	let localLayout: DOMRect | null = null;
	let width = 0;
	let height = 0;
	// A child scale snaps relative to the enclosing layer. Its measured
	// bounds already contain that origin, so only subtract it on the first step.
	const baseY = text?.pivotY ?? 0;
	let top = baseY;
	let textParent: DOMRect | null = null;
	let parentLayer: Element | null = null;
	// A restarted walk still measures translations above the capture root.
	const origin = offset && 'pendingX' in offset ? offset : null;
	let pendingX = origin ? (origin.pendingX ?? 0) : (offset?.x ?? 0);
	let pendingY = origin ? (origin.pendingY ?? 0) : (offset?.y ?? 0);
	for (let i = transforms.length - 1; i >= 0; i--) {
		const transform = transforms[i];
		const bounds = transform.boundingClientRect!;
		const parent = text ? textParent : transforms[i + 1]?.boundingClientRect;

		const {insets} = transform;
		// Percent translations and the pivot use the same unsnapped
		// reference box. Perspective origins still use the border box.
		const reference =
			snapLayers && insets
				? new DOMRect(
						insets.left,
						insets.top,
						Math.max(0, bounds.width - insets.left - insets.right),
						Math.max(0, bounds.height - insets.top - insets.bottom),
					)
				: bounds;
		// Resolve percentages against the measured box before classifying
		// the layer. Serialized rotation coefficients can hide cancellation.
		let operations = transform.matrices;
		if (snapLayers && transform.unresolved) {
			operations = operations.slice();
			const last = operations.length - 1;
			operations[last] = resolveProjectedTransform(
				transform.unresolved,
				reference,
				operations[last],
				transform.element.currentCSSZoom ?? 1,
			);
		}

		if (snapLayers) {
			// Individual translate is still present in getBoundingClientRect.
			// Only the layout part of each offset is snapped.
			const {dx, dy} = getIndividualTranslation(
				transform.translate,
				reference.width,
				reference.height,
				transform.translate ? (transform.element.currentCSSZoom ?? 1) : 1,
			);
			// Individual translations are already in the measured bounds. Carry
			// them through translation-only wrappers until the next snapped layer.
			// A tilted plane already includes its translation in the cutout.
			// An intermediate opacity layer only inherits the raster grid.
			if (!origin?.includesTranslation || transform.element !== origin.root) {
				pendingX += dx;
				pendingY += dy;
			}

			const translation = text ? getTranslation(operations) : null;
			if (translation) {
				matrix.translateSelf(translation.e, translation.f);
				continue;
			}

			// Scroll moves a scaled layer after its layout offset has snapped.
			if (scrollBetween) {
				pendingY -= scrollBetween(transform.element, parentLayer);
				parentLayer = transform.element;
			}

			if (text) textParent = bounds;
			// Subtracting two float bounds with a shared translation can put
			// a half-pixel layout offset just below the rounding boundary, even
			// when the parent's translation is already part of the cutout.
			const parentX = parent?.left ?? origin?.x ?? 0;
			const parentY = parent?.top ?? origin?.y ?? baseY;
			const precise = text || transforms[0].element instanceof SVGSVGElement;
			const snapX =
				precise || pendingX || !Number.isInteger(parentX * 64)
					? snapTextOffset
					: Math.round;
			const snapY =
				precise || pendingY || !Number.isInteger(parentY * 64)
					? snapTextOffset
					: Math.round;
			// Preserve both edges inside the snapped parent. Rounding just the
			// start of a fractional box can open a gap to its next sibling.
			if (
				i === 0 &&
				!text &&
				transform.element instanceof HTMLElement &&
				operations.every((m) => m.isIdentity)
			) {
				localLayout = new DOMRect(
					left + bounds.left - parentX,
					top + bounds.top - parentY,
					bounds.width,
					bounds.height,
				);
			}

			const snappedX = snapX(bounds.left - parentX - pendingX);
			const snappedY = snapY(bounds.top - parentY - pendingY);
			// Snap both edges in the parent grid before applying the transform.
			// A fractional start and size can cross a pixel boundary together.
			if (i === 0 && !text) {
				width = snapX(bounds.right - parentX - pendingX) - snappedX;
				height = snapY(bounds.bottom - parentY - pendingY) - snappedY;
			}

			left += snappedX + pendingX;
			top += snappedY + pendingY;
			pendingX = 0;
			pendingY = 0;
		} else {
			left = bounds.left;
			top = bounds.top;
		}

		const pivot = snapLayers
			? projectedPivot(transform, reference)
			: getInternalTransformOrigin(transform);
		const x = left + pivot.x;
		const y = top + pivot.y;
		for (const operation of operations) {
			matrix.multiplySelf(
				new DOMMatrix().translate(x, y).multiply(operation).translate(-x, -y),
			);
		}
	}

	const sourceRect = transforms[0].boundingClientRect!;
	if (text) {
		// A translated baseline snaps before the translation is applied.
		// The glyph ranges still include individual translate properties.
		if (textParent) {
			matrix.translateSelf(left - textParent.left, top - textParent.top);
			// Scroll below the last scale moves glyphs without moving its pivot.
			if (scrollBetween && parentLayer)
				pendingY -= scrollBetween(transforms[0].element, parentLayer);
			if (origin) {
				matrix.e += origin.x;
				matrix.f += origin.y;
			}

			text.layerTop = textParent.top + pendingY;
		} else if (
			text.layerTop !== null ||
			!Number.isInteger(matrix.f + pendingY)
		) {
			// Individual translations already appear in the measured glyph rect.
			text.layerTop = baseY + pendingY;
		}

		return {
			matrix,
			dimensions: sourceRect,
			localLayout,
			layerOffset: textParent
				? {x: textParent.left - left, y: textParent.top - top}
				: null,
		};
	}

	const dimensions = snapLayers
		? new DOMRect(left, top, width, height)
		: sourceRect;
	return {matrix, dimensions, localLayout};
};

// Scroll displacement is already in the measured bounds. Snapping it as
// layout would make a continuously scrolled plane jump between CSS pixels.
type ScrollAxis = 'vertical' | 'horizontal';
export const getScrollOffset = (node: Element, axis: ScrollAxis) => {
	const offset = axis === 'vertical' ? node.scrollTop : node.scrollLeft;
	if (!offset) return 0;
	// Chromium stores the displacement in zoomed layout coordinates as a float.
	return Math.fround(offset * (node.currentCSSZoom ?? 1));
};

export const hasOwnFractionalScroll = (node: Element, axis: ScrollAxis) =>
	!Number.isInteger(getScrollOffset(node, axis));

// A sticky box only cancels scrolling at its nearest scrollport, and
// only on the axis that reached an inset. Keep normal flow before that.
const pinnedOnAxis = (
	node: HTMLElement,
	scroller: Element,
	style: CSSStyleDeclaration,
	axis: ScrollAxis,
) => {
	const vertical = axis === 'vertical';
	const startEdge = vertical ? 'top' : 'left';
	const endEdge = vertical ? 'bottom' : 'right';
	if (style[startEdge] === 'auto' && style[endEdge] === 'auto') return false;
	for (
		let parent = node.parentElement;
		parent && parent !== scroller;
		parent = parent.parentElement
	) {
		const {overflowY, overflowX, display} = getComputedStyle(parent);
		const overflow = vertical ? overflowY : overflowX;
		if (display !== 'contents' && overflow !== 'visible' && overflow !== 'clip')
			return false;
	}

	const zoom = scroller.currentCSSZoom ?? 1;
	const start =
		scroller.getBoundingClientRect()[startEdge] +
		(vertical ? scroller.clientTop : scroller.clientLeft) * zoom;
	const size = (vertical ? scroller.clientHeight : scroller.clientWidth) * zoom;
	const bounds = node.getBoundingClientRect();
	const atInset = (value: string, distance: number) => {
		if (value === 'auto') return false;
		const factor = node.currentCSSZoom ?? 1;
		const inset =
			resolveLengthPercentage({value, percentageBasis: size / factor}) * factor;
		return Math.abs(inset - distance) < 1 / 64;
	};

	return (
		atInset(style[startEdge], bounds[startEdge] - start) ||
		atInset(style[endEdge], start + size - bounds[endEdge])
	);
};

// Only inspect positioning when an ancestor actually scrolls. A fixed or
// absolute descendant can escape intermediate scroll containers.
export const scrollMovesElement = (
	element: Element,
	scroller: Element,
	axis: ScrollAxis,
) => {
	for (
		let node: Element | null = element;
		node && node !== scroller;
		node = node.parentElement
	) {
		if (!(node instanceof HTMLElement)) continue;
		const style = getComputedStyle(node);
		const {position} = style;
		if (position === 'sticky' && pinnedOnAxis(node, scroller, style, axis))
			return false;
		if (position !== 'fixed' && position !== 'absolute') continue;
		const {offsetParent} = node;
		if (!offsetParent || !scroller.contains(offsetParent)) return false;
	}

	return true;
};

export const hasFractionalScroll = (
	element: Element,
	root: Element,
	axes: ScrollAxis | 'both',
) => {
	for (let node = element.parentElement; node; node = node.parentElement) {
		if (
			(axes !== 'horizontal' &&
				hasOwnFractionalScroll(node, 'vertical') &&
				scrollMovesElement(element, node, 'vertical')) ||
			(axes !== 'vertical' &&
				hasOwnFractionalScroll(node, 'horizontal') &&
				scrollMovesElement(element, node, 'horizontal'))
		)
			return true;
		if (node === root) break;
	}

	return false;
};

const temporarilySet = (
	parent: HTMLElement | SVGElement,
	key: string,
	replacement: string,
) => {
	const parentStyle = parent.style;
	const value = parentStyle.getPropertyValue(key);
	const priority = parentStyle.getPropertyPriority(key);
	parentStyle.setProperty(key, replacement, 'important');
	return () => {
		// Flush restored transforms while transitions are still disabled.
		getComputedStyle(parent).getPropertyValue('transform');
		parentStyle.setProperty(key, value, priority);
	};
};

const suspendTransitions = (parent: HTMLElement | SVGElement) => {
	const parentStyle = parent.style;
	// A partially overridden var() shorthand can return empty strings for both
	// the shorthand and pending longhands. Never overwrite those declarations.
	const property = parentStyle.getPropertyValue('transition-property');
	const pendingProperty =
		!property && Array.from(parentStyle).includes('transition-property');
	if (
		!parent.hasAttribute('style') ||
		(pendingProperty && !parentStyle.getPropertyValue('transition'))
	) {
		if (
			parentStyle.getPropertyPriority('transition-property') === 'important'
		) {
			const style = getComputedStyle(parent);
			if (
				parentStyle.transitionDuration &&
				style.transitionDelay
					.split(',')
					.every((delay) => parseFloat(delay) <= 0)
			) {
				return temporarilySet(parent, 'transition-duration', '0s');
			}

			if (parentStyle.transitionDelay) {
				const duration = Math.max(
					...style.transitionDuration
						.split(',')
						.map((value) => parseFloat(value)),
				);
				return temporarilySet(parent, 'transition-delay', -duration + 's');
			}

			return null;
		}

		return temporaryRule(
			parent,
			'transition-property:none!important',
			(computed) => computed.transitionProperty === 'none',
		);
	}

	const key = pendingProperty ? 'transition' : 'transition-property';
	return temporarilySet(parent, key, 'none');
};

export const calculateTransforms = ({
	layoutTranslation: inheritedTranslation,
	paint,
	textMeasurement,
	element,
	rootElement,
	transformStyleCache,
	isolated,
}: {
	element: HTMLElement | SVGElement;
	rootElement: HTMLElement | SVGElement;
	transformStyleCache: TransformStyleCache;
	isolated: boolean;
	layoutTranslation: InternalState['layoutTranslation'] | null;
	paint: Pick<InternalState, 'displayList' | 'layerEffects'> | null;
	textMeasurement: TextMeasurement | null;
}) => {
	const applied =
		paint?.layerEffects?.element === element ? paint.layerEffects : null;
	// The root of a temporary surface has already contributed its transform
	// to the outer pass. Resolve it locally, and reuse the authored path
	// for every box below it. Measurement spans join at their first real box.
	const command = paint?.displayList?.boxes.get(element);
	let chain = command?.transform ?? null;
	let parent: HTMLElement | SVGElement | null = element;
	const transforms: Transform[] = [];
	const toReset: (() => void)[] = [];
	let pathMeasurements: MotionPathMeasurement[] | undefined;

	let hasCssTransform = false;
	let filterRoot: Element | null = null;
	let hasMotionPath = false;
	let hasFilter = false;
	let clipsText = false;
	let elementComputedStyle = getComputedStyle(element);
	const {
		opacity,
		maskImageValue,
		maskImageInfo,
		svgClip,
		filterForPrecompositing,
		blendMode,
	} = resolveSourceEffects({
		element,
		style: elementComputedStyle,
		effects: command?.effects ?? null,
		applied,
		isolated,
		measureText: textMeasurement !== null,
	});
	// CSS applies perspective to the children, and further down only while 3D is preserved.
	let inheritsPerspective = true;
	while (parent) {
		const link: TransformNode | null =
			chain ?? paint?.displayList?.boxes.get(parent)?.transform ?? null;
		const next: HTMLElement | SVGElement | null = link
			? (link.parent?.node ?? null)
			: parent.parentElement;
		chain = link?.parent ?? null;
		const recorded = parent === rootElement ? null : link;
		const cachedTransformStyle = recorded ?? transformStyleCache.get(parent);
		if (cachedTransformStyle?.backgroundClip.includes('text')) clipsText = true;
		// Cached ancestors may skip the rest of the transform walk, but a
		// filter still establishes local coordinates for descendant text.
		if (cachedTransformStyle?.filtered) hasFilter = true;
		const shouldReadComputedStyle =
			parent === element || cachedTransformStyle === undefined;

		// Cached ancestors without a transform need no style writes. Changing
		// transition on a plain wrapper can activate [style] selectors and
		// invalidates style for each descendant. A flat wrapper still stops
		// perspective from propagating through the group.
		if (
			!shouldReadComputedStyle &&
			!hasAnyTransformCssValue(cachedTransformStyle) &&
			cachedTransformStyle.translate === 'none' &&
			cachedTransformStyle.offsetPath === 'none' &&
			cachedTransformStyle.perspective === 'none'
		) {
			if (cachedTransformStyle.display !== 'contents')
				inheritsPerspective &&= cachedTransformStyle.preserves3d;
			if (parent === rootElement) break;
			parent = next;
			continue;
		}

		const originalSvgStyle =
			parent === element && element instanceof SVGSVGElement
				? element.getAttribute('style')
				: null;
		const originallyAbsentStyle = !parent.hasAttribute('style');
		const initialStyle =
			parent === element
				? elementComputedStyle
				: shouldReadComputedStyle
					? getComputedStyle(parent)
					: null;
		// A transition override can itself activate attribute selectors. Only
		// neutralize transitions that can run while measuring this element.
		const hasTransitions = initialStyle
			? initialStyle.transitionDuration !== '0s' ||
				initialStyle.transitionDelay !== '0s'
			: cachedTransformStyle!.hasTransitions;
		const restoreTransition = hasTransitions
			? suspendTransitions(parent)
			: null;
		const computedStyle =
			initialStyle && restoreTransition
				? getComputedStyle(parent)
				: initialStyle;
		const transformStyle =
			recorded ??
			(computedStyle === null
				? cachedTransformStyle!
				: snapshotTransformStyle(computedStyle, parent, hasTransitions));

		if (computedStyle !== null) {
			if (transformStyle.filtered) hasFilter = true;
			if (transformStyle.backgroundClip.includes('text')) clipsText = true;
			if (!recorded) transformStyleCache.set(parent, transformStyle);
		}

		if (parent === element) {
			if (computedStyle === null) {
				throw new Error('Element computed style not found');
			}

			elementComputedStyle = computedStyle;
			// A replay consumes group effects in the painter. Editing the HTML
			// style attribute here would change selector matches and inherited
			// values. Standalone SVG and raw DOM measurements still need actual
			// overrides, including for authored !important declarations.
			const overrides: [string, string][] = [];
			if (!paint || !(element instanceof HTMLElement)) {
				if (maskImageValue)
					overrides.push(
						['mask-image', 'none'],
						['-webkit-mask-image', 'none'],
					);
				if (svgClip) {
					overrides.push(['clip-path', 'none']);
					if (computedStyle.transformStyle === 'preserve-3d')
						overrides.push(['transform-style', 'flat']);
				}

				if (blendMode !== null) overrides.push(['mix-blend-mode', 'normal']);
				if (filterForPrecompositing) overrides.push(['filter', 'opacity(1)']);
			}

			// The standalone SVG loses the root effects during capture. Only direct
			// children can inherit them from the root, including via stylesheet rules.
			const childEffects: {
				child: SVGElement;
				index: number;
				property: string;
				value: string;
			}[] = [];
			if (filterForPrecompositing && element instanceof SVGSVGElement) {
				const inheritedEffects = overrides
					.filter(([name]) => name === 'clip-path' || name === 'filter')
					.map(([property]) => ({
						property,
						value: computedStyle.getPropertyValue(property),
					}));
				for (const [index, child] of Array.from(element.children).entries()) {
					if (!(child instanceof SVGElement)) continue;
					const childStyle = getComputedStyle(child);
					for (const effect of inheritedEffects) {
						if (childStyle.getPropertyValue(effect.property) === effect.value)
							childEffects.push({index, child, ...effect});
					}
				}
			}

			const {style} = parent;
			// A zero duration or negative delay prevents new transitions, but
			// doesn't displace a running transition with the same destination.
			const resumeEffects =
				overrides.length && hasTransitions
					? suspendSamples(
							parent,
							overrides.map(([property]) => property),
						)
					: null;

			const cancelTransitions =
				overrides.length && hasTransitions && !restoreTransition
					? trackProbeTransitions(parent, new Map(overrides))
					: null;
			// Mark every override as animated before writing the important values.
			// Cancelling a transition alone still dispatches transitionrun in Chrome.
			let maskingAnimation: Animation | null = null;
			if (cancelTransitions) {
				const frame: Keyframe = {};
				for (const [name, value] of overrides) {
					const key = name.replace(/-([a-z])/g, (_, letter: string) =>
						letter.toUpperCase(),
					);
					frame[key] = value;
				}

				maskingAnimation = new Animation(
					new KeyframeEffect(parent, [frame, frame], {
						duration: 1,
						fill: 'both',
					}),
					parent.ownerDocument.timeline,
				);
				maskingAnimation.currentTime = 0;
			}

			const originals = overrides.map(([property]) => ({
				property,
				value: style.getPropertyValue(property),
				priority: style.getPropertyPriority(property),
			}));
			for (const [property, value] of overrides) {
				style.setProperty(property, value, 'important');
			}

			if (filterForPrecompositing && element instanceof SVGSVGElement) {
				const inherited = childEffects.filter(
					({child, property, value}) =>
						getComputedStyle(child).getPropertyValue(property) !== value,
				);
				if (inherited.length || element.querySelector('style, clipPath')) {
					const previous = svgInheritedEffects.get(element);
					svgInheritedEffects.set(element, {
						rootStyle: previous ? previous.rootStyle : originalSvgStyle,
						children: inherited,
					});
					toReset.push(() => {
						if (previous) svgInheritedEffects.set(element, previous);
						else svgInheritedEffects.delete(element);
					});
				}
			}

			cancelTransitions?.();

			toReset.push(() => {
				for (const {property, value, priority} of originals) {
					style.setProperty(property, value, priority);
				}

				cancelTransitions?.();
				maskingAnimation?.cancel();
				resumeEffects?.();
			});
		}

		if (parent !== element && transformStyle.display !== 'contents') {
			if (
				inheritsPerspective &&
				canApplyCssTransforms({
					computedStyle: transformStyle,
					element: parent,
				}) &&
				transformStyle.perspective !== 'none' &&
				transforms.some((t) => t.matrices.some((matrix) => !matrix.is2D))
			) {
				transforms.push({
					element: parent,
					perspective: true,
					insets: null,
					translate: null,
					unresolved: null,
					transformOrigin: transformStyle.perspectiveOrigin,
					boundingClientRect: null,
					matrices: [
						inLayoutPixels(
							makeDOMMatrix(`perspective(${transformStyle.perspective})`),
							parent.currentCSSZoom ?? 1,
						),
					],
				});
			}

			inheritsPerspective &&= transformStyle.preserves3d;
		}

		const motionPath = Boolean(
			transformStyle.offsetPath && transformStyle.offsetPath !== 'none',
		);

		const translateZ = getIndividualTranslateZ(transformStyle.translate);
		const transformable = canApplyCssTransforms({
			computedStyle: transformStyle,
			element: parent,
		});
		hasMotionPath ||= transformable && motionPath;
		const hasApplicableTransformCssValue =
			transformable &&
			(hasAnyTransformCssValue(transformStyle) ||
				translateZ !== 0 ||
				motionPath);
		const translate =
			transformable &&
			transformStyle.translate &&
			transformStyle.translate !== 'none'
				? transformStyle.translate
				: null;
		hasCssTransform ||= hasApplicableTransformCssValue;
		if (hasApplicableTransformCssValue || translate !== null)
			filterRoot ??= parent;
		if (
			hasApplicableTransformCssValue ||
			parent === element ||
			translate !== null
		) {
			const toParse =
				hasApplicableTransformCssValue && hasTransformCssValue(transformStyle)
					? transformStyle.transform
					: undefined;
			const matrix =
				toParse && transformStyle.matrix instanceof DOMMatrixReadOnly
					? DOMMatrix.fromMatrix(transformStyle.matrix)
					: makeDOMMatrix(toParse);

			// Mixed priorities can leave both the pending offset shorthand and
			// its path unserializable. Mask the path without editing that declaration.
			let pathOverride: KeyframeEffect | null = null;
			// A transition is attached to the longhand even for offset:var(...).
			// Changing its destination would cancel it. Override only the samples.
			const sampledPath =
				motionPath && hasTransitions ? pathTransition(parent) : null;
			if (sampledPath) {
				const frames = sampledPath.getKeyframes();
				toReset.push(() => sampledPath.setKeyframes(frames));
				setPathSample(sampledPath, 'none');
			}

			const pendingPath =
				!sampledPath &&
				motionPath &&
				!parent.style.getPropertyValue('offset-path') &&
				!parent.style.getPropertyValue('offset') &&
				Array.from(parent.style).includes('offset-path');
			if (pendingPath) {
				pathOverride = new KeyframeEffect(
					parent,
					[{offsetPath: 'none'}, {offsetPath: 'none'}],
					{duration: 1, fill: 'both'},
				);
				const animation = new Animation(
					pathOverride,
					parent.ownerDocument.timeline,
				);
				animation.currentTime = 0;
				toReset.push(() => animation.cancel());
			}

			const {scale, rotate} = transformStyle;
			const additionalMatrices: DOMMatrix[] = [];

			// The order of transformations is:
			// 1. Translate --> We only have to consider Z since X and Y change getClientBoundingRect()
			// 2. Rotate
			// 3. Scale
			// 4. Motion path
			// 5. CSS "transform"
			if (hasApplicableTransformCssValue && translateZ !== 0) {
				additionalMatrices.push(
					new DOMMatrix().translate(
						0,
						0,
						translateZ * (parent.currentCSSZoom ?? 1),
					),
				);
			}

			if (
				hasApplicableTransformCssValue &&
				rotate !== '' &&
				rotate !== 'none'
			) {
				additionalMatrices.push(makeDOMMatrix(`rotate(${rotate})`));
			}

			if (hasApplicableTransformCssValue && scale !== '' && scale !== 'none') {
				additionalMatrices.push(makeDOMMatrix(`scale(${scale})`));
			}

			if (hasApplicableTransformCssValue && motionPath) {
				const motion = new DOMMatrix();
				pathMeasurements ??= [];
				pathMeasurements.push({
					useAnimation: hasTransitions && !restoreTransition,
					element: parent,
					path: transformStyle.offsetPath,
					matrix: motion,
					sampledPath,
					pathOverride,
				});
				additionalMatrices.push(motion);
			}

			additionalMatrices.push(
				toParse ? inLayoutPixels(matrix, parent.currentCSSZoom ?? 1) : matrix,
			);

			// An identity transform still creates a containing block. Keep it
			// in the transform chain without activating [style] selectors.
			// Serialized matrices can round a small transform to identity.
			const alreadyNeutral =
				transformStyle.matrix instanceof DOMMatrixReadOnly &&
				transformStyle.matrix.isIdentity &&
				!motionPath &&
				translateZ === 0 &&
				scale === 'none' &&
				rotate === 'none';
			// Chromium paints the ancestor's text mask at the original layout
			// position. Only the visible foreground follows a descendant translate.
			const resetTranslation = Boolean(
				translate &&
				translateZ === 0 &&
				parent !== rootElement &&
				textMeasurement?.onlyBackgroundClipText &&
				/Chrome\/|Chromium\//.test(
					element.ownerDocument.defaultView?.navigator.userAgent ?? '',
				),
			);
			if (
				(hasApplicableTransformCssValue && !alreadyNeutral) ||
				resetTranslation
			) {
				toReset.push(
					resetTransforms(
						parent,
						transformStyle,
						motionPath && !pathOverride && !sampledPath,
						{
							resetTranslation,
							hasTransitions,
							useAnimation:
								(hasTransitions && !restoreTransition) ||
								(Boolean(paint) && originallyAbsentStyle && !motionPath),
						},
					),
				);
			}

			transforms.push({
				element: parent,
				perspective: false,
				insets: transformStyle.insets,
				transformOrigin: transformStyle.transformOrigin,
				unresolved:
					toParse &&
					transformStyle.matrix &&
					!(transformStyle.matrix instanceof DOMMatrixReadOnly)
						? transformStyle.matrix
						: null,
				translate: resetTranslation ? null : translate,
				boundingClientRect: null,
				matrices: additionalMatrices,
			});
		}

		const parentRef = parent;
		toReset.push(() => {
			restoreTransition?.();
			// Leave unrelated authored updates intact and preserve explicit style="".
			if (originallyAbsentStyle && parentRef.getAttribute('style') === '') {
				parentRef.removeAttribute('style');
			}
		});

		if (parent === rootElement) {
			break;
		}

		parent = next;
	}

	let translatedTextPath = false;
	if (pathMeasurements) {
		// An important pending shorthand can outrank the animation. Its
		// rotation would contaminate every descendant's measured tangent.
		// Keep the whole path chain in the bounds if any reset failed.
		const keepPaths = pathMeasurements.some(
			({element: target, pathOverride}) =>
				pathOverride && getComputedStyle(target).offsetPath !== 'none',
		);
		for (const measurement of pathMeasurements) {
			if (keepPaths) enableMotionPath(measurement);
			else measureMotionPath(measurement);
		}

		// A resolved translation can use the same layout baseline as ordinary
		// translated text. Leave rotated and unresolved path chains alone.
		translatedTextPath =
			!keepPaths &&
			transforms.every((t) => getTranslation(t.matrices) !== null) &&
			pathMeasurements.every((t) => getTranslation([t.matrix]) !== null);
	}

	// Chromium paints an ancestor's text mask at layout positions. Only
	// the foreground follows descendant translations and motion paths.
	// Keep the root transform and leave mixed or unresolved paths alone.
	const layoutMask =
		textMeasurement?.onlyBackgroundClipText &&
		/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		(pathMeasurements
			? translatedTextPath
			: transforms.every((t) => getTranslation(t.matrices) !== null));
	for (const transform of transforms) {
		transform.boundingClientRect = transform.element.getBoundingClientRect();
		if (layoutMask && transform.element !== rootElement) {
			// Do not mutate shared matrices or reapply a percentage translation.
			transform.matrices = [new DOMMatrix()];
			transform.unresolved = null;
		}
	}

	const dimensions = transforms[0].boundingClientRect!;
	const nativeTransformOrigin = getInternalTransformOrigin(transforms[0]);

	// The temporary span has no paint layer of its own. Keep translations
	// fractional, and snap only the layout origins of rotated or scaled layers.
	// Upscaling and pure translations preserve the CSS baseline inside
	// a filter. Transformed groups may have their own local origin.
	// Layer restrictions apply to every descendant. Scroll displacement
	// depends on each glyph's containing block and sticky position.
	const translatedLayer = (inherited: boolean) =>
		(hasCssTransform || inherited) &&
		transforms.every((t) => getTranslation(t.matrices) !== null);
	const canSnapLayer = (upscaled: boolean | null, inherited: boolean) =>
		!textMeasurement?.disableTextSnap &&
		(!hasFilter ||
			((upscaled ?? textMeasurement?.upscaled) === true && !hasCssTransform) ||
			translatedLayer(inherited)) &&
		(!hasMotionPath || translatedTextPath) &&
		/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		transforms.every((t) => t.matrices.every((m) => m.is2D));
	// Keep the scale origin across intermediate surfaces. Only the glyph
	// knows whether it escapes a scroller through fixed positioning. X depends on
	// every horizontal scroller between the glyph and the capture root.
	const verticalRoot =
		textMeasurement && textMeasurement.pivotY !== null
			? (textMeasurement.pivotRoot ?? rootElement)
			: (textMeasurement?.scrollRoot ?? rootElement);
	const canSnapText = () => {
		if (!canSnapLayer(null, textMeasurement?.translatedTextLayer ?? false))
			return false;
		if (
			!hasCssTransform ||
			transforms.every((t) => getTranslation(t.matrices) !== null)
		)
			return (
				(textMeasurement && textMeasurement.pivotY !== null) ||
				!hasFractionalScroll(element, verticalRoot, 'vertical')
			);
		const horizontalRoot = textMeasurement?.scrollRoot ?? rootElement;
		if (horizontalRoot === verticalRoot)
			return !hasFractionalScroll(element, verticalRoot, 'both');
		return (
			!hasFractionalScroll(element, verticalRoot, 'vertical') &&
			!hasFractionalScroll(element, horizontalRoot, 'horizontal')
		);
	};

	// A translation-only root preserves the CSS baseline even when opacity
	// moves plain text or a clipped foreground into its own layer.
	if (
		textMeasurement?.upscaled &&
		(!hasCssTransform ||
			transforms.every((t) => getTranslation(t.matrices) !== null)) &&
		canSnapText()
	) {
		textMeasurement.layerTop = 0;
	}

	const layerCandidate =
		textMeasurement &&
		transforms.length > 1 &&
		transforms[0].matrices.every((m) => m.isIdentity);
	const textLayers = layerCandidate && canSnapText() ? textMeasurement : null;

	const needsEffectPrecomposition =
		maskImageInfo !== null ||
		svgClip !== null ||
		filterForPrecompositing !== null ||
		blendMode !== null ||
		isolated;
	// Chromium snaps the canvas (or outer SVG viewport) and the layout
	// origin of each rotating layer before applying the transform. Rounding
	// only the draw destination leaves the pivot on a different grid.
	const canvas = element instanceof HTMLCanvasElement;
	const outerSvg = element instanceof SVGSVGElement && !element.ownerSVGElement;
	const fractionalSize =
		(canvas || outerSvg) &&
		(!Number.isInteger(layoutPixels(dimensions.width)) ||
			!Number.isInteger(layoutPixels(dimensions.height)));
	const snapReplacedBox =
		(outerSvg ||
			(canvas &&
				transforms.some(({matrices}) =>
					matrices.some((m) => m.b !== 0 || m.c !== 0),
				))) &&
		!needsEffectPrecomposition &&
		!hasMotionPath &&
		(element.currentCSSZoom ?? 1) === 1 &&
		(canvas || !fractionalSize) &&
		/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		// An inherited fractional translation can make a fractional layout
		// origin appear integral in the client rect.
		(fractionalSize ||
			!Number.isInteger(inheritedTranslation?.x ?? 0) ||
			!Number.isInteger(inheritedTranslation?.y ?? 0) ||
			transforms.some(
				({boundingClientRect: box, translate}) =>
					translate ||
					(box && (!Number.isInteger(box.x) || !Number.isInteger(box.y))),
			)) &&
		transforms.every((t) => t.matrices.every((m) => m.is2D)) &&
		!hasFractionalScroll(
			element,
			inheritedTranslation?.scrollRoot ?? rootElement,
			'both',
		);
	const {matrix: totalMatrix, dimensions: paintBox} = composeTransforms({
		transforms,
		snapLayers: Boolean(textLayers) || snapReplacedBox,
		text: textLayers,
		scrollBetween: null,
		inherited: snapReplacedBox ? inheritedTranslation : null,
	});

	const scrollBetween = (child: Element, ancestor: Element | null) => {
		const boundary = ancestor ?? verticalRoot;
		if (child === boundary) return 0;
		let y = 0;
		for (let node = child.parentElement; node; node = node.parentElement) {
			const displacement = getScrollOffset(node, 'vertical');
			if (
				!Number.isInteger(displacement) &&
				scrollMovesElement(child, node, 'vertical')
			)
				y += displacement;
			if (node === boundary) break;
		}

		return y;
	};

	// A precomposed scale can leave only translations in this walk.
	// Scroll inside the surface still displaces the local text origin.
	if (
		textMeasurement &&
		textMeasurement.pivotY !== null &&
		canSnapText() &&
		transforms.every((t) => getTranslation(t.matrices) !== null)
	) {
		textMeasurement.layerTop =
			(textMeasurement.layerTop ?? textMeasurement.pivotY) -
			scrollBetween(element, null);
	}

	// Horizontal scrolling keeps X fractional. Axis-aligned scales still
	// need the snapped Y pivot and local baseline, even if their product is 1.
	const snappedYOnly = Boolean(
		layerCandidate &&
		!textLayers &&
		hasCssTransform &&
		canSnapLayer(null, textMeasurement.translatedTextLayer) &&
		transforms.every((t) => t.matrices.every((m) => m.b === 0 && m.c === 0)) &&
		(!hasFractionalScroll(element, verticalRoot, 'vertical') ||
			(totalMatrix.a === 1 &&
				totalMatrix.d === 1 &&
				transforms.some((t) => t.matrices.some((m) => m.d !== 1)))),
	);
	if (snappedYOnly) {
		const vertical = composeTransforms({
			transforms,
			snapLayers: true,
			text: textMeasurement,
			scrollBetween,
			inherited: null,
		});
		totalMatrix.f = vertical.matrix.f;
	}

	// A long, flat plane can still cover many pixels after the inverse scale
	// limit is exceeded. Draw it directly without allocating an unscaled
	// texture. Keep tilted planes and groups on the precomposition path.
	const drawCompressedPlane =
		!totalMatrix.is2D &&
		!needsEffectPrecomposition &&
		totalMatrix.m14 === 0 &&
		totalMatrix.m24 === 0 &&
		totalMatrix.m44 === 1 &&
		totalMatrix.m13 === 0 &&
		totalMatrix.m23 === 0 &&
		totalMatrix.b === 0 &&
		totalMatrix.c === 0 &&
		Math.min(Math.abs(totalMatrix.a), Math.abs(totalMatrix.d)) <
			1 / MAX_SCALE_FACTOR &&
		// Canvas ignores the Z axis. A singular CSS transform must not be
		// revived by drawing just its two-dimensional projection.
		Number.isFinite(totalMatrix.inverse().m11);
	const needs3DTransformViaWebGL = !totalMatrix.is2D && !drawCompressedPlane;

	const layoutTranslation = (
		ancestorsOnly: boolean,
		capturedRoot: Element | null,
	) => {
		let x = 0;
		let y = 0;
		for (const {
			translate,
			boundingClientRect,
			insets,
			element: node,
		} of transforms) {
			if (
				(ancestorsOnly && node === element) ||
				node === capturedRoot ||
				!translate ||
				!boundingClientRect
			)
				continue;

			const zoom = node.currentCSSZoom ?? 1;
			const [tx, ty] = splitAtTopLevel(translate, ' ');
			const width =
				boundingClientRect.width / zoom -
				(insets ? insets.left + insets.right : 0);
			const height =
				boundingClientRect.height / zoom -
				(insets ? insets.top + insets.bottom : 0);
			x +=
				zoom *
				resolveLengthPercentage({
					value: tx,
					percentageBasis: Math.max(0, width),
				});
			if (ty)
				y +=
					zoom *
					resolveLengthPercentage({
						value: ty,
						percentageBasis: Math.max(0, height),
					});
		}

		return {x, y};
	};

	// Both text and isolated opacity layers use the layout origin before
	// applying CSS scale. Keep the original client rect for the layer walk.
	const getSnappedLayer = (
		inherited: {x: number; y: number} | ProjectedOrigin | null,
	) => {
		if (!hasCssTransform || !canSnapText()) return null;
		const measurement = textOrigin(null);
		return composeTransforms({
			transforms,
			snapLayers: true,
			text: measurement,
			scrollBetween: null,
			inherited,
		});
	};

	const restore = () => {
		for (const reset of toReset) reset();
		toReset.length = 0;
	};

	return {
		restore,
		changesPlane: () =>
			transforms[0].matrices.some(
				(m) => m.m13 !== 0 || m.m23 !== 0 || m.m43 !== 0,
			),
		ownTransformOnly:
			!hasMotionPath &&
			transforms.length === 1 &&
			transforms[0].element === element &&
			!transforms[0].translate,
		dimensions: snapReplacedBox ? paintBox : dimensions,

		hasTextEffect: hasFilter || clipsText,
		translatedLayer,
		canSnapLayer,
		snappedYOnly,
		// Measure the separate line boxes while ancestor transforms are removed.
		// Their union includes the space between lines and text outside the span.
		inlineFragments:
			elementComputedStyle.display === 'inline' &&
			(((elementComputedStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
				elementComputedStyle.outlineStyle === 'solid' ||
				elementComputedStyle.boxShadow !== 'none') &&
				elementComputedStyle.backgroundImage === 'none' &&
				elementComputedStyle.backgroundClip === 'border-box') ||
				(elementComputedStyle.backgroundImage.includes('gradient(') &&
					!elementComputedStyle.backgroundClip.includes('text'))) &&
			elementComputedStyle.borderWidth === '0px'
				? element.getClientRects()
				: null,
		canSnapText,
		getVerticalTextTranslation: () => {
			const [layer] = transforms;
			if (
				transforms.length !== 1 ||
				!layer ||
				(!hasCssTransform && !layer.translate) ||
				hasMotionPath ||
				!getTranslation(layer.matrices) ||
				!layer.boundingClientRect
			)
				return null;
			const {width, height} = layer.boundingClientRect;
			const inset = layer.insets;
			return getIndividualTranslation(
				layer.translate,
				inset ? Math.max(0, width - inset.left - inset.right) : width,
				inset ? Math.max(0, height - inset.top - inset.bottom) : height,
				layer.element.currentCSSZoom ?? 1,
			);
		},
		getScaledTextOrigin: (pivotY: number | null) => {
			if (
				!hasCssTransform ||
				!canSnapLayer(null, false) ||
				!transforms.some((t) => t.matrices.some((m) => m.d !== 1)) ||
				!transforms.every((t) =>
					t.matrices.every((m) => m.b === 0 && m.c === 0),
				)
			)
				return null;
			const measurement = textOrigin(pivotY);
			const {matrix} = composeTransforms({
				transforms,
				snapLayers: true,
				text: measurement,
				scrollBetween: hasFractionalScroll(element, rootElement, 'vertical')
					? scrollBetween
					: null,
				inherited: null,
			});
			if (measurement.layerTop === null) return null;
			return {top: measurement.layerTop, offset: matrix.f - totalMatrix.f};
		},
		getTextAncestorY: () => {
			if (!transforms.some((t) => t.element !== element && t.translate))
				return 0;
			const ancestors = transforms.filter((t) => t.element !== element);
			if (!ancestors.every((t) => getTranslation(t.matrices) !== null))
				return 0;
			const measurement = textOrigin(null);
			// A cancelling transform can leave zero net motion while glyph
			// bounds still include the individual translate.
			measurement.layerTop = 0;
			composeTransforms({
				transforms: ancestors,
				snapLayers: true,
				text: measurement,
				scrollBetween: null,
				inherited: null,
			});
			return measurement.layerTop ?? 0;
		},
		// Wrapped text is painted as block content without a measurement span.
		// Resolve its layer origin only when the SVG text path is actually used.
		getTextMatrix: (origin: ProjectedOrigin | null = null) =>
			getSnappedLayer(origin)?.matrix ?? null,
		getSnappedLayer,
		// The layer supplying the zoom may sit above layout-only wrappers.
		// Its background and clip determine edge coverage for the bitmap.
		getCanvasZoomHost: () => {
			if (hasMotionPath) return null;
			let host: Element | null = null;
			for (const layer of transforms) {
				if (layer.translate || layer.perspective || layer.unresolved)
					return null;
				if (layer.matrices.every((m) => m.isIdentity)) continue;
				if (host || layer.element === element) return null;
				host = layer.element;
			}

			return host;
		},
		hasTransformedClip: ({includeSelf}: {includeSelf: boolean}) =>
			transforms.some((layer) => {
				if (!includeSelf && layer.element === element) return false;
				const overflow =
					paint?.displayList?.boxes.get(layer.element)?.transform.overflow ??
					transformStyleCache.get(layer.element)?.overflow;
				return (
					(overflow === 'hidden' || overflow === 'clip') &&
					layer.matrices.some((m) => !m.isIdentity)
				);
			}),
		hasMatrixTranslation: () =>
			transforms.some(({matrices}) =>
				matrices.some(({e, f}) => e !== 0 || f !== 0),
			),
		hasIndividualTranslation: () =>
			transforms.some((layer) => Boolean(layer.translate)),
		getProjectedFillGeometry: (
			origin: ProjectedOrigin | {x: number; y: number} | null,
		) =>
			// Preserve fractional motion on the card and its ancestors.
			!hasMotionPath &&
			(origin ||
				transforms.some(
					({boundingClientRect, translate, unresolved, insets}) => {
						if (unresolved || translate || insets) return true;
						const {x, y, width, height} = boundingClientRect!;
						return (
							!Number.isInteger(x) ||
							!Number.isInteger(y) ||
							!Number.isInteger(width) ||
							!Number.isInteger(height)
						);
					},
				)) &&
			!hasFractionalScroll(element, rootElement, 'both')
				? composeTransforms({
						transforms,
						snapLayers: true,
						text: null,
						scrollBetween: null,
						inherited: origin,
					})
				: {matrix: totalMatrix, dimensions, localLayout: null},
		totalMatrix,
		hasCssTransform,
		// Even translate: 0 establishes a local SVG filter region in WebKit.
		filterRoot,
		// Individual translations are still present in the measured bounds.
		// Snap only the layout edges and preserve the fractional paint offset.
		// The layer root will measure its own translation again.
		getOuterTranslation: (origin: ProjectedOrigin | null) =>
			layoutTranslation(true, origin?.includesTranslation ? origin.root : null),
		snapGradientBox: (
			box: DOMRect,
			capture: DOMRect,
			inherited: {x: number; y: number; scrollRoot: Element | null},
			origin: ProjectedOrigin | null = null,
		) => {
			// Snap in layout space even when the layer starts between CSS pixels.
			const local = layoutTranslation(
				false,
				origin?.includesTranslation ? origin.root : null,
			);
			// Capturing an opacity layer can absorb a fractional transform
			// into its cutout. Preserve that displacement after snapping.
			let x = local.x + inherited.x + (origin?.pendingX ?? 0) - capture.left;
			let y = local.y + inherited.y + (origin?.pendingY ?? 0) - capture.top;

			// Measured bounds include scroll offsets outside precomposed layers.
			const scrollRoot = inherited.scrollRoot ?? rootElement;
			// Restore the layout origin before rounding either edge.
			// Positioned descendants skip scroll containers between them and
			// their containing block. A viewport-fixed element has no offsetParent.
			let stickyX = false;
			let stickyY = false;
			let keepX = false;
			let keepY = false;
			let child: Element = element;
			while (child !== scrollRoot) {
				const position =
					paint?.displayList?.boxes.get(child)?.transform.position ??
					transformStyleCache.get(child)?.position ??
					getComputedStyle(child).position;
				if (position === 'sticky') {
					const style = getComputedStyle(child);
					stickyX ||= style.left !== 'auto' || style.right !== 'auto';
					stickyY ||= style.top !== 'auto' || style.bottom !== 'auto';
				}

				const node: Element | null =
					child instanceof HTMLElement &&
					(position === 'fixed' || position === 'absolute')
						? child.offsetParent
						: child.parentElement;
				if (
					!node ||
					(node !== child.parentElement && !scrollRoot.contains(node))
				)
					break;
				child = node;
				const {scrollLeft, scrollTop} = node;
				if (scrollLeft || scrollTop) {
					const zoom = node.currentCSSZoom ?? 1;
					const dx = Math.fround(scrollLeft * zoom);
					const dy = Math.fround(scrollTop * zoom);
					keepX ||= stickyX && !Number.isInteger(dx);
					keepY ||= stickyY && !Number.isInteger(dy);
					x -= dx;
					y -= dy;
				}
			}

			// Sticky constraints can absorb part or all of a fractional scroll.
			// Keep the measured axis when the layout offset cannot be recovered.
			const left = snapTextOffset(box.left - x);
			const top = snapTextOffset(box.top - y);
			return new DOMRect(
				keepX ? box.left : left + x,
				keepY ? box.top : top + y,
				keepX ? box.width : snapTextOffset(box.right - x) - left,
				keepY ? box.height : snapTextOffset(box.bottom - y) - top,
			);
		},
		[Symbol.dispose]: restore,
		nativeTransformOrigin,
		command: command ?? null,
		applied,
		element,
		computedStyle: elementComputedStyle,
		in3DGroup: Boolean(command?.transform.context3d),
		opacity,
		maskImageInfo,
		precompositing: {
			needs3DTransformViaWebGL,
			needsMaskImage: maskImageInfo,
			needsSvgClip: svgClip,
			needsFilterPrecompositing: filterForPrecompositing,
			needsBlendMode: blendMode,
			needsIsolation: isolated,
			needsPrecompositing:
				needs3DTransformViaWebGL || needsEffectPrecomposition,
		},
	};
};
