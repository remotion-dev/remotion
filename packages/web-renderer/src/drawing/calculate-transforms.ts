import {splitAtTopLevel} from './background-image-rect';
import {getSvgClipForPrecompositing} from './clip-path';
import {MAX_SCALE_FACTOR} from './get-pretransform-rect';
import {
	canApplyCssTransforms,
	hasAnyTransformCssValue,
	hasTransformCssValue,
} from './has-transform';
import {preserves3d} from './isolation';
import {makeDOMMatrix} from './make-dom-matrix';
import {
	getMaskImageValue,
	type MaskImageInfo,
	parseMaskImage,
} from './mask-image';
import {parseTransformOrigin} from './parse-transform-origin';
import {needsCjkFilterGroup} from './text/cjk';

/**
 * CSS filters that affect children and require precompositing.
 * drop-shadow must be applied to the composite of parent + children,
 * not to individual draw operations.
 */
const filterRequiresPrecompositing = (filter: string): string | null => {
	if (!filter || filter === 'none') {
		return null;
	}

	// Check for drop-shadow filter - this requires precompositing
	// because the shadow should be based on the composite alpha of parent + children
	if (filter.includes('drop-shadow')) {
		return filter;
	}

	return null;
};

// CSS mix-blend-mode keywords share their names with canvas composite
// operations, except plus-lighter which is called lighter on canvas.
export const getBlendMode = (
	mixBlendMode: string,
): GlobalCompositeOperation | null => {
	switch (mixBlendMode) {
		case 'multiply':
		case 'screen':
		case 'overlay':
		case 'darken':
		case 'lighten':
		case 'color-dodge':
		case 'color-burn':
		case 'hard-light':
		case 'soft-light':
		case 'difference':
		case 'exclusion':
		case 'hue':
		case 'saturation':
		case 'color':
		case 'luminosity':
			return mixBlendMode;
		case 'plus-lighter':
			return 'lighter';
		default:
			return null;
	}
};

type Transform = {
	perspective?: boolean;
	matrices: DOMMatrix[];
	element: Element;
	transformOrigin: string;
	boundingClientRect: DOMRect | null;
};

type TransformStyle = Pick<
	CSSStyleDeclaration,
	| 'display'
	| 'rotate'
	| 'scale'
	| 'transform'
	| 'transformOrigin'
	| 'translate'
	| 'perspective'
	| 'perspectiveOrigin'
> & {matrix: DOMMatrixReadOnly | null; preserves3d: boolean};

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

const getTypedTransformMatrix = (
	element: Element,
): DOMMatrixReadOnly | null => {
	if (
		typeof CSSTransformValue === 'undefined' ||
		!('computedStyleMap' in element)
	)
		return null;
	const value = element.computedStyleMap().get('transform');
	if (!(value instanceof CSSTransformValue)) return null;
	try {
		const matrix = value.toMatrix();
		// Typed OM retains a 3D operation flag even when its coefficients are 2D.
		// Classify geometry without serializing away native coefficient precision.
		if (is2dMatrix(matrix)) {
			return new DOMMatrixReadOnly([
				matrix.a,
				matrix.b,
				matrix.c,
				matrix.d,
				matrix.e,
				matrix.f,
			]);
		}

		return DOMMatrixReadOnly.fromMatrix(matrix);
	} catch (error) {
		// Typed OM cannot convert percentage translations to a pixel matrix.
		if (error instanceof TypeError) return null;
		throw error;
	}
};

