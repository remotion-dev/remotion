import {PlayerInternals} from '@remotion/player';
import type {PointerEvent} from 'react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import ReactDOM from 'react-dom';
import {
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_06,
} from '../../helpers/colors';
import {HOVERABLE_CLASS_NAME, hoverableStyle} from '../../helpers/hoverable';
import {useMobileLayout} from '../../helpers/mobile-layout';
import {observeHover} from '../../helpers/observe-hover';
import {areKeyboardShortcutsDisabled} from '../../helpers/use-keybinding';
import {CaretRight} from '../../icons/caret';
import {useZIndex} from '../../state/z-index';
import {KeyboardShortcutLabel} from '../KeyboardShortcutLabel';
import {Row, Spacing} from '../layout';
import type {SubMenu} from '../NewComposition/ComboBox';
import {MENU_ITEM_CLASSNAME} from './is-menu-item';
import {
	MAX_MENU_WIDTH,
	MAX_MOBILE_MENU_WIDTH,
	MENU_ITEM_INSET,
	SUBMENU_LEFT_INSET,
	menuContainerTowardsBottom,
	menuItemLeftSpace,
	menuItemStyle,
} from './styles';
import {SubMenuComponent} from './SubMenu';

const labelStyle: React.CSSProperties = {
	fontSize: 13,
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	whiteSpace: 'nowrap',
	flex: 1,
};

const keyHintCss: React.CSSProperties = {
	flexDirection: 'row',
	color: LIGHT_TEXT,
	opacity: 0.8,
	fontSize: 13,
};

export type SubMenuActivated = false | 'with-mouse' | 'without-mouse';

