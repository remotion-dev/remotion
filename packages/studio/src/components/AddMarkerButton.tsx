import React, {
	createRef,
	useCallback,
	useEffect,
	useImperativeHandle,
} from 'react';
import {
	areKeyboardShortcutsDisabled,
	useKeybinding,
} from '../helpers/use-keybinding';
import {
	useKeyboardShortcutAriaKeyShortcuts,
	useKeyboardShortcutLabel,
} from '../helpers/use-keyboard-shortcut-label';
import {MarkerIcon} from '../icons/marker';
import {ActionTooltip} from './ActionTooltip';
import {ControlButton} from './ControlButton';
import {getCurrentFrame} from './Timeline/imperative-state';
import {useAddMarker} from './Timeline/use-add-marker';

const style: React.CSSProperties = {
	width: 16,
	height: 16,
};

const buttonStyle: React.CSSProperties = {
	width: 18,
};

export const addMarkerHandle = createRef<{
	addMarkerAtPlayhead: () => void;
}>();

export const AddMarkerButton: React.FC = () => {
	const shortcut = useKeyboardShortcutLabel('addMarker');
	const ariaShortcut = useKeyboardShortcutAriaKeyShortcuts('addMarker');
	const shortcutsDisabled = areKeyboardShortcutsDisabled();
	const keybindings = useKeybinding();
	const {canShowAddMarker, canAddMarker, addMarker} = useAddMarker();

	const onAddMarker = useCallback(() => {
		addMarker({frame: getCurrentFrame(), name: null, color: null});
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

	if (!canShowAddMarker) {
		return null;
	}

	return (
		<ActionTooltip
			label="Add marker"
			shortcut={shortcutsDisabled ? null : shortcut}
			delay={800}
			dismissOnClick
		>
			<ControlButton
				aria-label="Add marker"
				aria-keyshortcuts={
					shortcutsDisabled ? undefined : ariaShortcut || undefined
				}
				style={buttonStyle}
				onClick={onAddMarker}
				disabled={!canAddMarker}
			>
				{(color) => <MarkerIcon color={color} style={style} />}
			</ControlButton>
		</ActionTooltip>
	);
};