const snapshotTransformStyle = (
	computedStyle: CSSStyleDeclaration,
	element: Element,
): TransformStyle => {
	return {
		display: computedStyle.display,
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

const makeTransformResetter = (element: HTMLElement | SVGElement) => {
	const originals = ['transform', 'scale', 'rotate', 'translate'].map(
		(property) => ({
			property,
			value: element.style.getPropertyValue(property),
			priority: element.style.getPropertyPriority(property),
		}),
	);

	return (hasApplicableTransformCssValue: boolean, translate: string) => {
		if (hasApplicableTransformCssValue) {
			element.style.setProperty(
				'transform',
				element instanceof HTMLElement ? 'translateX(0px)' : 'none',
				'important',
			);
			element.style.setProperty('scale', 'none', 'important');
			element.style.setProperty('rotate', 'none', 'important');
			element.style.setProperty(
				'translate',
				splitAtTopLevel(translate.trim(), ' ')
					.filter(Boolean)
					.slice(0, 2)
					.join(' '),
				'important',
			);
		}

		return () => {
			if (hasApplicableTransformCssValue) {
				for (const {property, value, priority} of originals) {
					element.style.setProperty(property, value, priority);
				}
			}
		};
	};
};

const getInternalTransformOrigin = (transform: Transform) => {
	const centerX = transform.boundingClientRect!.width / 2;
	const centerY = transform.boundingClientRect!.height / 2;

	const origin = parseTransformOrigin(transform.transformOrigin) ?? {
		x: centerX,
		y: centerY,
	};

	return origin;
};

const getGlobalTransformOrigin = ({transform}: {transform: Transform}) => {
	const {x: originX, y: originY} = getInternalTransformOrigin(transform);

	return {
		x: originX + transform.boundingClientRect!.left,
		y: originY + transform.boundingClientRect!.top,
	};
};

const composeTransforms = (transforms: Transform[]) => {
	const totalMatrix = new DOMMatrix();
	for (const transform of transforms.slice().reverse()) {
		for (const matrix of transform.matrices) {
			const globalTransformOrigin = getGlobalTransformOrigin({
				transform,
			});

			const transformMatrix = new DOMMatrix()
				.translate(globalTransformOrigin.x, globalTransformOrigin.y)
				.multiply(matrix)
				.translate(-globalTransformOrigin.x, -globalTransformOrigin.y);

			totalMatrix.multiplySelf(transformMatrix);
		}
	}
	return totalMatrix;
};

// Chromium snaps each composited layer relative to its parent. The box
// origin and size round independently. The CSS pivot stays relative to
// the original layout size, and authored translations remain fractional.
const projectedFillGeometry = (
	transforms: Transform[],
	totalMatrix: DOMMatrix,
) => {
	const dimensions = transforms[0].boundingClientRect!;
	if (
		transforms.every(({boundingClientRect}) => {
			const {x, y, width, height} = boundingClientRect!;
			return (
				Number.isInteger(x) &&
				Number.isInteger(y) &&
				Number.isInteger(width) &&
				Number.isInteger(height)
			);
		})
	)
		return {matrix: totalMatrix, dimensions};
	const snapped: Transform[] = [];
	let x = 0,
		y = 0,
		parentX = 0,
		parentY = 0;
	for (const transform of transforms.slice().reverse()) {
		const rect = transform.boundingClientRect!;
		x += Math.round(rect.left - parentX);
		y += Math.round(rect.top - parentY);
		parentX = rect.left;
		parentY = rect.top;
		let transformOrigin = transform.transformOrigin;
		if (!Number.isInteger(rect.width) || !Number.isInteger(rect.height)) {
			const property = transform.perspective
				? 'perspective-origin'
				: 'transform-origin';
			const origin = transform.element
				.computedStyleMap?.()
				.get(property)
				?.toString();
			const values = origin?.split(' ');
			if (
				values?.length === 2 &&
				values.every((v) => /^-?[0-9.]+(?:px|%)$/.test(v))
			) {
				transformOrigin = values
					.map((v, i) =>
						v.endsWith('%')
							? (parseFloat(v) / 100) * (i ? rect.height : rect.width) + 'px'
							: v,
					)
					.join(' ');
			}
		}
		snapped.unshift({
			...transform,
			transformOrigin,
			boundingClientRect: new DOMRect(x, y, rect.width, rect.height),
		});
	}
	return {
		matrix: composeTransforms(snapped),
		dimensions: new DOMRect(
			x,
			y,
			Math.round(dimensions.width),
			Math.round(dimensions.height),
		),
	};
};

export const getIndividualTranslateZ = (translate: string) => {
	if (!translate || translate === 'none') return 0;
	const parts = splitAtTopLevel(translate.trim(), ' ');
	return parts.length === 3 ? parseFloat(parts[2]) || 0 : 0;
};

export const calculateTransforms = ({
	element,
	rootElement,
	transformStyleCache,
	isolated,
}: {
	element: HTMLElement | SVGElement;
	rootElement: HTMLElement | SVGElement;
	transformStyleCache: TransformStyleCache;
	isolated: boolean;
}) => {
	// Compute the cumulative transform by traversing parent nodes
	let parent: HTMLElement | SVGElement | null = element;
	const transforms: Transform[] = [];
	const toReset: (() => void)[] = [];

	let opacity = 1;
	let hasCssTransform = false;
	let elementComputedStyle: CSSStyleDeclaration | null = null;
	let maskImageInfo: MaskImageInfo | null = null;
	let svgClip: ReturnType<typeof getSvgClipForPrecompositing> = null;
	let filterForPrecompositing: string | null = null;
	let blendMode: GlobalCompositeOperation | null = null;
	// CSS applies perspective to the children, and further down only while 3D is preserved.
	let inheritsPerspective = true;
	while (parent) {
		// Each node walks its ancestors, so reuse their immutable transform fields
		// for the remainder of this composition.
		const cachedTransformStyle = transformStyleCache.get(parent);
		const shouldReadComputedStyle =
			parent === element || cachedTransformStyle === undefined;

		// Neutralize transition before reading computed style to prevent
		// CSS transitions from returning intermediate (t=0) transform values
		// when we set transform to 'none' for measurement
		const originallyAbsentStyle = !parent.hasAttribute('style');
		const parentStyle = parent.style;
		const originalTransition = parentStyle.getPropertyValue('transition');
		const originalTransitionPriority =
			parentStyle.getPropertyPriority('transition');
		// The shorthand can be empty for authored mixed-priority longhands.
		const originalTransitions = [
			'transition-property',
			'transition-duration',
			'transition-timing-function',
			'transition-delay',
			'transition-behavior',
		].map((property) => ({
			property,
			value: parentStyle.getPropertyValue(property),
			priority: parentStyle.getPropertyPriority(property),
		}));
		parentStyle.setProperty('transition', 'none', 'important');

		const computedStyle = shouldReadComputedStyle
			? getComputedStyle(parent)
			: null;
		const transformStyle =
			computedStyle === null
				? cachedTransformStyle!
				: snapshotTransformStyle(computedStyle, parent);

		if (computedStyle !== null) {
			transformStyleCache.set(parent, transformStyle);
		}

		if (parent === element) {
			if (computedStyle === null) {
				throw new Error('Element computed style not found');
			}

			elementComputedStyle = computedStyle;
			opacity = parseFloat(computedStyle.opacity);
			const maskImageValue = getMaskImageValue(computedStyle);
			maskImageInfo = maskImageValue
				? parseMaskImage(maskImageValue, computedStyle, element)
				: null;

			svgClip = getSvgClipForPrecompositing(computedStyle.clipPath, parent);
			blendMode = getBlendMode(computedStyle.mixBlendMode);
			// In CSS, an element blends together with its descendants as one group,
			// and its filter and opacity apply to that group as a whole.
			const needsGroup =
				blendMode !== null ||
				isolated ||
				svgClip !== null ||
				computedStyle.filter.includes('url(') ||
				needsCjkFilterGroup(element, computedStyle.filter);

			filterForPrecompositing =
				needsGroup && computedStyle.filter !== 'none'
					? computedStyle.filter
					: filterRequiresPrecompositing(computedStyle.filter);

			// An authored !important rule must also be neutralized while drawing the
			// group, then restored with its original inline priority.
			const overrides: [string, string][] = [
				['mask-image', 'none'],
				['-webkit-mask-image', 'none'],
			];
			if (svgClip) {
				overrides.push(['clip-path', 'none']);
				// Removing the clip must not reopen a 3D context for the
				// children while capturing this flattened group.
				if (computedStyle.transformStyle === 'preserve-3d') {
					overrides.push(['transform-style', 'flat']);
				}
			}

			if (needsGroup) {
				overrides.push(['mix-blend-mode', 'normal']);
			}

			// Keep the filter's containing block while removing its visual effect.
			if (filterForPrecompositing) overrides.push(['filter', 'opacity(1)']);
			const {style} = parent;
			const originals = overrides.map(([property]) => ({
				property,
				value: style.getPropertyValue(property),
				priority: style.getPropertyPriority(property),
			}));
			for (const [property, value] of overrides) {
				style.setProperty(property, value, 'important');
			}

			toReset.push(() => {
				for (const {property, value, priority} of originals) {
					style.setProperty(property, value, priority);
				}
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
					transformOrigin: transformStyle.perspectiveOrigin,
					boundingClientRect: null,
					matrices: [
						makeDOMMatrix(`perspective(${transformStyle.perspective})`),
					],
				});
			}

			inheritsPerspective &&= transformStyle.preserves3d;
		}

		const translateZ = getIndividualTranslateZ(transformStyle.translate);
		const hasApplicableTransformCssValue =
			canApplyCssTransforms({computedStyle: transformStyle, element: parent}) &&
			(hasAnyTransformCssValue(transformStyle) || translateZ !== 0);

		hasCssTransform ||= hasApplicableTransformCssValue;
		if (hasApplicableTransformCssValue || parent === element) {
			const toParse =
				hasApplicableTransformCssValue && hasTransformCssValue(transformStyle)
					? transformStyle.transform
					: undefined;
			const matrix =
				toParse && transformStyle.matrix
					? DOMMatrix.fromMatrix(transformStyle.matrix)
					: makeDOMMatrix(toParse);

			const resetTransforms = makeTransformResetter(parent);
			const {scale, rotate} = transformStyle;
			const additionalMatrices: DOMMatrix[] = [];

			// The order of transformations is:
			// 1. Translate --> We only have to consider Z since X and Y change getClientBoundingRect()
			// 2. Rotate
			// 3. Scale
			// 4. CSS "transform"
			if (hasApplicableTransformCssValue && translateZ !== 0) {
				additionalMatrices.push(new DOMMatrix().translate(0, 0, translateZ));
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

			additionalMatrices.push(matrix);

			const cleanup = resetTransforms(
				hasApplicableTransformCssValue,
				transformStyle.translate,
			);

			transforms.push({
				element: parent,
				transformOrigin: transformStyle.transformOrigin,
				boundingClientRect: null,
				matrices: additionalMatrices,
			});
			toReset.push(cleanup);
		}

		const parentRef = parent;
		toReset.push(() => {
			// Pending-substitution shorthands have empty CSSOM longhand values.
			if (originalTransition) {
				parentRef.style.setProperty(
					'transition',
					originalTransition,
					originalTransitionPriority,
				);
			} else {
				for (const {property, value, priority} of originalTransitions) {
					parentRef.style.setProperty(property, value, priority);
				}
			}

			// Leave unrelated authored updates intact and preserve explicit style="".
			if (originallyAbsentStyle && parentRef.getAttribute('style') === '') {
				parentRef.removeAttribute('style');
			}
		});

		if (parent === rootElement) {
			break;
		}

		parent = parent.parentElement;
	}

	for (const transform of transforms) {
		transform.boundingClientRect = transform.element.getBoundingClientRect();
	}

	const dimensions = transforms[0].boundingClientRect!;
	const nativeTransformOrigin = getInternalTransformOrigin(transforms[0]);

	const totalMatrix = composeTransforms(transforms);

	if (!elementComputedStyle) {
		throw new Error('Element computed style not found');
	}

	const needsEffectPrecomposition =
		maskImageInfo !== null ||
		svgClip !== null ||
		filterForPrecompositing !== null ||
		blendMode !== null ||
		isolated;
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

	return {
		dimensions,
		getProjectedFillGeometry: () =>
			projectedFillGeometry(transforms, totalMatrix),
		totalMatrix,
		hasCssTransform,
		[Symbol.dispose]: () => {
			for (const reset of toReset) {
				reset();
			}
		},
		nativeTransformOrigin,
		computedStyle: elementComputedStyle,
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
