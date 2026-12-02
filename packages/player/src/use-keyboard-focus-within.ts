import {useEffect, useState} from 'react';

// True while focus is inside `ref` and got there with Tab / Shift+Tab.
// Focus set from code (the Player focuses the play button whenever playback
// starts or stops) or by clicking doesn't count, otherwise the controls
// would never fade during playback.
export const useKeyboardFocusWithin = (
	ref: React.RefObject<HTMLDivElement | null>,
) => {
	const [focused, setFocused] = useState(false);

	useEffect(() => {
		const {current} = ref;
		if (!current) {
			return;
		}

		const {ownerDocument} = current;
		let lastKeyWasTab = false;

		const onKeyDown = (e: KeyboardEvent) => {
			lastKeyWasTab = e.key === 'Tab';
		};

		const onFocusIn = () => {
			if (lastKeyWasTab) {
				setFocused(true);
			}
		};

		const onFocusOut = (e: FocusEvent) => {
			if (!current.contains(e.relatedTarget as Node | null)) {
				setFocused(false);
			}
		};

		const onPointerDown = () => {
			lastKeyWasTab = false;
			setFocused(false);
		};

		ownerDocument.addEventListener('keydown', onKeyDown, true);
		current.addEventListener('focusin', onFocusIn);
		current.addEventListener('focusout', onFocusOut);
		current.addEventListener('pointerdown', onPointerDown, true);

		return () => {
			ownerDocument.removeEventListener('keydown', onKeyDown, true);
			current.removeEventListener('focusin', onFocusIn);
			current.removeEventListener('focusout', onFocusOut);
			current.removeEventListener('pointerdown', onPointerDown, true);
		};
	}, [ref]);

	return focused;
};
