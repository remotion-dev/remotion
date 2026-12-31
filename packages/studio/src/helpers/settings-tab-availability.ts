import type {BrowserStudioOperations} from '@remotion/studio-shared';

export type SettingsTab =
	| 'apps'
	| 'rendering'
	| 'studio'
	| 'packages'
	| 'models'
	| 'shortcuts'
	| 'skills'
	| 'license'
	| 'updates';

type StudioMode = {
	readonly browserStudioOperations: BrowserStudioOperations | null;
	readonly previewServerConnected: boolean;
	readonly readOnlyStudio: boolean;
};

export const canUseLocalStudioServer = ({
	browserStudioOperations,
	previewServerConnected,
	readOnlyStudio,
}: StudioMode) => {
	return (
		previewServerConnected &&
		!readOnlyStudio &&
		browserStudioOperations === null
	);
};

export const canEditStudioConfig = ({
	browserStudioOperations,
	previewServerConnected,
	readOnlyStudio,
}: StudioMode) => {
	return (
		previewServerConnected &&
		!readOnlyStudio &&
		(browserStudioOperations === null ||
			typeof browserStudioOperations.updateConfig === 'function')
	);
};

export const canInstallPackagesInStudio = (studioMode: StudioMode) => {
	return (
		studioMode.browserStudioOperations !== null ||
		canUseLocalStudioServer(studioMode)
	);
};

export const getAvailableSettingsTabs = ({
	packageManagerAvailable,
	showUpdates,
	...studioMode
}: StudioMode & {
	readonly packageManagerAvailable: boolean;
	readonly showUpdates: boolean;
}): SettingsTab[] => {
	const isBrowserStudio = studioMode.browserStudioOperations !== null;
	const canUseServer = canUseLocalStudioServer(studioMode);
	const canEditConfig = canEditStudioConfig(studioMode);
	const canInstallPackages =
		canInstallPackagesInStudio(studioMode) &&
		(isBrowserStudio || packageManagerAvailable);

	return [
		...(canEditConfig ? (['studio', 'rendering'] as const) : []),
		'shortcuts',
		...(canInstallPackages ? (['packages'] as const) : []),
		...(canUseServer ? (['skills'] as const) : []),
		...(isBrowserStudio || !studioMode.readOnlyStudio
			? (['models'] as const)
			: []),
		...(canUseServer ? (['apps', 'license'] as const) : []),
		...(showUpdates ? (['updates'] as const) : []),
	];
};

export const getSafeSettingsTab = (
	requestedTab: SettingsTab,
	availableTabs: readonly SettingsTab[],
): SettingsTab => {
	return availableTabs.includes(requestedTab) ? requestedTab : 'shortcuts';
};
