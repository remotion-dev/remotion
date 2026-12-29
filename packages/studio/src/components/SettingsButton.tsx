import React, {useCallback, useContext, useRef} from 'react';
import {Internals} from 'remotion';
import {LIGHT_TEXT, WARNING_COLOR} from '../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../helpers/hoverable';
import {GearIcon} from '../icons/gear';
import {SidebarContext} from '../state/sidebar';
import {ActionTooltip} from './ActionTooltip';
import {ContextMenuForTarget} from './ContextMenu';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';
import {navigationIconButtonStyle} from './layout';
import {useUpdateStatus} from './UpdateStatusContext';
import {useOpenSettings} from './use-open-settings';

export const SettingsButton: React.FC = () => {
	const {canvasContent} = useContext(Internals.CompositionManager);
	const settingsOpen = canvasContent?.type === 'settings';
	const openSettings = useOpenSettings();
	const {setLeftSidebarOverlayOpen} = useContext(SidebarContext);
	const {updateNotification} = useUpdateStatus();
	const triggerRef = useRef<HTMLDivElement>(null);
	const showUpdate = updateNotification !== null;
	const onClick = useCallback(() => {
		if (settingsOpen) {
			setLeftSidebarOverlayOpen(false);
			return;
		}

		openSettings(showUpdate ? 'updates' : null, null);
	}, [openSettings, settingsOpen, setLeftSidebarOverlayOpen, showUpdate]);

	const renderGearIcon: RenderInlineAction = useCallback((color) => {
		return <GearIcon color={color} width={16} height={16} />;
	}, []);

	const renderUpdateIcon: RenderInlineAction = useCallback((color) => {
		return (
			<svg
				xmlns="http://www.w3.org/2000/svg"
				style={{
					height: 16,
					width: 16,
					color,
					flexShrink: 0,
				}}
				viewBox="0 0 512 512"
			>
				<path
					fill={color}
					d="M256 32a224 224 0 1 1 0 448 224 224 0 1 1 0-448zm0 480a256 256 0 1 0 0-512 256 256 0 1 0 0 512zM377 231L273 127c-9.4-9.4-24.6-9.4-33.9 0L135 231c-6.9 6.9-8.9 17.2-5.2 26.2S142.3 272 152 272l40 0 0 72c0 22.1 17.9 40 40 40l48 0c22.1 0 40-17.9 40-40l0-72 40 0c9.7 0 18.5-5.8 22.2-14.8s1.7-19.3-5.2-26.2z"
				/>
			</svg>
		);
	}, []);

	const hasBugfixesAvailable = updateNotification?.type === 'bugfixes';
	const label = hasBugfixesAvailable
		? 'Bugfixes available'
		: showUpdate
			? 'Update available'
			: 'Settings';

	return (
		<div ref={triggerRef} style={{display: 'flex'}}>
			<ActionTooltip label={label} shortcut={null} delay={800} dismissOnClick>
				<InlineAction
					variant={null}
					className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
					style={navigationIconButtonStyle}
					onClick={onClick}
					renderAction={showUpdate ? renderUpdateIcon : renderGearIcon}
					unhoveredColor={hasBugfixesAvailable ? WARNING_COLOR : LIGHT_TEXT}
					aria-label="Settings"
					aria-description={showUpdate ? label : undefined}
					aria-pressed={settingsOpen}
				/>
			</ActionTooltip>
			{updateNotification === null ? null : (
				<ContextMenuForTarget
					triggerRef={triggerRef}
					getItems={() => [
						{
							type: 'item',
							id: 'hide-until-tomorrow',
							label: 'Hide until tomorrow',
							onClick: updateNotification.hideUntilTomorrow,
							value: 'hide-until-tomorrow',
							keyHint: null,
							leftItem: null,
							quickSwitcherLabel: null,
							subMenu: null,
						},
					]}
				/>
			)}
		</div>
	);
};
