import {createContext} from 'react';

export type Guide = {
	orientation: 'horizontal' | 'vertical';
	position: number;
	show: boolean;
	id: string;
	compositionId: string;
};

export type GuideState = {
	editorShowGuides: boolean;
	setEditorShowGuides: (cb: (prevState: boolean) => boolean) => void;
	guidesList: Guide[];
	guidesListRef: React.RefObject<Guide[]>;
	setGuidesList: (cb: (prevState: Guide[]) => Guide[]) => void;
	cancelGuidePreview: (guideId: string) => void;
	draggingGuideId: string | null;
	setDraggingGuideId: (cb: (prevState: string | null) => string | null) => void;
	setHoveredGuideId: (cb: (prevState: string | null) => string | null) => void;
	hoveredGuideId: string | null;
};

export const persistEditorShowGuidesOption = (option: boolean) => {
	localStorage.setItem('remotion.editorShowGuides', String(option));
};

export const loadEditorShowGuidesOption = (): boolean => {
	const item = localStorage.getItem('remotion.editorShowGuides');
	return item === 'true';
};

export const persistGuidesList = (guides: Guide[]) => {
	localStorage.setItem('remotion.guidesList', JSON.stringify(guides));
};

export const loadGuidesList = (): Guide[] => {
	const item = localStorage.getItem('remotion.guidesList');
	return item ? JSON.parse(item) : [];
};

export const replaceGuide = (
	guides: Guide[],
	guideId: string,
	guide: Guide | null,
	insertionIndex: number,
): Guide[] => {
	const index = guides.findIndex((item) => item.id === guideId);
	if (guide === null) {
		return index === -1 ? guides : guides.filter((item) => item.id !== guideId);
	}

	if (index !== -1) {
		return guides.map((item) => (item.id === guideId ? guide : item));
	}

	return [
		...guides.slice(0, insertionIndex),
		guide,
		...guides.slice(insertionIndex),
	];
};

export const EditorShowGuidesContext = createContext<GuideState>({
	editorShowGuides: false,
	setEditorShowGuides: () => undefined,
	guidesList: [],
	guidesListRef: {current: []},
	setGuidesList: () => undefined,
	cancelGuidePreview: () => undefined,
	draggingGuideId: null,
	setDraggingGuideId: () => undefined,
	hoveredGuideId: null,
	setHoveredGuideId: () => undefined,
});

export const EditorShowGuidesRefContext =
	createContext<React.RefObject<GuideState> | null>(null);
