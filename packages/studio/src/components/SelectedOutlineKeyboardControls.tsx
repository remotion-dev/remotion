import {PlayerInternals} from '@remotion/player';
import {getCanvasLayerMoveChanges, getCanvasNudgeDelta} from '@remotion/sdk';
import type React from 'react';
import {useCallback, useContext, useEffect, useRef} from 'react';
import {Internals} from 'remotion';
import {useKeybinding} from '../helpers/use-keybinding';
import {createCanvasDragPreview} from './canvas-drag-preview';
import {
	canStartSelectedOutlineMove,
	saveSelectedOutlineMove,
	type SelectedOutlineMove,
} from './selected-outline-move';
import type {SelectedOutlineSelection} from './selected-outline-types';
import {useTimelineRefs} from './Timeline/timeline-refs';

type NudgeDelta = NonNullable<ReturnType<typeof getCanvasNudgeDelta>>;

export const SelectedOutlineKeyboardControls: React.FC<{
	readonly getSelection: () => SelectedOutlineSelection;
}> = ({getSelection}) => {
	const {ensureFrameIsInViewport, getCurrentDuration, getCurrentFps} =
		useTimelineRefs();

	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const previewRef = useRef<ReturnType<typeof createCanvasDragPreview> | null>(
		null,
	);
	const {frameBack, frameForward, getCurrentFrame, seek} =
		PlayerInternals.usePlayerMethods();
	const keybindings = useKeybinding();
	const keyboardNudgeSessionRef = useRef<
		(SelectedOutlineMove & NudgeDelta) | null
	>(null);
	const saveKeyboardNudgeSessionRef = useRef<() => void>(() => undefined);

	const saveKeyboardNudgeSession = useCallback(() => {
		const session = keyboardNudgeSessionRef.current;
		if (session === null) {
			return;
		}

		keyboardNudgeSessionRef.current = null;
		const preview = previewRef.current;
		previewRef.current = null;
		if (preview === null) return;
		saveSelectedOutlineMove({
			actionLabel: null,
			changes: getCanvasLayerMoveChanges(session).changes,
			clientId: session.clientId,
			preview,
		});
	}, []);

	useEffect(() => {
		saveKeyboardNudgeSessionRef.current = saveKeyboardNudgeSession;
	}, [saveKeyboardNudgeSession]);

	useEffect(() => {
		return () => {
			saveKeyboardNudgeSessionRef.current();
		};
	}, []);

	const seekWithArrowKey = useCallback(
		(event: KeyboardEvent, {deltaX}: NudgeDelta) => {
			if (deltaX === 0) {
				return;
			}

			event.preventDefault();

			if (deltaX < 0) {
				if (event.altKey) {
					seek(0);
					ensureFrameIsInViewport({
						direction: 'fit-left',
						durationInFrames: getCurrentDuration(),
						frame: 0,
					});
				} else if (event.shiftKey) {
					frameBack(getCurrentFps());
					ensureFrameIsInViewport({
						direction: 'fit-left',
						durationInFrames: getCurrentDuration(),
						frame: Math.max(0, getCurrentFrame() - getCurrentFps()),
					});
				} else {
					frameBack(1);
					ensureFrameIsInViewport({
						direction: 'fit-left',
						durationInFrames: getCurrentDuration(),
						frame: Math.max(0, getCurrentFrame() - 1),
					});
				}

				return;
			}

			if (event.altKey) {
				seek(getCurrentDuration() - 1);
				ensureFrameIsInViewport({
					direction: 'fit-right',
					durationInFrames: getCurrentDuration() - 1,
					frame: getCurrentDuration() - 1,
				});
			} else if (event.shiftKey) {
				frameForward(getCurrentFps());
				ensureFrameIsInViewport({
					direction: 'fit-right',
					durationInFrames: getCurrentDuration(),
					frame: Math.min(
						getCurrentDuration() - 1,
						getCurrentFrame() + getCurrentFps(),
					),
				});
			} else {
				frameForward(1);
				ensureFrameIsInViewport({
					direction: 'fit-right',
					durationInFrames: getCurrentDuration(),
					frame: Math.min(getCurrentDuration() - 1, getCurrentFrame() + 1),
				});
			}
		},
		[
			frameBack,
			frameForward,
			getCurrentFrame,
			seek,
			ensureFrameIsInViewport,
			getCurrentDuration,
			getCurrentFps,
		],
	);

	const onArrowKeyDown = useCallback(
		(event: KeyboardEvent) => {
			const delta = getCanvasNudgeDelta(event);

			if (delta === null) {
				return;
			}

			if (event.altKey) {
				seekWithArrowKey(event, delta);
				return;
			}

			const selection = getSelection();
			switch (selection.type) {
				case 'empty':
				case 'guides-only':
				case 'non-visual':
				case 'fullscreen':
				case 'selection-disabled':
				case 'preview-unavailable':
				case 'outlines-hidden':
				case 'not-editable':
					seekWithArrowKey(event, delta);
					return;
				case 'visual':
					break;
				default:
					throw new Error(
						`Unexpected outline selection: ${selection satisfies never}`,
					);
			}

			const {move, clientId} = selection;
			if (!canStartSelectedOutlineMove(move)) {
				if (move.reasons.includes('computed')) {
					event.preventDefault();
				} else {
					seekWithArrowKey(event, delta);
				}

				return;
			}

			event.preventDefault();

			const previousSession = keyboardNudgeSessionRef.current ?? {
				move,
				clientId,
				deltaX: 0,
				deltaY: 0,
			};
			const session = {
				...previousSession,
				deltaX: previousSession.deltaX + delta.deltaX,
				deltaY: previousSession.deltaY + delta.deltaY,
			};
			keyboardNudgeSessionRef.current = session;
			const preview =
				previewRef.current ??
				createCanvasDragPreview({
					updateDragOverrides,
					setPropStatuses,
					setPropStatusesBatch: null,
					getPropStatuses: (nodePath) =>
						propStatusesRef.current[
							Internals.makeSequencePropsSubscriptionKey(nodePath)
						],
				});
			previewRef.current = preview;
			for (const {nodePathInfo, key, value} of getCanvasLayerMoveChanges(
				session,
			).optimisticValues) {
				preview.setDragOverrides(
					nodePathInfo.sequenceSubscriptionKey,
					key,
					value,
				);
			}
		},
		[
			getSelection,
			seekWithArrowKey,
			updateDragOverrides,
			setPropStatuses,
			propStatusesRef,
		],
	);

	const onArrowKeyUp = useCallback(
		(event: KeyboardEvent) => {
			if (
				getCanvasNudgeDelta(event) === null ||
				keyboardNudgeSessionRef.current === null
			) {
				return;
			}

			event.preventDefault();
			saveKeyboardNudgeSession();
		},
		[saveKeyboardNudgeSession],
	);

	useEffect(() => {
		const keyDownBindings = (
			['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const
		).map((key) =>
			keybindings.registerKeybinding({
				event: 'keydown',
				key,
				callback: onArrowKeyDown,
				commandCtrlKey: false,
				preventDefault: false,
				triggerIfInputFieldFocused: false,
				keepRegisteredWhenNotHighestContext: false,
			}),
		);
		const keyUpBindings = (
			['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const
		).map((key) =>
			keybindings.registerKeybinding({
				event: 'keyup',
				key,
				callback: onArrowKeyUp,
				commandCtrlKey: false,
				preventDefault: false,
				triggerIfInputFieldFocused: false,
				keepRegisteredWhenNotHighestContext: false,
			}),
		);

		return () => {
			for (const binding of [...keyDownBindings, ...keyUpBindings]) {
				binding.unregister();
			}
		};
	}, [keybindings, onArrowKeyDown, onArrowKeyUp]);

	return null;
};
