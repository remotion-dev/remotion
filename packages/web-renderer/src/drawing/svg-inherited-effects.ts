// Share the authored root style and resolved child effects only during the filter layer's capture.
// Applying them to the mounted children would change [style] selectors.
export const svgInheritedEffects = new WeakMap<
	SVGSVGElement,
	{
		rootStyle: string | null;
		children: {index: number; property: string; value: string}[];
	}
>();
