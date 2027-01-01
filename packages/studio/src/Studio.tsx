import {interpolatePaths} from '@remotion/paths';
import React, {useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {Internals} from 'remotion';
import {EditorContexts} from './components/EditorContexts';
import {ServerDisconnected} from './components/Notifications/ServerDisconnected';
import {PlaybackPitchSettingsProvider} from './components/PlaybackPitchSettingsProvider';
import {SequenceActivitySettingsProvider} from './components/SequenceActivitySettingsProvider';
import {StudioPanels} from './components/StudioPanels';
import {StaticFilesProvider} from './components/use-static-files';
import {FastRefreshProvider} from './FastRefreshProvider';
import {BACKGROUND} from './helpers/colors';
import {injectCSS} from './helpers/inject-css';
import {noop} from './helpers/noop';
import {EditorPanelsProvider} from './state/editor-panels';
import {HigherZIndex} from './state/z-index';

Internals.setInterpolatePaths(interpolatePaths);
const background: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	backgroundColor: BACKGROUND,
	position: 'absolute',
	inset: 0,
	isolation: 'isolate',
};

const getServerDisconnectedDomElement = () => {
	return document.getElementById('server-disconnected-overlay');
};

export const Studio: React.FC<{
	readonly rootComponent: React.FC;
	readonly readOnly: boolean;
}> = ({rootComponent, readOnly}) => {
	useLayoutEffect(() => {
		injectCSS();
		window.remotion_studioStartup?.dismiss();
	}, []);

	return (
		<FastRefreshProvider>
			<SequenceActivitySettingsProvider>
				<PlaybackPitchSettingsProvider>
					<Internals.PreferredEffectBackendContext.Provider
						value={
							window.remotion_studioConfig?.preferredEffectBackend ?? 'auto'
						}
					>
						<Internals.EditorPropsProvider>
							<StaticFilesProvider>
								<EditorContexts>
									<HigherZIndex
										onEscape={noop}
										onOutsideClick={noop}
										containerStyle={background}
									>
										<EditorPanelsProvider>
											<StudioPanels
												readOnlyStudio={readOnly}
												Root={rootComponent}
											/>
										</EditorPanelsProvider>
									</HigherZIndex>
									{readOnly
										? null
										: createPortal(
												<ServerDisconnected />,
												getServerDisconnectedDomElement() as HTMLElement,
											)}
								</EditorContexts>
							</StaticFilesProvider>
						</Internals.EditorPropsProvider>
					</Internals.PreferredEffectBackendContext.Provider>
				</PlaybackPitchSettingsProvider>
			</SequenceActivitySettingsProvider>
		</FastRefreshProvider>
	);
};
