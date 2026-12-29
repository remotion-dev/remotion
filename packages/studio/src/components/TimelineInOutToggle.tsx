import {PlayerInternals} from '@remotion/player';
import React, {
	createRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useContext,
} from 'react';
import {Internals} from 'remotion';
import {BLUE} from '../helpers/colors';
import {
	areKeyboardShortcutsDisabled,
	useKeybinding,
} from '../helpers/use-keybinding';
import {
	useKeyboardShortcutAriaKeyShortcuts,
	useKeyboardShortcutLabel,
} from '../helpers/use-keyboard-shortcut-label';
import {
	TimelineInPointer,
	TimelineOutPointer,
} from '../icons/timelineInOutPointer';
import {ActivePanelContext} from '../state/editor-panels';
import {
	useTimelineInOutFramePosition,
	useTimelineSetInOutFramePosition,
	useToggleTimelineInOutPoint,
} from '../state/in-out';
import {ActionTooltip} from './ActionTooltip';
import {ControlButton} from './ControlButton';

const style: React.CSSProperties = {
	width: 16,
	height: 16,
};

const buttonStyle: React.CSSProperties = {
	width: 18,
};

export const inOutHandles = createRef<{
	inMarkClick: (e: KeyboardEvent | null) => void;
	outMarkClick: (e: KeyboardEvent | null) => void;
	clearMarks: () => void;
}>();

export const TimelineInOutPointToggle: React.FC<{
	readonly hidden: boolean;
}> = ({hidden}) => {
	const togglePoint = useToggleTimelineInOutPoint();
	const {setInAndOutFrames} = useTimelineSetInOutFramePosition();
	const videoConfig = Internals.useUnsafeVideoConfig();
	const keybindings = useKeybinding();
	const {getCurrentFrame} = PlayerInternals.usePlayerMethods();

	const onInOutClear = useCallback(
		(composition: string) => {
			setInAndOutFrames((prev) => {
				return {
					...prev,
					[composition]: {
						inFrame: null,
						outFrame: null,
					},
				};
			});
		},
		[setInAndOutFrames],
	);

	const onInMark = useCallback(
		(e: KeyboardEvent | React.MouseEvent | null) => {
			togglePoint('inFrame', e?.shiftKey ? null : getCurrentFrame());
		},
		[getCurrentFrame, togglePoint],
	);

	const onOutMark = useCallback(
		(e: KeyboardEvent | React.MouseEvent | null) => {
			togglePoint('outFrame', e?.shiftKey ? null : getCurrentFrame());
		},
		[getCurrentFrame, togglePoint],
	);

	const confId = videoConfig?.id;

	useEffect(() => {
		if (!confId) {
			return;
		}

		const iKey = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'setInPoint',
			callback: (e) => {
				onInMark(e);
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});
		const oKey = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'setOutPoint',
			callback: (e) => {
				onOutMark(e);
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});
		const xKey = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'clearInOutPoints',
			callback: () => {
				onInOutClear(confId);
			},
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});
		return () => {
			oKey.unregister();
			iKey.unregister();
			xKey.unregister();
		};
	}, [confId, keybindings, onInMark, onInOutClear, onOutMark]);

	const activePanel = useContext(ActivePanelContext);
	useImperativeHandle(
		activePanel ? inOutHandles : null,
		() => {
			return {
				clearMarks: () => {
					if (!confId) {
						return;
					}

					onInOutClear(confId);
				},
				inMarkClick: onInMark,
				outMarkClick: onOutMark,
			};
		},
		[confId, onInMark, onInOutClear, onOutMark],
	);

	return hidden ? null : (
		<TimelineInOutButtons onInMark={onInMark} onOutMark={onOutMark} />
	);
};

const TimelineInOutButtons: React.FC<{
	readonly onInMark: React.MouseEventHandler<HTMLButtonElement>;
	readonly onOutMark: React.MouseEventHandler<HTMLButtonElement>;
}> = ({onInMark, onOutMark}) => {
	const inShortcut = useKeyboardShortcutLabel('setInPoint');
	const outShortcut = useKeyboardShortcutLabel('setOutPoint');
	const inAriaShortcut = useKeyboardShortcutAriaKeyShortcuts('setInPoint');
	const outAriaShortcut = useKeyboardShortcutAriaKeyShortcuts('setOutPoint');
	const shortcutsDisabled = areKeyboardShortcutsDisabled();
	const {inFrame, outFrame} = useTimelineInOutFramePosition();
	const togglePoint = useToggleTimelineInOutPoint();
	const videoConfig = Internals.useUnsafeVideoConfig();
	const timelinePosition = Internals.Timeline.useTimelinePosition();
	const isFirstFrame = timelinePosition === 0;
	const isLastFrame =
		timelinePosition === (videoConfig?.durationInFrames ?? 1) - 1;

	return (
		<>
			<ActionTooltip
				label="In point"
				shortcut={shortcutsDisabled ? null : inShortcut}
				delay={800}
				dismissOnClick
			>
				<ControlButton
					aria-label="In point"
					aria-description="Right click to clear"
					aria-keyshortcuts={
						shortcutsDisabled ? undefined : inAriaShortcut || undefined
					}
					style={buttonStyle}
					onClick={onInMark}
					onContextMenu={(event) => {
						event.preventDefault();
						togglePoint('inFrame', null);
					}}
					disabled={!videoConfig || isFirstFrame}
				>
					{(color) => (
						<TimelineInPointer
							color={inFrame === null ? color : BLUE}
							style={style}
						/>
					)}
				</ControlButton>
			</ActionTooltip>
			<ActionTooltip
				label="Out point"
				shortcut={shortcutsDisabled ? null : outShortcut}
				delay={800}
				dismissOnClick
			>
				<ControlButton
					aria-label="Out point"
					aria-description="Right click to clear"
					aria-keyshortcuts={
						shortcutsDisabled ? undefined : outAriaShortcut || undefined
					}
					style={buttonStyle}
					onClick={onOutMark}
					onContextMenu={(event) => {
						event.preventDefault();
						togglePoint('outFrame', null);
					}}
					disabled={!videoConfig || isLastFrame}
				>
					{(color) => (
						<TimelineOutPointer
							color={outFrame === null ? color : BLUE}
							style={style}
						/>
					)}
				</ControlButton>
			</ActionTooltip>
		</>
	);
};
