import {PlayerInternals} from '@remotion/player';
import type {SetStateAction} from 'react';
import React, {useCallback, useLayoutEffect, useMemo, useRef} from 'react';
import ReactDOM from 'react-dom';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	selectableHoverStyle,
} from '../../helpers/hoverable';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from '../../helpers/pointer-session';
import {getStudioExperimentalNewLayout} from '../../helpers/studio-runtime-config';
import {HigherZIndex, useZIndex} from '../../state/z-index';
import {navigationIconButtonStyle, WORKSPACE_CORNER_RADIUS} from '../layout';
import {MENU_TOOLBAR_HEIGHT} from '../menu-toolbar-height';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {MenuContent} from '../NewComposition/MenuContent';
import {MENU_INITIATOR_CLASSNAME, isMenuItem} from './is-menu-item';
import {menuContainerTowardsBottom, outerPortal} from './styles';

const MENU_ITEM_HEIGHT = 24;
const MENU_ITEM_VERTICAL_MARGIN = (MENU_TOOLBAR_HEIGHT - MENU_ITEM_HEIGHT) / 2;

const container: React.CSSProperties = {
	alignItems: 'center',
	boxSizing: 'border-box',
	display: 'inline-flex',
	fontSize: 13,
	height: MENU_ITEM_HEIGHT,
	justifyContent: 'center',
	padding: '0 8px',
	cursor: 'default',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	border: 'none',
};

export type MenuId =
	| 'remotion'
	| 'file'
	| 'view'
	| 'composition'
	| 'tools'
	| 'help';

export type Menu = {
	id: MenuId;
	label: React.ReactNode;
	items: ComboboxValue[];
	leaveLeftPadding: boolean;
	// Declared when the label is only an icon, so the trigger keeps a
	// discernible name for assistive technology. `null` means the visible
	// label already names the trigger.
	ariaLabel: string | null;
};

export const MenuItem: React.FC<{
	readonly label: React.ReactNode;
	readonly id: MenuId;
	readonly selected: boolean;
	readonly onItemSelected: (s: SetStateAction<string | null>) => void;
	readonly onItemHovered: (id: MenuId) => void;
	readonly onItemQuit: () => void;
	readonly onPreviousMenu: () => void;
	readonly onNextMenu: () => void;
	readonly menu: Menu;
	readonly leaveLeftPadding: boolean;
}> = ({
	label: itemName,
	selected,
	id,
	onItemSelected,
	onItemHovered,
	onItemQuit,
	onPreviousMenu,
	onNextMenu,
	menu,
}) => {
	const ref = useRef<HTMLButtonElement>(null);
	const size = PlayerInternals.useElementSize(ref, {
		triggerOnWindowResize: true,
		shouldApplyCssTransforms: true,
	});
	const {tabIndex, getPortal} = useZIndex();
	const experimentalLayout = getStudioExperimentalNewLayout();
	const refreshSize = size?.refresh;
	useLayoutEffect(() => {
		if (selected) {
			refreshSize?.();
		}
	}, [selected, refreshSize]);

	const containerStyle = useMemo((): React.CSSProperties => {
		return {
			...container,
			borderRadius: id === 'remotion' ? WORKSPACE_CORNER_RADIUS : 3,
			...(experimentalLayout && id === 'remotion'
				? navigationIconButtonStyle
				: null),
			...selectableHoverStyle(selected),
		};
	}, [experimentalLayout, id, selected]);

	const portalStyle = useMemo((): React.CSSProperties | null => {
		if (!selected || !size) {
			return null;
		}

		return {
			...menuContainerTowardsBottom,
			left: size.left,
			transform: experimentalLayout
				? `translateX(min(0px, calc(${size.windowSize.width - size.left}px - 100%)))`
				: undefined,
			top: size.top + size.height + MENU_ITEM_VERTICAL_MARGIN,
		};
	}, [experimentalLayout, selected, size]);

	// Not for styling (which is done via CSS :hover), but for switching
	// between menus when a menu is already open.
	const onPointerEnter = useCallback(() => {
		onItemHovered(id);
	}, [id, onItemHovered]);

	const onPointerDown: React.PointerEventHandler<HTMLButtonElement> =
		useCallback(
			(e) => {
				// Prevent deselection of currently selected items
				e.stopPropagation();
				if (e.button !== 0) {
					return;
				}

				onItemSelected(id);

				startCapturedPointerSession({
					event: e.nativeEvent,
					captureTarget: e.currentTarget,
					onEnd: (reason, evt) => {
						if (isPointerSessionRelease(reason, evt)) {
							const target = document.elementFromPoint(
								evt.clientX,
								evt.clientY,
							);
							if (!target || !isMenuItem(target as HTMLElement)) {
								onItemQuit();
							}
						}
					},
				});
			},
			[id, onItemQuit, onItemSelected],
		);

	const onMenuPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			// Prevent deselection of currently selected items
			e.stopPropagation();
		},
		[],
	);

	const onClick: React.MouseEventHandler<HTMLButtonElement> = useCallback(
		(e) => {
			e.stopPropagation();
			const isKeyboardInitiated = e.detail === 0;

			if (!isKeyboardInitiated) {
				return;
			}

			onItemSelected((p) => {
				return p === null ? id : null;
			});
		},
		[id, onItemSelected],
	);

	const outerStyle = useMemo(() => {
		return {
			...outerPortal,
			top: (size?.top ?? 0) + (size?.height ?? 0) + MENU_ITEM_VERTICAL_MARGIN,
		};
	}, [size]);

	return (
		<>
			<button
				ref={ref}
				role="button"
				aria-label={menu.ariaLabel ?? undefined}
				aria-expanded={experimentalLayout ? selected : undefined}
				tabIndex={tabIndex}
				onPointerEnter={onPointerEnter}
				onPointerDown={onPointerDown}
				onClick={onClick}
				style={containerStyle}
				type="button"
				className={`${MENU_INITIATOR_CLASSNAME} ${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
			>
				{itemName}
			</button>
			{portalStyle
				? ReactDOM.createPortal(
						<div className="css-reset" style={outerStyle}>
							<HigherZIndex onEscape={onItemQuit} onOutsideClick={onItemQuit}>
								<div style={portalStyle} onPointerDown={onMenuPointerDown}>
									<MenuContent
										menuTrigger={ref.current}
										onNextMenu={onPreviousMenu}
										onPreviousMenu={onNextMenu}
										values={menu.items}
										onHide={onItemQuit}
										leaveLeftSpace={menu.leaveLeftPadding}
										preselectIndex={false}
										topItemCanBeUnselected
										fixedHeight={null}
									/>
								</div>
							</HigherZIndex>
						</div>,
						getPortal(),
					)
				: null}
		</>
	);
};
