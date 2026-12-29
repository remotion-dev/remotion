import React, {
	createContext,
	useContext,
	useLayoutEffect,
	useState,
} from 'react';
import {Internals} from 'remotion';
import {PanelWidthContext} from '../helpers/use-breakpoint';
import {AudioLevelsContext} from '../state/audio-levels';
import {SidebarContext} from '../state/sidebar';
import {OpenSettingsContext} from './use-open-settings';

type ActivePanel = {
	width: number | null;
	manager: React.ContextType<typeof Internals.CompositionManager>;
	managerRef: React.ContextType<typeof Internals.CompositionManagerRefContext>;
	setters: React.ContextType<typeof Internals.CompositionSetters>;
	preview: React.ContextType<typeof Internals.PreviewSizeContext>;
	sidebar: React.ContextType<typeof SidebarContext>;
	audioLevels: React.ContextType<typeof AudioLevelsContext>;
	openSettings: React.ContextType<typeof OpenSettingsContext>;
};

const SharedPanelContext = createContext<ActivePanel | null>(null);
const PublishContext = createContext<(panel: ActivePanel) => void>(
	() => undefined,
);

export const ActivePanelProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [panel, setPanel] = useState<ActivePanel | null>(null);
	return (
		<PublishContext.Provider value={setPanel}>
			<SharedPanelContext.Provider value={panel}>
				{children}
			</SharedPanelContext.Provider>
		</PublishContext.Provider>
	);
};

// Keep the explorer mounted while switching which editor its actions target.
export const PublishActivePanel: React.FC = () => {
	const publish = useContext(PublishContext);
	const width = useContext(PanelWidthContext);
	const manager = useContext(Internals.CompositionManager);
	const managerRef = useContext(Internals.CompositionManagerRefContext);
	const setters = useContext(Internals.CompositionSetters);
	const preview = useContext(Internals.PreviewSizeContext);
	const sidebar = useContext(SidebarContext);
	const audioLevels = useContext(AudioLevelsContext);
	const openSettings = useContext(OpenSettingsContext);
	useLayoutEffect(() => {
		publish({
			width,
			manager,
			managerRef,
			setters,
			preview,
			sidebar,
			audioLevels,
			openSettings,
		});
	}, [
		publish,
		width,
		manager,
		managerRef,
		setters,
		preview,
		sidebar,
		audioLevels,
		openSettings,
	]);
	return null;
};

export const WithActivePanel: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const panel = useContext(SharedPanelContext);
	if (!panel) {
		return null;
	}

	return (
		<Internals.CompositionManager.Provider value={panel.manager}>
			<Internals.CompositionManagerRefContext.Provider value={panel.managerRef}>
				<Internals.CompositionSetters.Provider value={panel.setters}>
					<Internals.PreviewSizeContext.Provider value={panel.preview}>
						<PanelWidthContext.Provider value={panel.width}>
							<SidebarContext.Provider value={panel.sidebar}>
								<AudioLevelsContext.Provider value={panel.audioLevels}>
									<OpenSettingsContext.Provider value={panel.openSettings}>
										{children}
									</OpenSettingsContext.Provider>
								</AudioLevelsContext.Provider>
							</SidebarContext.Provider>
						</PanelWidthContext.Provider>
					</Internals.PreviewSizeContext.Provider>
				</Internals.CompositionSetters.Provider>
			</Internals.CompositionManagerRefContext.Provider>
		</Internals.CompositionManager.Provider>
	);
};
