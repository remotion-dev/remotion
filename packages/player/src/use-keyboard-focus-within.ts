import {useEffect, useState} from 'react';

const isFocusVisible = (element: Element) => {
	try {
		return element.matches(':focus-visible');
	} catch {
		return false;
	}
};

// True while focus is inside `ref` and got there from the keyboard.
// Focus set from code (the Player focuses the play button whenever playback
// starts or stops) or by clicking doesn't count, otherwise the controls
// would never fade during playback.
export const useKeyboardFocusWithin = (
	ref: React.RefObject<HTMLDivElement | null>,
	programmaticFocusRef: React.RefObject<boolean> | null,
) => {
	const [focused, setFocused] = useState(false);

	useEffect(() => {
		const {current} = ref;
		if (!current) {
			return;
		}

		const {ownerDocument} = current;
		let lastKeyWasTab = false;

		const onKeyDownCapture = (e: KeyboardEvent) => {
			lastKeyWasTab = e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey;
		};

		// Runs after the page had a chance to cancel the Tab
		const onKeyDownBubble = (e: KeyboardEvent) => {
			if (e.defaultPrevented) {
				lastKeyWasTab = false;
			}
		};

		const onPointerDown = () => {
			lastKeyWasTab = false;
			setFocused(false);
		};

		const onFocusIn = (e: FocusEvent) => {
			const viaTab = lastKeyWasTab;
			lastKeyWasTab = false;

			if (!(e.target instanceof Element) || !current.contains(e.target)) {
				return;
			}

			if (programmaticFocusRef?.current) {
				return;
			}

			// Tab from a parent document (e.g. the Player is in an iframe)
			// doesn't fire a keydown here, so fall back to :focus-visible.
			if (viaTab || isFocusVisible(e.target)) {
				setFocused(true);
			}
		};

		const onFocusOut = (e: FocusEvent) => {
			if (!current.contains(e.relatedTarget as Node | null)) {
				setFocused(false);
			}
		};

		ownerDocument.addEventListener('keydown', onKeyDownCapture, true);
		ownerDocument.addEventListener('keydown', onKeyDownBubble);
		ownerDocument.addEventListener('pointerdown', onPointerDown, true);
		ownerDocument.addEventListener('focusin', onFocusIn, true);
		current.addEventListener('focusout', onFocusOut);

		return () => {
			ownerDocument.removeEventListener('keydown', onKeyDownCapture, true);
			ownerDocument.removeEventListener('keydown', onKeyDownBubble);
			ownerDocument.removeEventListener('pointerdown', onPointerDown, true);
			ownerDocument.removeEventListener('focusin', onFocusIn, true);
			current.removeEventListener('focusout', onFocusOut);
		};
	}, [programmaticFocusRef, ref]);

	return focused;
};
