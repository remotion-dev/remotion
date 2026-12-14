import {useEffect, useState} from 'react';

export const useControlsActivity = (
	ref: React.RefObject<HTMLDivElement | null>,
	hideControlsWhenPointerDoesntMove: boolean | number,
	isFullscreen: boolean,
) => {
	const [active, setActive] = useState(isFullscreen);

	useEffect(() => {
		const {current} = ref;
		if (!current) {
			return;
		}

		let timeout: ReturnType<typeof setTimeout>;
		const show = () => {
			setActive(true);
			if (hideControlsWhenPointerDoesntMove) {
				clearTimeout(timeout);
				timeout = setTimeout(
					() => setActive(false),
					hideControlsWhenPointerDoesntMove === true
						? 3000
						: hideControlsWhenPointerDoesntMove,
				);
			}
		};

		if (isFullscreen) {
			show();
			const {ownerDocument} = current;
			ownerDocument.addEventListener('keydown', show, true);
			current.addEventListener('focusin', show, true);
			current.addEventListener('pointerdown', show, true);
			current.addEventListener('pointermove', show, true);

			return () => {
				ownerDocument.removeEventListener('keydown', show, true);
				current.removeEventListener('focusin', show, true);
				current.removeEventListener('pointerdown', show, true);
				current.removeEventListener('pointermove', show, true);
				clearTimeout(timeout);
			};
		}

		const hide = () => {
			setActive(false);
			clearTimeout(timeout);
		};

		if (current.matches(':hover')) {
			show();
		} else {
			setActive(false);
		}

		current.addEventListener('mouseenter', show);
		current.addEventListener('mouseleave', hide);
		current.addEventListener('mousemove', show);

		return () => {
			current.removeEventListener('mouseenter', show);
			current.removeEventListener('mouseleave', hide);
			current.removeEventListener('mousemove', show);
			clearTimeout(timeout);
		};
	}, [hideControlsWhenPointerDoesntMove, isFullscreen, ref]);

	return active;
};

export const useHoverState = (
	ref: React.RefObject<HTMLDivElement | null>,
	hideControlsWhenPointerDoesntMove: boolean | number,
) => useControlsActivity(ref, hideControlsWhenPointerDoesntMove, false);
