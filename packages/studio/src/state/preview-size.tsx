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
import {getTabKey} from '../helpers/get-tab-key';
import {isSpecialTab} from '../helpers/is-special-tab';
import {moveRecordKey} from '../helpers/move-record-key';
import {EditorPanelContext} from './editor-panels';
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
	return canvasContent && !isSpecialTab(canvasContent)
		? getTabKey(canvasContent)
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
	const views = useContext(EditorPanelContext)?.views;
	useLayoutEffect(() => {
		if (!views) {
			return;
		}

		const saved = Object.entries(views.current);
		if (!saved.length) {
			return;
		}

		setSizes((current) => ({
			...current,
			...Object.fromEntries(saved.map(([name, view]) => [name, view.preview])),
		}));
	}, [views]);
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
				localStorage.setItem(
					key,
					Internals.Timeline.serializeTimelineState({
						...loadPreviewSizes(),
						[sizeKeyRef.current]: newSizes[sizeKeyRef.current],
					}),
				);
				return newSizes;
			});
		},
		[],
	);

	const movePreviewSize = useCallback(
		({from, to}: {from: CanvasContent; to: CanvasContent}) => {
			setSizes((prevSizes) => {
				const newSizes = moveRecordKey(
					prevSizes,
					getPreviewSizeKey(from),
					getPreviewSizeKey(to),
				);
				localStorage.setItem(
					key,
					Internals.Timeline.serializeTimelineState(newSizes),
				);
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
