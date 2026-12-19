// Share resolved child effects only during the filter layer's capture.
// Applying them to the mounted children would change [style] selectors.
export const svgInheritedEffects = new WeakMap<
	SVGSVGElement,
	{index: number; property: string; value: string}[]
>();
