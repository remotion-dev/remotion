import React, {
	createContext,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
} from 'react';
import {getPortal as getGlobalPortal} from '../components/Menu/portals';
import {
	isPointerSessionRelease,
	observePointerRelease,
} from '../helpers/pointer-session';
import {useKeybinding} from '../helpers/use-keybinding';
import {HighestZIndexContext} from './highest-z-index';
import {getClickLock} from './input-dragger-click-lock';
import {getActiveStudioDialog, StudioDialogContext} from './studio-dialog';

type ZIndex = {
	currentIndex: number;
};

export const ZIndexContext = createContext<ZIndex>({
	currentIndex: 0,
});

const margin: React.CSSProperties = {
	margin: 'auto',
};

const EscapeHook: React.FC<{
	readonly onEscape: () => void;
}> = ({onEscape}) => {
	const keybindings = useKeybinding();

	useLayoutEffect(() => {
		const escape = keybindings.registerKeybinding({
			event: 'keydown',
			key: 'Escape',
			callback: onEscape,
			commandCtrlKey: false,
			preventDefault: true,
			// To dismiss the Quick Switcher menu if input is focused
			triggerIfInputFieldFocused: true,
			keepRegisteredWhenNotHighestContext: false,
		});

		return () => {
			escape.unregister();
		};
	}, [keybindings, onEscape]);

	return null;
};

export const HigherZIndex: React.FC<{
	readonly onEscape: () => void;
	readonly onOutsideClick: ((target: Node) => void) | null;
	readonly children: React.ReactNode;
	readonly disabled?: boolean;
	readonly containerStyle?: React.CSSProperties | null;
	readonly outsideClickButton?: 'any' | 'primary';
}> = ({
	children,
	onEscape,
	onOutsideClick,
	disabled,
	containerStyle = null,
	outsideClickButton = 'any',
}) => {
	const context = useContext(ZIndexContext);
	const highestContext = useContext(HighestZIndexContext);
	const {registerZIndex, unregisterZIndex} = highestContext;
	const dialog = useContext(StudioDialogContext);
	const containerRef = useRef<HTMLDivElement>(null);
	const highestIndexRef = useRef(highestContext.highestIndex);
	const onOutsideClickRef = useRef(onOutsideClick);
	const outsideClickButtonRef = useRef(outsideClickButton);
	const hasOutsideClick = onOutsideClick !== null;

	const currentIndex = disabled
		? context.currentIndex
		: context.currentIndex + 1;

	useLayoutEffect(() => {
		highestIndexRef.current = highestContext.highestIndex;
		onOutsideClickRef.current = onOutsideClick;
		outsideClickButtonRef.current = outsideClickButton;
	}, [highestContext.highestIndex, onOutsideClick, outsideClickButton]);

	useLayoutEffect(() => {
		if (disabled) {
			return;
		}

		registerZIndex(currentIndex);
		return () => unregisterZIndex(currentIndex);
	}, [currentIndex, disabled, registerZIndex, unregisterZIndex]);

	useLayoutEffect(() => {
		if (disabled || !hasOutsideClick) {
			return;
		}

		let endPointerSession: (() => void) | null = null;

		const listener = (downEvent: PointerEvent) => {
			if (
				outsideClickButtonRef.current === 'primary' &&
				downEvent.button !== 0
			) {
				return;
			}

			const outsideClick = !containerRef.current?.contains(
				downEvent.target as Node,
			);
			if (!outsideClick) {
				return;
			}

			// The topmost layer owns the full pointer gesture. Layers may mount or
			// unmount before pointerup, but that must not cancel or transfer dismissal.
			if (
				highestIndexRef.current !== currentIndex ||
				getActiveStudioDialog() !== dialog
			) {
				return;
			}

			endPointerSession?.();
			endPointerSession = observePointerRelease({
				event: downEvent,
				onEnd: (reason, upEvent) => {
					endPointerSession = null;
					if (isPointerSessionRelease(reason, upEvent) && !getClickLock()) {
						const target =
							document.elementFromPoint(upEvent.clientX, upEvent.clientY) ??
							(upEvent.target as Element);
						if (document.contains(target)) {
							upEvent.stopPropagation();
							onOutsideClickRef.current?.(target);
						}
					}
				},
			});
		};

		window.addEventListener('pointerdown', listener, true);
		return () => {
			endPointerSession?.();
			endPointerSession = null;

			return window.removeEventListener('pointerdown', listener, true);
		};
	}, [currentIndex, dialog, disabled, hasOutsideClick]);

	const value = useMemo((): ZIndex => {
		return {
			currentIndex,
		};
	}, [currentIndex]);

	return (
		<ZIndexContext.Provider value={value}>
			{disabled ? null : <EscapeHook onEscape={onEscape} />}
			<div ref={containerRef} style={containerStyle ?? margin}>
				{children}
			</div>
		</ZIndexContext.Provider>
	);
};

export const useZIndex = () => {
	const context = useContext(ZIndexContext);
	const highestContext = useContext(HighestZIndexContext);
	const dialog = useContext(StudioDialogContext);
	const isHighestContext = highestContext.highestIndex === context.currentIndex;

	return useMemo(
		() => ({
			currentZIndex: context.currentIndex,
			getPortal: () => dialog ?? getGlobalPortal(context.currentIndex),
			highestZIndex: highestContext.highestIndex,
			isHighestContext,
			tabIndex: isHighestContext ? 0 : -1,
		}),
		[
			context.currentIndex,
			dialog,
			highestContext.highestIndex,
			isHighestContext,
		],
	);
};
