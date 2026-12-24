import {isReplacedElement} from './has-transform';

// Explicit content skipping requires a box that supports containment.
// A table's cells and captions can skip content independently of its tracks.
export const skipsContents = (element: Element, style: CSSStyleDeclaration) => {
	if (style.contentVisibility !== 'hidden') return false;
	const {display} = style;
	if (display === 'inline')
		return isReplacedElement(element) || element instanceof SVGSVGElement;
	if (display.startsWith('table-'))
		return display === 'table-cell' || display === 'table-caption';
	return (
		display !== 'contents' &&
		display !== 'table' &&
		display !== 'inline-table' &&
		display !== 'inline list-item' &&
		display !== 'ruby' &&
		!display.startsWith('ruby-')
	);
};
