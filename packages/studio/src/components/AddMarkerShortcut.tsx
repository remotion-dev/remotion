import type React from 'react';
import {
	createRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useContext,
} from 'react';
import {useKeybinding} from '../helpers/use-keybinding';
import {ActivePanelContext} from '../state/editor-panels';
import {useTimelineRefs} from './Timeline/timeline-refs';
import {useAddMarker} from './Timeline/use-add-marker';

export const addMarkerHandle = createRef<{
	addMarkerAtPlayhead: () => void;
}>();

export const AddMarkerShortcut: React.FC = () => {
	const {getCurrentFrame} = useTimelineRefs();

	const keybindings = useKeybinding();
	const {canAddMarker, addMarker} = useAddMarker();

	const onAddMarker = useCallback(() => {
		addMarker({
			rulerPreviewId: null,
			from: getCurrentFrame(),
			durationInFrames: 1,
			name: null,
			children: null,
			color: null,
		});
	}, [addMarker, getCurrentFrame]);

	useEffect(() => {
		if (!canAddMarker) {
			return;
		}

		const key = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'addMarker',
			callback: onAddMarker,
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});
		return () => {
			key.unregister();
		};
	}, [canAddMarker, keybindings, onAddMarker]);

	const activePanel = useContext(ActivePanelContext);
	useImperativeHandle(
		activePanel ? addMarkerHandle : null,
		() => ({addMarkerAtPlayhead: onAddMarker}),
		[onAddMarker],
	);

	return null;
};
