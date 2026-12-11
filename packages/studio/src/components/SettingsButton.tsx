import React, {useCallback, useContext} from 'react';
import {getBrowserStudioOperations} from '../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {LIGHT_TEXT, WARNING_COLOR} from '../helpers/colors';
import {canEditStudioConfig} from '../helpers/settings-tab-availability';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {GearIcon} from '../icons/gear';
import {SelectedModalContext, SetSelectedModalContext} from '../state/modals';
import {ActionTooltip} from './ActionTooltip';
import type {RenderInlineAction} from './InlineAction';
import {InlineAction} from './InlineAction';
import {navigationIconButtonStyle} from './layout';
import {useUpdateStatus} from './UpdateStatusContext';

export const SettingsButton: React.FC<{
	readonly showUpdates: boolean;
}> = ({showUpdates}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const settingsOpen = useContext(SelectedModalContext)?.type === 'settings';
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {info, knownBugs} = useUpdateStatus();
	const updateAvailable =
		showUpdates &&
		Boolean(info?.updateAvailable || info?.skillsUpdateAvailable);
	const hasBugfixesAvailable =
		showUpdates &&
		Boolean(info?.updateAvailable && knownBugs && knownBugs.length > 0);
	const isBrowserStudio = getBrowserStudioOperations() !== null;
	const canEditConfig = canEditStudioConfig({
		isBrowserStudio,
		previewServerConnected: previewServerState.type === 'connected',
		readOnlyStudio: window.remotion_isReadOnlyStudio,
	});

	const openModal = useCallback(() => {
		if (experimentalLayout && settingsOpen) {
			setSelectedModal(null);
			return;
		}

		setSelectedModal({
			type: 'settings',
			initialTab: updateAvailable
				? 'updates'
				: canEditConfig
					? 'studio'
					: 'shortcuts',
			initialPublicLicenseKey:
				window.remotion_renderDefaults?.publicLicenseKey ?? null,
		});
	}, [
		canEditConfig,
		experimentalLayout,
		settingsOpen,
		setSelectedModal,
		updateAvailable,
	]);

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

	const label = hasBugfixesAvailable
		? 'Bugfixes available'
		: updateAvailable
			? 'Update available'
			: 'Settings';

	return (
		<ActionTooltip label={label} shortcut={null} delay={800} dismissOnClick>
			<InlineAction
				variant={null}
				style={experimentalLayout ? navigationIconButtonStyle : undefined}
				onClick={openModal}
				renderAction={updateAvailable ? renderUpdateIcon : renderGearIcon}
				unhoveredColor={hasBugfixesAvailable ? WARNING_COLOR : LIGHT_TEXT}
				aria-label={experimentalLayout ? 'Settings' : label}
				aria-description={
					experimentalLayout && updateAvailable ? label : undefined
				}
				aria-haspopup={experimentalLayout ? 'dialog' : undefined}
				aria-expanded={experimentalLayout ? settingsOpen : undefined}
			/>
		</ActionTooltip>
	);
};
