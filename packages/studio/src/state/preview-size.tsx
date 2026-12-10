import React, {
	createContext,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {CanvasContent, PreviewSize, PreviewSizeCtx} from 'remotion';
import {Internals} from 'remotion';
import {EditorZoomGesturesContext} from './editor-zoom-gestures';

const key = 'remotion.previewSizeMap';
const fallbackKey = 'other';

const defaultPreviewSize: PreviewSize = {
	size: 'auto',
	translation: {
		x: 0,
		y: 0,
	},
};

const loadPreviewSizes = (): Record<string, PreviewSize> => {
	// Previously, one zoom and pan was shared by all compositions.
	localStorage.removeItem('remotion.previewSize');
	const item = localStorage.getItem(key);
	return item ? JSON.parse(item) : {};
};

// Each composition and asset remembers its own zoom and pan.
// Anything that was not visited yet opens in "Fit".
const getPreviewSizeKey = (canvasContent: CanvasContent | null) => {
	return canvasContent?.type === 'composition'
		? `composition:${canvasContent.compositionId}`
		: canvasContent?.type === 'asset'
			? `asset:${canvasContent.asset}`
			: canvasContent?.type === 'output'
				? `output:${canvasContent.path}`
				: canvasContent?.type === 'output-blob'
					? `output-blob:${canvasContent.displayName}`
					: fallbackKey;
};

// Call when a composition or asset was renamed, so it keeps its zoom and pan.
export const MovePreviewSizeContext = createContext<
	(options: {from: CanvasContent; to: CanvasContent}) => void
>(() => undefined);

export const PreviewSizeProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [sizes, setSizes] = useState(() => loadPreviewSizes());
	const [translation, setTranslation] = useState(() => {
		return {
			x: 0,
			y: 0,
		};
	});

	const {canvasContent} = useContext(Internals.CompositionManager);
	const sizeKey = getPreviewSizeKey(canvasContent);
	const sizeKeyRef = useRef(sizeKey);
	useLayoutEffect(() => {
		sizeKeyRef.current = sizeKey;
	}, [sizeKey]);
	const size = sizes[sizeKey] ?? defaultPreviewSize;

	const {editorZoomGestures} = useContext(EditorZoomGesturesContext);

	const setSize = useCallback(
		(newValue: (prevState: PreviewSize) => PreviewSize) => {
			setSizes((prevSizes) => {
				const newSizes = {
					...prevSizes,
					[sizeKeyRef.current]: newValue(
						prevSizes[sizeKeyRef.current] ?? defaultPreviewSize,
					),
				};
				localStorage.setItem(key, JSON.stringify(newSizes));
				return newSizes;
			});
		},
		[],
	);

	const movePreviewSize = useCallback(
		({from, to}: {from: CanvasContent; to: CanvasContent}) => {
			setSizes((prevSizes) => {
				const fromKey = getPreviewSizeKey(from);
				const {[fromKey]: moved, ...newSizes} = prevSizes;
				if (!moved) {
					return prevSizes;
				}

				newSizes[getPreviewSizeKey(to)] = moved;
				localStorage.setItem(key, JSON.stringify(newSizes));
				return newSizes;
			});
		},
		[],
	);

	const previewSizeCtx: PreviewSizeCtx = useMemo(() => {
		return {
			size: editorZoomGestures
				? size
				: {
						size: size.size,
						translation: {
							x: 0,
							y: 0,
						},
					},
			setSize,
			translation,
			setTranslation,
		};
	}, [editorZoomGestures, size, setSize, translation]);

	return (
		<Internals.PreviewSizeContext.Provider value={previewSizeCtx}>
			<MovePreviewSizeContext.Provider value={movePreviewSize}>
				{children}
			</MovePreviewSizeContext.Provider>
		</Internals.PreviewSizeContext.Provider>
	);
};
