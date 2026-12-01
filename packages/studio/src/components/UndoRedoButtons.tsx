import React, {useCallback, useEffect} from 'react';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {LIGHT_TEXT} from '../helpers/colors';
import {cancelActivePointerSessions} from '../helpers/escape-cancelable-pointer-session';
import {getSourceMutationRevision} from '../helpers/source-mutation-queue';
import {
	getStudioHistorySnapshot,
	subscribeToStudioHistory,
	canReplayStudioHistory,
	replayStudioHistory,
} from '../helpers/studio-history';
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

export const UndoRedoButtons: React.FC<{readonly sourceAvailable: boolean}> = ({
	sourceAvailable,
}) => {
	const keybindings = useKeybinding();
	const replay = useCallback(
		(direction: 'undo' | 'redo') => {
			cancelActivePointerSessions();
			replayStudioHistory(direction, sourceAvailable, () => {
				const browser = getBrowserStudioOperations();
				const promise = browser
					? browser[direction]()
					: callApi(direction === 'undo' ? '/api/undo' : '/api/redo', {});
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
					.catch(() => {
						// A failed source replay rolls back its queued history entry.
					});
			});
		},
		[sourceAvailable],
	);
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
		subscribeToStudioHistory,
		getStudioHistorySnapshot,
		getStudioHistorySnapshot,
	);
	const canUndo = canReplayStudioHistory(history, 'undo', sourceAvailable);
	const canRedo = canReplayStudioHistory(history, 'redo', sourceAvailable);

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
