import type React from 'react';
import {createRef, useCallback, useEffect, useImperativeHandle} from 'react';
import {useKeybinding} from '../helpers/use-keybinding';
import {getCurrentFrame} from './Timeline/imperative-state';
import {useAddMarker} from './Timeline/use-add-marker';

export const addMarkerHandle = createRef<{
	addMarkerAtPlayhead: () => void;
}>();

export const AddMarkerShortcut: React.FC = () => {
	const keybindings = useKeybinding();
	const {canAddMarker, addMarker} = useAddMarker();

	const onAddMarker = useCallback(() => {
		addMarker({
			rulerPreviewId: null,
			frame: getCurrentFrame(),
			durationInFrames: 1,
			name: null,
			children: null,
			color: null,
		});
	}, [addMarker]);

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

	useImperativeHandle(
		addMarkerHandle,
		() => ({addMarkerAtPlayhead: onAddMarker}),
		[onAddMarker],
	);

	return null;
};
