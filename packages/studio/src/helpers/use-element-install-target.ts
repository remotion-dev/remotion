import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {useTimelineRefs} from '../components/Timeline/timeline-refs';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {getTabKey} from './get-tab-key';

export const useElementInstallTarget = (
	requestedCompositionId: string | null,
) => {
	const {panels} = useContext(EditorPanelsContext);
	const panel = useContext(EditorPanelContext)!;
	const {getCurrentFrame} = useTimelineRefs();
	const config = Internals.useUnsafeVideoConfig();
	const resolved = useContext(Internals.ResolveCompositionContext);
	const {selected} = panel;

	let destination = panel;
	let target = selected;
	if (selected?.type === 'elements') {
		const local = panel.tabs.find(
			(tab) =>
				tab.type === 'composition' &&
				tab.compositionId === selected.targetCompositionId,
		);
		if (!local) {
			destination = panels.find((p) => p.id !== panel.id) ?? panel;
		}

		target = local ?? destination.selected;
	}

	if (
		requestedCompositionId !== null &&
		(target?.type !== 'composition' ||
			target.compositionId !== requestedCompositionId)
	) {
		const visible = panels.find(
			(p) =>
				p.selected?.type === 'composition' &&
				p.selected.compositionId === requestedCompositionId,
		);
		if (visible) {
			destination = visible;
			target = visible.selected;
		}
	}

	const compositionId =
		target?.type === 'composition' ? target.compositionId : null;
	const key =
		target?.type === 'composition' && target !== selected
			? getTabKey(target)
			: null;
	const {views} = destination;
	const cached = compositionId === null ? null : resolved?.[compositionId];
	const getView = useCallback(() => {
		if (key === null || compositionId === null) {
			return {frame: getCurrentFrame(), metadata: config};
		}

		const view = views.current[key];
		return {
			frame:
				view?.frame ?? Internals.Timeline.getFrameForComposition(compositionId),
			metadata:
				view?.metadata ??
				(cached?.type === 'success' || cached?.type === 'success-and-refreshing'
					? cached.result
					: null),
		};
	}, [cached, compositionId, config, getCurrentFrame, key, views]);

	return {panel: destination, compositionId, getView};
};
