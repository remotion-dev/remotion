import {useContext} from 'react';
import {
	EditorPanelContext,
	EditorPanelsContext,
	type EditorTab,
} from '../state/editor-panels';

export const useElementInstallTarget = (
	requestedCompositionId: string | null,
) => {
	const {panels} = useContext(EditorPanelsContext);
	const active = useContext(EditorPanelContext)!;
	const matches = (
		tab: EditorTab | null,
	): tab is Extract<EditorTab, {type: 'composition'}> =>
		tab?.type === 'composition' &&
		(requestedCompositionId === null ||
			tab.compositionId === requestedCompositionId);

	const candidates = [
		active,
		...panels.filter((panel) => panel.id !== active.id),
	];
	for (const panel of candidates) {
		if (matches(panel.selected)) {
			return {panel, compositionId: panel.selected.compositionId};
		}
	}

	for (const panel of candidates) {
		const tab = panel.tabs.find(matches);
		if (tab) {
			return {panel, compositionId: tab.compositionId};
		}
	}

	return {panel: active, compositionId: null};
};
