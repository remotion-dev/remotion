import React, {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
} from 'react';
import {Internals} from 'remotion';
import type {SettingsTab} from '../helpers/settings-tab-availability';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {getRoute, pushUrl, settingsRoute} from '../helpers/url-state';
import {SetSelectedModalContext} from '../state/modals';
import {useSettings} from './SettingsContext';

type OpenSettings = (
	tab: SettingsTab | null,
	publicLicenseKey: string | null,
) => void;

export const SettingsSectionContext = createContext<
	readonly [SettingsTab, (tab: SettingsTab) => void]
>(['studio', () => undefined]);
const OpenSettingsContext = createContext<OpenSettings>(() => undefined);

export const useOpenSettings = () => useContext(OpenSettingsContext);

export const SettingsNavigationProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {setCanvasContent} = useContext(Internals.CompositionSetters);
	const {setPublicLicenseKey} = useSettings();
	const [section, setSection] = useState<SettingsTab>('studio');
	const sectionValue = useMemo(() => [section, setSection] as const, [section]);

	const openSettings = useCallback<OpenSettings>(
		(tab, publicLicenseKey) => {
			if (!getStudioExperimentalNewLayout()) {
				setSelectedModal({
					type: 'settings',
					initialTab: tab ?? 'studio',
					initialPublicLicenseKey:
						tab === 'license'
							? publicLicenseKey
							: (window.remotion_renderDefaults?.publicLicenseKey ?? null),
				});
				return;
			}

			setSelectedModal(null);
			if (tab !== null) {
				setSection(tab);
			}

			if (tab === 'license') {
				setPublicLicenseKey(publicLicenseKey);
			}

			if (getRoute() !== settingsRoute) {
				pushUrl(settingsRoute);
				setCanvasContent({type: 'settings'});
			}
		},
		[setCanvasContent, setSelectedModal, setPublicLicenseKey],
	);

	return (
		<OpenSettingsContext.Provider value={openSettings}>
			<SettingsSectionContext.Provider value={sectionValue}>
				{children}
			</SettingsSectionContext.Provider>
		</OpenSettingsContext.Provider>
	);
};
