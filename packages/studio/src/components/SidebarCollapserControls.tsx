import React, {useCallback, useContext, useEffect, useRef} from 'react';
import {Internals} from 'remotion';
import {LIGHT_TEXT} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {isSpecialTab} from '../helpers/is-special-tab';
import {useMobileLayout} from '../helpers/mobile-layout';
import {observeHover} from '../helpers/observe-hover';
import {
	areKeyboardShortcutsDisabled,
	useKeybinding,
} from '../helpers/use-keybinding';
import {
	useKeyboardShortcutAriaKeyShortcuts,
	useKeyboardShortcutLabel,
} from '../helpers/use-keyboard-shortcut-label';
import {
	useResponsiveSidebarStatus,
	useSetInspectorVisible,
} from '../helpers/use-responsive-sidebar-status';
import {SidebarContext} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {ContextMenu} from './ContextMenu';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';
import {WORKSPACE_CORNER_RADIUS} from './layout';
import {getSidebarMenuItems} from './sidebar-menu-items';

const style: React.CSSProperties = {
	display: 'block',
	width: 18,
	height: 18,
	minWidth: 18,
};

export const SidebarCollapserControl: React.FC<{
	readonly side: 'left' | 'right';
}> = ({side}) => {
	const {
		leftSidebarOverlayOpen,
		leftSidebarOverlayPreview,
		onLeftSidebarHoverChange,
		setLeftSidebarOverlayOpen,
		setSidebarCollapsedState,
		sidebarCollapsedStateLeft,
		sidebarCollapsedStateRight,
		sidebarCollapsedDuringDrag,
	} = useContext(SidebarContext);
	const {canvasContent} = useContext(Internals.CompositionManager);
	const specialTabActive = isSpecialTab(canvasContent);
	const keybindings = useKeybinding();
	const setInspectorVisible = useSetInspectorVisible();
	const mobileLayout = useMobileLayout();
	const dockedLeftSidebarStatus = useResponsiveSidebarStatus('left');
	const leftSidebarStatus =
		mobileLayout && leftSidebarOverlayOpen && !leftSidebarOverlayPreview
			? 'expanded'
			: dockedLeftSidebarStatus;
	const rightSidebarStatus = useResponsiveSidebarStatus('right');
	const toggleRef = useRef<SVGSVGElement>(null);
	useEffect(() => {
		const button = toggleRef.current?.closest('button');
		if (!button || side !== 'left' || dockedLeftSidebarStatus !== 'collapsed') {
			return;
		}

		return observeHover({
			element: button,
			onHoverChange: (hovered, event) => {
				// Collapsing keeps the pointer over the icon until it leaves and re-enters.
				if (
					!hovered ||
					(event?.type === 'pointerenter' && event.buttons === 0)
				) {
					onLeftSidebarHoverChange(hovered);
				}
			},
		});
	}, [dockedLeftSidebarStatus, mobileLayout, side, onLeftSidebarHoverChange]);

	const toggleLeft = useCallback(() => {
		if (mobileLayout) {
			setLeftSidebarOverlayOpen(leftSidebarStatus === 'collapsed');
			return;
		}

		setSidebarCollapsedState({
			left: leftSidebarStatus === 'collapsed' ? 'expanded' : 'collapsed',
			right: null,
		});
	}, [
		leftSidebarStatus,
		mobileLayout,
		setLeftSidebarOverlayOpen,
		setSidebarCollapsedState,
	]);

	const toggleRight = useCallback(() => {
		setInspectorVisible(rightSidebarStatus === 'collapsed');
	}, [rightSidebarStatus, setInspectorVisible]);

	const toggleBoth = useCallback(() => {
		if (leftSidebarStatus === rightSidebarStatus) {
			toggleLeft();
			toggleRight();
		} else if (rightSidebarStatus === 'expanded') {
			toggleRight();
		} else {
			toggleLeft();
		}
	}, [leftSidebarStatus, rightSidebarStatus, toggleLeft, toggleRight]);

	const getSidebarContextMenuItems = useCallback(() => {
		if (side === 'left') {
			setLeftSidebarOverlayOpen(false);
		}

		return getSidebarMenuItems({
			side,
			state:
				side === 'left'
					? sidebarCollapsedStateLeft
					: sidebarCollapsedStateRight,
			onStateChange: (state) => {
				setSidebarCollapsedState({
					left: side === 'left' ? state : null,
					right: side === 'right' ? state : null,
				});
			},
		});
	}, [
		setLeftSidebarOverlayOpen,
		setSidebarCollapsedState,
		side,
		sidebarCollapsedStateLeft,
		sidebarCollapsedStateRight,
	]);

	useEffect(() => {
		if (side !== 'left') {
			return;
		}

		const left = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'toggleLeftSidebar',
			callback: toggleLeft,
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

		const zen = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'toggleBothSidebars',
			callback: specialTabActive ? toggleLeft : toggleBoth,
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

		return () => {
			left.unregister();
			zen.unregister();
		};
	}, [keybindings, side, toggleBoth, toggleLeft, specialTabActive]);

	useEffect(() => {
		if (side !== 'right' || specialTabActive) {
			return;
		}

		const right = keybindings.registerKeybinding({
			event: 'keydown',
			action: 'toggleRightSidebar',
			callback: toggleRight,
			preventDefault: true,
			triggerIfInputFieldFocused: false,
			keepRegisteredWhenNotHighestContext: false,
		});

		return () => {
			right.unregister();
		};
	}, [keybindings, side, toggleRight, specialTabActive]);

	const action = side === 'left' ? 'toggleLeftSidebar' : 'toggleRightSidebar';
	const shortcut = useKeyboardShortcutLabel(action);
	const ariaShortcut = useKeyboardShortcutAriaKeyShortcuts(action);
	const disabled = side === 'right' && specialTabActive;
	const shortcutsDisabled = disabled || areKeyboardShortcutsDisabled();
	const expanded =
		!disabled &&
		(side === 'left'
			? leftSidebarOverlayOpen || dockedLeftSidebarStatus === 'expanded'
			: rightSidebarStatus === 'expanded') &&
		sidebarCollapsedDuringDrag !== side;
	const label =
		side === 'left' && leftSidebarOverlayOpen && !mobileLayout
			? 'Dock left sidebar'
			: side === 'left' && leftSidebarOverlayPreview
				? 'Keep left sidebar open'
				: side === 'left' && mobileLayout
					? `${expanded ? 'Close' : 'Open'} left sidebar`
					: `${expanded ? 'Collapse' : 'Expand'} ${side} sidebar`;

	const renderSidebarIcon: RenderInlineAction = useCallback(
		(color) => {
			const dividerX = side === 'left' ? 5.5 : 10.5;
			return (
				<svg
					ref={toggleRef}
					data-sidebar-toggle={side}
					style={style}
					viewBox="-1 -1 18 18"
					aria-hidden="true"
				>
					{expanded ? (
						<path
							fill={color}
							d={
								side === 'left'
									? 'M4.5 .5H5.5V15.5H4.5A4 4 0 0 1 .5 11.5V4.5A4 4 0 0 1 4.5 .5Z'
									: 'M10.5 .5H11.5A4 4 0 0 1 15.5 4.5V11.5A4 4 0 0 1 11.5 15.5H10.5Z'
							}
						/>
					) : null}
					<rect
						x={0.5}
						y={0.5}
						width={15}
						height={15}
						rx={4}
						fill="none"
						stroke={color}
						strokeWidth={1}
					/>
					<path
						d={`M${dividerX} .5V15.5`}
						fill="none"
						stroke={color}
						strokeWidth={1}
					/>
				</svg>
			);
		},
		[expanded, side],
	);

	const control = (
		<ActionTooltip
			label={label}
			shortcut={shortcutsDisabled ? null : shortcut}
			delay={800}
			side={
				side === 'left' && dockedLeftSidebarStatus === 'collapsed'
					? 'right'
					: 'top'
			}
			dismissOnClick
		>
			<InlineAction
				className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				variant={null}
				disabled={disabled}
				onClick={side === 'left' ? toggleLeft : toggleRight}
				renderAction={renderSidebarIcon}
				unhoveredColor={LIGHT_TEXT}
				style={{
					borderRadius: WORKSPACE_CORNER_RADIUS,
				}}
				aria-label={label}
				aria-expanded={expanded}
				aria-controls={
					side === 'left' && expanded ? 'remotion-explorer-panel' : undefined
				}
				aria-keyshortcuts={
					shortcutsDisabled ? undefined : ariaShortcut || undefined
				}
			/>
		</ActionTooltip>
	);

	if (disabled || (side === 'left' && mobileLayout)) {
		return control;
	}

	return (
		<ContextMenu
			getItems={getSidebarContextMenuItems}
			style={{display: 'flex'}}
		>
			{control}
		</ContextMenu>
	);
};
