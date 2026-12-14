import {useCallback, useEffect, useMemo, useState} from 'react';

export type Size = {
	width: number;
	height: number;
	left: number;
	top: number;
	windowSize: {
		width: number;
		height: number;
	};
	refresh: () => void;
};

// If a pane has been moved, it will cause a layout shift without
// the window having been resized. Those UI elements can call this API to
// force an update

type ElementSizeForceUpdate = () => void;

let elementSizeHooks: ElementSizeForceUpdate[] = [];

export const updateAllElementsSizes = () => {
	for (const listener of elementSizeHooks) {
		listener();
	}
};

type ElementSizeSource =
	| React.RefObject<HTMLElement | null>
	| HTMLElement
	| null;

const getElement = (source: ElementSizeSource): HTMLElement | null => {
	if (!source) {
		return null;
	}

	if ('current' in source) {
		return source.current;
	}

	return source;
};

const readElementRect = (
	element: HTMLElement,
	shouldApplyCssTransforms: boolean,
): {x: number; y: number; width: number; height: number} | null => {
	const rect = element.getClientRects()[0];
	if (!rect) {
		return null;
	}

	if (shouldApplyCssTransforms) {
		return rect;
	}

	const style = getComputedStyle(element);
	const borderBox = style.boxSizing === 'border-box';
	const rawWidth = parseFloat(style.width);
	const rawHeight = parseFloat(style.height);
	const width = Number.isFinite(rawWidth)
		? rawWidth -
			(borderBox
				? (parseFloat(style.paddingLeft) || 0) +
					(parseFloat(style.paddingRight) || 0) +
					(parseFloat(style.borderLeftWidth) || 0) +
					(parseFloat(style.borderRightWidth) || 0)
				: 0)
		: rect.width;
	const height = Number.isFinite(rawHeight)
		? rawHeight -
			(borderBox
				? (parseFloat(style.paddingTop) || 0) +
					(parseFloat(style.paddingBottom) || 0) +
					(parseFloat(style.borderTopWidth) || 0) +
					(parseFloat(style.borderBottomWidth) || 0)
				: 0)
		: rect.height;

	return {
		x: rect.x,
		y: rect.y,
		width,
		height,
	};
};

export const useElementSize = (
	source: ElementSizeSource,
	options: {
		triggerOnWindowResize: boolean;
		shouldApplyCssTransforms: boolean;
	},
): Size | null => {
	const [size, setSize] = useState<Omit<Size, 'refresh'> | null>(() => {
		const element = getElement(source);
		if (!element) {
			return null;
		}

		const rect = readElementRect(element, options.shouldApplyCssTransforms);
		if (!rect) {
			return null;
		}

		return {
			width: rect.width,
			height: rect.height,
			left: rect.x,
			top: rect.y,
			windowSize: {
				height: window.innerHeight,
				width: window.innerWidth,
			},
		};
	});

	const observer = useMemo(() => {
		if (typeof ResizeObserver === 'undefined') {
			return null;
		}

		return new ResizeObserver((entries) => {
			// `contentRect` is the element's pre-transform content box.
			// `getClientRects()` is the post-transform AABB. Dividing each AABB
			// axis by its content-box counterpart cancels the parent CSS transform
			// whether it is uniform or not.
			const {contentRect, target} = entries[0];
			const newSize = target.getClientRects();

			if (!newSize?.[0]) {
				setSize(null);
				return;
			}

			const probableCssParentScaleX =
				contentRect.width === 0 ? 1 : newSize[0].width / contentRect.width;
			const probableCssParentScaleY =
				contentRect.height === 0 ? 1 : newSize[0].height / contentRect.height;

			const width =
				options.shouldApplyCssTransforms || probableCssParentScaleX === 0
					? newSize[0].width
					: newSize[0].width * (1 / probableCssParentScaleX);
			const height =
				options.shouldApplyCssTransforms || probableCssParentScaleY === 0
					? newSize[0].height
					: newSize[0].height * (1 / probableCssParentScaleY);

			setSize((prevState) => {
				const isSame =
					prevState &&
					prevState.width === width &&
					prevState.height === height &&
					prevState.left === newSize[0].x &&
					prevState.top === newSize[0].y &&
					prevState.windowSize.height === window.innerHeight &&
					prevState.windowSize.width === window.innerWidth;
				if (isSame) {
					return prevState;
				}

				return {
					width,
					height,
					left: newSize[0].x,
					top: newSize[0].y,
					windowSize: {
						height: window.innerHeight,
						width: window.innerWidth,
					},
				};
			});
		});
	}, [options.shouldApplyCssTransforms]);

	const updateSize = useCallback(() => {
		const element = getElement(source);
		if (!element) {
			return;
		}

		const rect = readElementRect(element, options.shouldApplyCssTransforms);
		if (!rect) {
			setSize(null);
			return;
		}

		setSize((prevState) => {
			const isSame =
				prevState &&
				prevState.width === rect.width &&
				prevState.height === rect.height &&
				prevState.left === rect.x &&
				prevState.top === rect.y &&
				prevState.windowSize.height === window.innerHeight &&
				prevState.windowSize.width === window.innerWidth;
			if (isSame) {
				return prevState;
			}

			return {
				width: rect.width,
				height: rect.height,
				left: rect.x,
				top: rect.y,
				windowSize: {
					height: window.innerHeight,
					width: window.innerWidth,
				},
			};
		});
	}, [source, options.shouldApplyCssTransforms]);

	useEffect(() => {
		updateSize();
	}, [updateSize]);

	useEffect(() => {
		if (!observer) {
			return;
		}

		const element = getElement(source);
		if (element) {
			observer.observe(element);
		}

		return (): void => {
			if (element) {
				observer.unobserve(element);
			}
		};
	}, [observer, source]);

	useEffect(() => {
		if (!options.triggerOnWindowResize) {
			return;
		}

		window.addEventListener('resize', updateSize);

		return () => {
			window.removeEventListener('resize', updateSize);
		};
	}, [options.triggerOnWindowResize, updateSize]);

	useEffect(() => {
		elementSizeHooks.push(updateSize);

		return () => {
			elementSizeHooks = elementSizeHooks.filter((e) => e !== updateSize);
		};
	}, [updateSize]);

	return useMemo(() => {
		if (!size) {
			return null;
		}

		return {...size, refresh: updateSize};
	}, [size, updateSize]);
};
