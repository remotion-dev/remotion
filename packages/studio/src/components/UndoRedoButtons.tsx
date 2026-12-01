import React, {useCallback, useEffect} from 'react';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {LIGHT_TEXT} from '../helpers/colors';
import {
	getSourceHistoryView,
	subscribeToSourceHistory,
	type HistoryDirection,
} from '../helpers/source-history';
import {getSourceMutationRevision} from '../helpers/source-mutation-queue';
import {pushUrl} from '../helpers/url-state';
import {
	areKeyboardShortcutsDisabled,
	useKeybinding,
} from '../helpers/use-keybinding';
import {
	useKeyboardShortcutAriaKeyShortcuts,
	useKeyboardShortcutLabel,
} from '../helpers/use-keyboard-shortcut-label';
import {useSyncExternalStore} from '../helpers/use-sync-external-store';
import {RedoIcon} from '../icons/redo';
import {UndoIcon} from '../icons/undo';
import {ActionTooltip} from './ActionTooltip';
import {callApi} from './call-api';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';

const iconStyle: React.CSSProperties = {
	width: 14,
	height: 14,
};

export const UndoRedoButtons: React.FC = () => {
	const keybindings = useKeybinding();
	const replay = useCallback((direction: HistoryDirection) => {
		const target = getSourceHistoryView()[direction].at(-1);
		if (!target) return;
		const browser = getBrowserStudioOperations();
		const request = {expectedEntryId: target.id};
		const promise = browser
			? browser[direction](request)
			: callApi(direction === 'undo' ? '/api/undo' : '/api/redo', request);
		const revision = getSourceMutationRevision();
		promise
			.then((response) => {
				if (
					revision === getSourceMutationRevision() &&
					response.success &&
					response.route !== null
				) {
					pushUrl(response.route);
				}
			})
			.catch(() => {});
	}, []);
	const onUndo = useCallback(() => replay('undo'), [replay]);
	const onRedo = useCallback(() => replay('redo'), [replay]);

	useEffect(() => {
		// Visual controls such as the color picker commit edits while their popup
		// remains open. Keep undo and redo available in that higher z-index context.
		const undo = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'undo',
			callback: () => {
				onUndo();
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: true,
		});

		const redo = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'redo',
			callback: () => {
				onRedo();
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: true,
		});

		return () => {
			undo.unregister();
			redo.unregister();
		};
	}, [keybindings, onRedo, onUndo]);

	const undoShortcut = useKeyboardShortcutLabel('undo');
	const redoShortcut = useKeyboardShortcutLabel('redo');
	const undoAriaShortcut = useKeyboardShortcutAriaKeyShortcuts('undo');
	const redoAriaShortcut = useKeyboardShortcutAriaKeyShortcuts('redo');
	const shortcutsDisabled = areKeyboardShortcutsDisabled();

	const renderUndo: RenderInlineAction = useCallback((color) => {
		return <UndoIcon style={iconStyle} color={color} />;
	}, []);

	const renderRedo: RenderInlineAction = useCallback((color) => {
		return <RedoIcon style={iconStyle} color={color} />;
	}, []);

	const history = useSyncExternalStore(
		subscribeToSourceHistory,
		getSourceHistoryView,
		getSourceHistoryView,
	);
	const canUndo = history.undo.length > 0;
	const canRedo = history.redo.length > 0;

	if (!canUndo && !canRedo) {
		return null;
	}

	return (
		<>
			<ActionTooltip
				label="Undo"
				shortcut={shortcutsDisabled ? null : undoShortcut}
				delay={800}
				dismissOnClick
			>
				<InlineAction
					variant={null}
					onClick={onUndo}
					renderAction={renderUndo}
					aria-label="Undo"
					aria-keyshortcuts={
						shortcutsDisabled ? undefined : undoAriaShortcut || undefined
					}
					disabled={!canUndo}
					unhoveredColor={LIGHT_TEXT}
				/>
			</ActionTooltip>
			<ActionTooltip
				label="Redo"
				shortcut={shortcutsDisabled ? null : redoShortcut}
				delay={800}
				dismissOnClick
			>
				<InlineAction
					variant={null}
					onClick={onRedo}
					renderAction={renderRedo}
					aria-label="Redo"
					aria-keyshortcuts={
						shortcutsDisabled ? undefined : redoAriaShortcut || undefined
					}
					disabled={!canRedo}
					unhoveredColor={LIGHT_TEXT}
				/>
			</ActionTooltip>
		</>
	);
};
