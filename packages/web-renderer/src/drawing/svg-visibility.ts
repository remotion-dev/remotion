import type {VisibilitySnapshot} from '../internal-state';
import {instanceInput} from './svg-instance-input';
import {captureSvgVisibility, svgShapeSelector} from './turn-svg-into-drawable';

export const recordSvgVisibility = (
	element: SVGSVGElement,
	style: CSSStyleDeclaration,
	visibility: VisibilitySnapshot,
) => {
	// SVG descendants are serialized as one image and skipped by the walker.

	for (const child of element.querySelectorAll('*')) {
		const computed = getComputedStyle(child);
		visibility.set(child, computed.visibility);
		// Layout overrides can also activate svg[style] > foreignObject rules.
		if (child.parentNode === element && style.visibility !== 'visible') {
			visibility.backgrounds.set(
				child,
				computed.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
					computed.backgroundImage !== 'none'
					? computed.background
					: '',
			);
		}

		// Layout overrides can activate selectors such as svg[style] use.
		if (child.localName === 'use') {
			const variables = new Map<string, string>();
			const root = child.getRootNode();
			for (const name of computed) {
				if (!name.startsWith('--')) continue;
				// A visibility alias can reference a paint variable in an
				// unused fallback. Capture its value before layout overrides.
				// Serialization only copies inputs used by the template.
				const value =
					root instanceof Document || root instanceof ShadowRoot
						? instanceInput(child, root, computed, name)
						: computed.getPropertyValue(name);
				if (value) variables.set(name, value);
			}

			visibility.useVariables.set(child, variables);
		}
	}

	// Resolve shape paint and nested aliases while selectors still see authored attributes.
	// Transform measurement can add a temporary style to the root SVG.
	if (element.querySelector(svgShapeSelector))
		visibility.svgInstances?.set(
			element,
			captureSvgVisibility(element, visibility),
		);
	else visibility.svgInstances?.delete(element);
};
