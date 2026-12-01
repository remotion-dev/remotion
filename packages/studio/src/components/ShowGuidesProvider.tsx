import React, {
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {Guide, GuideState} from '../state/editor-guides';
import {
	EditorShowGuidesContext,
	EditorShowGuidesRefContext,
	loadEditorShowGuidesOption,
	loadGuidesList,
	persistEditorShowGuidesOption,
	replaceGuide,
} from '../state/editor-guides';

export const ShowGuidesProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [guidesList, setGuidesListState] = useState<Guide[]>(() =>
		loadGuidesList(),
	);
	const guidesListRef = useRef(guidesList);
	const setGuidesList = useCallback((update: (guides: Guide[]) => Guide[]) => {
		const next = update(guidesListRef.current);
		guidesListRef.current = next;
		setGuidesListState(next);
	}, []);
	const cancelGuidePreview = useCallback(
		(guideId: string) => {
			const savedGuides = loadGuidesList();
			const index = savedGuides.findIndex((guide) => guide.id === guideId);
			setGuidesList((guides) =>
				replaceGuide(guides, guideId, savedGuides[index] ?? null, index),
			);
		},
		[setGuidesList],
	);
	const [draggingGuideId, setDraggingGuideId] = useState<string | null>(null);
	const [hoveredGuideId, setHoveredGuideId] = useState<string | null>(null);
	const [editorShowGuides, setEditorShowGuidesState] = useState(() =>
		loadEditorShowGuidesOption(),
	);

	const setEditorShowGuides = useCallback(
		(newValue: (prevState: boolean) => boolean) => {
			setEditorShowGuidesState((prevState) => {
				const newVal = newValue(prevState);
				persistEditorShowGuidesOption(newVal);
				return newVal;
			});
		},
		[],
	);

	const editorShowGuidesCtx = useMemo((): GuideState => {
		return {
			editorShowGuides,
			setEditorShowGuides,
			guidesList,
			guidesListRef,
			setGuidesList,
			cancelGuidePreview,
			draggingGuideId,
			setDraggingGuideId,
			hoveredGuideId,
			setHoveredGuideId,
		};
	}, [
		editorShowGuides,
		setEditorShowGuides,
		guidesList,
		setGuidesList,
		cancelGuidePreview,
		draggingGuideId,
		hoveredGuideId,
	]);
	const guideStateRef = useRef(editorShowGuidesCtx);
	useLayoutEffect(() => {
		guideStateRef.current = editorShowGuidesCtx;
	}, [editorShowGuidesCtx]);

	return (
		<EditorShowGuidesRefContext.Provider value={guideStateRef}>
			<EditorShowGuidesContext.Provider value={editorShowGuidesCtx}>
				{children}
			</EditorShowGuidesContext.Provider>
		</EditorShowGuidesRefContext.Provider>
	);
};
