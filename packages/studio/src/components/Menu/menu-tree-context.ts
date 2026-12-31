import {createContext, useContext, useEffect} from 'react';
import {
	getActiveStudioDialog,
	StudioDialogContext,
} from '../../state/studio-dialog';

let nextMenuTreeId = 0;

export const getNextMenuTreeId = () => nextMenuTreeId++;

export const MenuTreeContext = createContext<number | null>(null);

export const isNodeInMenuTree = (node: Node, menuTreeId: number) => {
	const element = node instanceof Element ? node : node.parentElement;
	return (
		element?.closest(`[data-remotion-menu-tree-id="${menuTreeId}"]`) !== null
	);
};

export const useDismissMenuOnOutsidePointerDown = ({
	enabled,
	menuTreeId,
	onHide,
}: {
	readonly enabled: boolean;
	readonly menuTreeId: number;
	readonly onHide: () => void;
}) => {
	const dialog = useContext(StudioDialogContext);
	useEffect(() => {
		if (!enabled) {
			return;
		}

		const shouldDismiss = (target: Node) =>
			getActiveStudioDialog() === dialog &&
			!isNodeInMenuTree(target, menuTreeId);

		const dismissWithoutClickThrough = (event: PointerEvent) => {
			if (event.button !== 0 || !shouldDismiss(event.target as Node)) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			event.stopImmediatePropagation();
			onHide();
		};

		// Iframe pointer events don't bubble to the parent window. Firefox
		// updates activeElement after the window blur event.
		let focusTimeout: number | undefined;
		const onWindowBlur = () => {
			window.clearTimeout(focusTimeout);
			focusTimeout = window.setTimeout(() => {
				const {activeElement} = document;
				if (
					activeElement instanceof HTMLIFrameElement &&
					shouldDismiss(activeElement)
				) {
					onHide();
				}
			}, 0);
		};

		window.addEventListener('pointerdown', dismissWithoutClickThrough, true);
		window.addEventListener('blur', onWindowBlur);

		return () => {
			window.clearTimeout(focusTimeout);
			window.removeEventListener('blur', onWindowBlur);
			window.removeEventListener(
				'pointerdown',
				dismissWithoutClickThrough,
				true,
			);
		};
	}, [dialog, enabled, menuTreeId, onHide]);
};
