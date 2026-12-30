import {drawBackdropFilter} from './draw-backdrop-filter';
import {parseBackdropFilter} from './filter-list';

// A canvas and an empty overlay can be painted in two steps without
// re-rasterizing the canvas corners or painting over foreground content.
export const getOverlayBlur = (root: HTMLElement, scale: number) => {
	const stage = root.firstElementChild;
	const canvas = stage?.firstElementChild;
	const panel = stage?.lastElementChild;
	if (
		root.childNodes.length !== 1 ||
		!stage ||
		stage.childNodes.length !== 2 ||
		!(canvas instanceof HTMLCanvasElement) ||
		!(panel instanceof HTMLDivElement) ||
		panel.hasChildNodes()
	)
		return null;
	const style = getComputedStyle(panel);
	const background = getComputedStyle(canvas);

	if (
		style.backdropFilter === 'none' ||
		style.visibility !== 'visible' ||
		background.backdropFilter !== 'none' ||
		style.borderRadius === '0px' ||
		style.position !== 'absolute' ||
		style.outlineStyle !== 'none' ||
		background.position !== 'absolute' ||
		style.order !== background.order ||
		stage.getAnimations({subtree: true}).length ||
		style.content !== 'normal' ||
		style.clip !== 'auto'
	)
		return null;
	// The native overlay accepts blur chains without color operations.
	const filter = parseBackdropFilter({
		value: style.backdropFilter,
		foreground: null,
		zoom: 1,
		blurOnly: true,
	});
	if (!filter) return null;
	const box = panel.getBoundingClientRect();
	const frame = root.getBoundingClientRect();
	const options = {
		radius: parseFloat(style.borderRadius) * scale,
		tint: style.backgroundColor,
		border: null,
		shadow: null,
		ownerDocument: panel.ownerDocument,
		filter,
		left: (box.x - frame.x) * scale,
		top: (box.y - frame.y) * scale,
		width: box.width * scale,
		height: box.height * scale,
		scale,
	};
	return () => {
		// Do not mutate authored styles or selectors during the paint.
		// Chrome can paint an offset fill canvas at the origin unless it
		// has its own transform. Both siblings are already positioned.
		const move =
			background.objectFit === 'fill' && background.translate === 'none'
				? canvas.animate({translate: ['0px', '0px']}, {duration: Infinity})
				: null;
		let hidden: Animation;
		try {
			hidden = panel.animate(
				{visibility: ['hidden', 'hidden']},
				{duration: Infinity},
			);
		} catch (error) {
			move?.cancel();
			throw error;
		}

		return {
			get hidden() {
				return (
					style.visibility === 'hidden' &&
					(!move || background.translate === '0px')
				);
			},
			async paint(context: OffscreenCanvasRenderingContext2D) {
				if (
					!(await drawBackdropFilter({
						plane: null,
						...options,
						enlarged: null,
						context,
						roundedBox: null,
						colorState: null,
						paintCaption: null,
					}))
				)
					throw new Error('Unable to apply the backdrop blur');
			},
			[Symbol.dispose]: () => {
				hidden.cancel();
				move?.cancel();
			},
		};
	};
};