export const MenuSubItem: React.FC<{
	readonly label: React.ReactNode;
	readonly id: string;
	readonly onActionChosen: (
		id: string,
		e: PointerEvent<HTMLDivElement>,
	) => void;
	readonly selected: boolean;
	readonly onItemSelected: (id: string) => void;
	readonly keyHint: string | null;
	readonly leaveLeftSpace: boolean;
	readonly leftItem: React.ReactNode;
	readonly menuTrigger: HTMLElement | null;
	readonly subMenu: SubMenu | null;
	readonly onQuitMenu: () => void;
	readonly subMenuActivated: SubMenuActivated;
	readonly setSubMenuActivated: React.Dispatch<
		React.SetStateAction<SubMenuActivated>
	>;
	readonly disabled?: boolean;
}> = ({
	menuTrigger,
	label,
	leaveLeftSpace,
	leftItem,
	onActionChosen,
	id,
	selected,
	onItemSelected,
	keyHint,
	subMenu,
	onQuitMenu,
	subMenuActivated,
	setSubMenuActivated,
	disabled,
}) => {
	const [hovered, setHovered] = useState(false);
	const hoveredRef = useRef(false);
	const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const ref = useRef<HTMLDivElement>(null);
	const size = PlayerInternals.useElementSize(ref, {
		triggerOnWindowResize: true,
		shouldApplyCssTransforms: true,
	});
	const mobileLayout = useMobileLayout();
	const {getPortal} = useZIndex();

	const style = useMemo((): React.CSSProperties => {
		const highlighted = selected && !disabled;
		const background = highlighted ? WHITE_ALPHA_06 : TRANSPARENT;
		const color = highlighted ? WHITE : LIGHT_TEXT;
		return {
			...menuItemStyle,
			...hoverableStyle({
				idleBackground: background,
				hoverBackground: background,
				idleColor: color,
				hoverColor: color,
			}),
			opacity: disabled ? 0.5 : 1,
			cursor: 'default',
		};
	}, [selected, disabled]);

	const onPointerUp = useCallback(
		(e: PointerEvent<HTMLDivElement>) => {
			if (disabled || e.button !== 0) {
				return;
			}

			if (subMenu) {
				onItemSelected(id);
				setSubMenuActivated('with-mouse');
				return;
			}

			onActionChosen(id, e);
		},
		[
			disabled,
			id,
			onActionChosen,
			onItemSelected,
			setSubMenuActivated,
			subMenu,
		],
	);

	useEffect(() => {
		const element = ref.current;
		hoveredRef.current = false;
		setHovered(false);
		if (!element || disabled) {
			return;
		}

		return observeHover({
			element,
			onHoverChange: (isHovered) => {
				hoveredRef.current = isHovered;
				if (!isHovered && hoverTimer.current !== null) {
					clearTimeout(hoverTimer.current);
					hoverTimer.current = null;
				}

				setHovered(isHovered);
				if (isHovered) {
					onItemSelected(id);
				}
			},
		});
	}, [disabled, id, onItemSelected]);

	const onQuitSubmenu = useCallback(() => {
		setSubMenuActivated(false);
	}, [setSubMenuActivated]);

	const portalStyle = useMemo((): React.CSSProperties | null => {
		if (!selected || !size || !subMenu || !subMenuActivated) {
			return null;
		}

		const left = size.left + size.width + SUBMENU_LEFT_INSET;
		const minSpaceRequired = mobileLayout
			? MAX_MOBILE_MENU_WIDTH
			: MAX_MENU_WIDTH;
		const spaceToLeft = size.left;
		const spaceToRight = size.windowSize.width - size.left - size.width;
		const canOpenOnRight =
			spaceToRight >= minSpaceRequired || spaceToRight >= spaceToLeft;

		return {
			...menuContainerTowardsBottom,
			...(canOpenOnRight
				? {left}
				: {
						right: size.windowSize.width - size.left + SUBMENU_LEFT_INSET,
					}),
			top: size.top - MENU_ITEM_INSET,
		};
	}, [mobileLayout, selected, size, subMenu, subMenuActivated]);

	useEffect(() => {
		if (!hovered || !selected || !subMenu || disabled) {
			return;
		}

		hoverTimer.current = setTimeout(() => {
			hoverTimer.current = null;
			if (hoveredRef.current && ref.current?.matches(':hover')) {
				setSubMenuActivated('with-mouse');
			}
		}, 100);
		return () => {
			if (hoverTimer.current !== null) {
				clearTimeout(hoverTimer.current);
				hoverTimer.current = null;
			}
		};
	}, [disabled, hovered, selected, setSubMenuActivated, subMenu]);

	useEffect(() => {
		if (selected) {
			ref.current?.scrollIntoView({
				// block is vertical alignment, inline is horizontal alignment. So we use "block"
				block: 'nearest',
			});
		}
	}, [selected]);

	return (
		<div
			ref={ref}
			aria-label={typeof label === 'string' ? label : undefined}
			aria-disabled={disabled || undefined}
			onPointerUp={onPointerUp}
			role="button"
			className={MENU_ITEM_CLASSNAME}
		>
			<Row align="center" className={HOVERABLE_CLASS_NAME} style={style}>
				{leaveLeftSpace ? (
					<>
						<div style={menuItemLeftSpace}>{leftItem}</div>
						<Spacing x={1} />
					</>
				) : null}
				<div style={labelStyle}>{label}</div> <Spacing x={2} />
				{subMenu ? <CaretRight /> : null}
				{keyHint && !areKeyboardShortcutsDisabled() ? (
					<KeyboardShortcutLabel shortcut={keyHint} style={keyHintCss} />
				) : null}
				{portalStyle && subMenu
					? ReactDOM.createPortal(
							<SubMenuComponent
								menuTrigger={menuTrigger}
								onQuitFullMenu={onQuitMenu}
								subMenu={subMenu}
								onQuitSubMenu={onQuitSubmenu}
								portalStyle={portalStyle}
								subMenuActivated={subMenuActivated}
							/>,
							getPortal(),
						)
					: null}
			</Row>
		</div>
	);
};
