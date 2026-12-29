import React, {useCallback, useContext, useEffect} from 'react';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {LIGHT_TEXT} from '../helpers/colors';
import {cancelActivePointerSessions} from '../helpers/escape-cancelable-pointer-session';
import type {HistoryDirection} from '../helpers/source-history';
import {getSourceMutationRevision} from '../helpers/source-mutation-queue';
import {
	canReplayStudioHistory,
	getStudioHistoryLabel,
	replayStudioHistory,
	subscribeToStudioHistory,
} from '../helpers/studio-history';
import {getSpecialTabType, pushUrl} from '../helpers/url-state';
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
import {EditorPanelsContext} from '../state/editor-panels';
import {ActionTooltip} from './ActionTooltip';
import {callApi} from './call-api';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';

const iconStyle: React.CSSProperties = {
	width: 14,
	height: 14,
};

type HistoryButtonProps = {
	readonly direction: HistoryDirection;
	readonly sourceAvailable: boolean;
};

const labels = {undo: 'Undo', redo: 'Redo'};
const renderUndo: RenderInlineAction = (color) => (
	<UndoIcon style={iconStyle} color={color} />
);
const renderRedo: RenderInlineAction = (color) => (
	<RedoIcon style={iconStyle} color={color} />
);

const HistoryTooltipLabel: React.FC<HistoryButtonProps> = ({
	direction,
	sourceAvailable,
}) => {
	const getLabel = () => getStudioHistoryLabel(direction, sourceAvailable);
	const action = useSyncExternalStore(
		subscribeToStudioHistory,
		getLabel,
		getLabel,
	);
	return action ? `${labels[direction]} · ${action}` : labels[direction];
};

const HistoryButton: React.FC<HistoryButtonProps> = ({
	direction,
	sourceAvailable,
}) => {
	const keybindings = useKeybinding();
	const {activeId, dispatch} = useContext(EditorPanelsContext);
	const replay = useCallback(() => {
		cancelActivePointerSessions();
		replayStudioHistory(direction, sourceAvailable, (expectedEntryId) => {
			const browser = getBrowserStudioOperations();
			const request = {expectedEntryId};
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
						if (typeof response.route !== 'string') {
							dispatch(response.route);
							return;
						}

						const type = getSpecialTabType(response.route);
						if (type) {
							dispatch({
								type: 'open',
								panelId: activeId,
								content: {type},
								index: null,
							});
						} else {
							pushUrl(response.route);
						}
					}
				})
				.catch(() => {});
		});
	}, [activeId, direction, dispatch, sourceAvailable]);

	useEffect(() => {
		// Color pickers commit edits while their popup remains open. Keep undo and redo available in that higher z-index context.
		const binding = keybindings.registerKeybinding({
			event: 'keydown',
			action: direction,
			callback: replay,
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: true,
		});

		return binding.unregister;
	}, [direction, keybindings, replay]);

	const shortcut = useKeyboardShortcutLabel(direction);
	const ariaShortcut = useKeyboardShortcutAriaKeyShortcuts(direction);
	const shortcutsDisabled = areKeyboardShortcutsDisabled();
	const canReplay = () => canReplayStudioHistory(direction, sourceAvailable);
	const enabled = useSyncExternalStore(
		subscribeToStudioHistory,
		canReplay,
		canReplay,
	);

	return (
		<ActionTooltip
			label={
				<HistoryTooltipLabel
					direction={direction}
					sourceAvailable={sourceAvailable}
				/>
			}
			shortcut={shortcutsDisabled ? null : shortcut}
			delay={800}
			dismissOnClick
		>
			<InlineAction
				variant={null}
				onClick={replay}
				renderAction={direction === 'undo' ? renderUndo : renderRedo}
				aria-label={labels[direction]}
				aria-keyshortcuts={
					shortcutsDisabled ? undefined : ariaShortcut || undefined
				}
				disabled={!enabled}
				unhoveredColor={LIGHT_TEXT}
			/>
		</ActionTooltip>
	);
};

const UndoRedoButtonsInner: React.FC<{
	readonly sourceAvailable: boolean;
}> = ({sourceAvailable}) => {
	return (
		<>
			<HistoryButton direction="undo" sourceAvailable={sourceAvailable} />
			<HistoryButton direction="redo" sourceAvailable={sourceAvailable} />
		</>
	);
};

export const UndoRedoButtons = React.memo(UndoRedoButtonsInner);
