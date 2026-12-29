import {PlayerInternals} from '@remotion/player';
import React from 'react';
import {Internals} from 'remotion';
import {PreviewServerConnection} from '../helpers/client-id';
import {AudioLevelsProvider} from '../state/audio-levels';
import {FolderContextProvider} from '../state/folders';
import {HighestZIndexProvider} from '../state/highest-z-index';
import {KeybindingContextProvider} from '../state/keybindings';
import {PreviewSizeProvider} from '../state/preview-size';
import {SidebarContextProvider} from '../state/sidebar';
import {CheckerboardProvider} from './CheckerboardProvider';
import {ExpandedTracksProvider} from './ExpandedTracksProvider';
import {ZodProvider} from './get-zod-if-possible';
import {MediaVolumeProvider} from './MediaVolumeProvider';
import {ModalsProvider} from './ModalsProvider';
import {CaptionQueueProcessorLoader} from './RenderQueue/CaptionQueueProcessorLoader';
import {ClientRenderQueueProcessor} from './RenderQueue/ClientRenderQueueProcessor';
import {RenderQueueContextProvider} from './RenderQueue/context';
import {VideoMattingQueueProcessorLoader} from './RenderQueue/VideoMattingQueueProcessorLoader';
import {SetTimelineInOutProvider} from './SetTimelineInOutProvider';
import {SettingsProvider} from './SettingsContext';
import {ShowGuidesProvider} from './ShowGuidesProvider';
import {
	ShowOutlinesProvider,
	TimelineSequenceHoverProvider,
} from './ShowOutlinesProvider';
import {ShowPixelGridProvider} from './ShowPixelGridProvider';
import {ShowRulersProvider} from './ShowRulersProvider';
import {SnappingProvider} from './SnappingProvider';
import {SequencePropsProvider} from './Timeline/SequencePropsObserver';
import {TimelineTickFormatProvider} from './Timeline/TimelineTickFormatProvider';
import {SettingsNavigationProvider} from './use-open-settings';
import {ZoomGesturesProvider} from './ZoomGesturesProvider';

export const EditorContexts: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	return (
		<ZodProvider>
			<PreviewServerConnection>
				<SettingsProvider>
					<RenderQueueContextProvider>
						<ClientRenderQueueProcessor />
						<CaptionQueueProcessorLoader />
						<VideoMattingQueueProcessorLoader />
						<KeybindingContextProvider>
							<CheckerboardProvider>
								<ZoomGesturesProvider>
									<ShowPixelGridProvider>
										<ShowRulersProvider>
											<ShowGuidesProvider>
												<ShowOutlinesProvider>
													<SnappingProvider>
														<ModalsProvider>
															<SidebarContextProvider>
																<FolderContextProvider>
																	<HighestZIndexProvider>
																		<TimelineTickFormatProvider>
																			<Internals.VisualModeProvider>
																				<SequencePropsProvider>
																					{children}
																				</SequencePropsProvider>
																			</Internals.VisualModeProvider>
																		</TimelineTickFormatProvider>
																	</HighestZIndexProvider>
																</FolderContextProvider>
															</SidebarContextProvider>
														</ModalsProvider>
													</SnappingProvider>
												</ShowOutlinesProvider>
											</ShowGuidesProvider>
										</ShowRulersProvider>
									</ShowPixelGridProvider>
								</ZoomGesturesProvider>
							</CheckerboardProvider>
						</KeybindingContextProvider>
					</RenderQueueContextProvider>
				</SettingsProvider>
			</PreviewServerConnection>
		</ZodProvider>
	);
};

export const PanelContexts: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	return (
		<TimelineSequenceHoverProvider>
			<PreviewSizeProvider>
				<MediaVolumeProvider>
					<PlayerInternals.PlayerEmitterProvider currentPlaybackRate={null}>
						<SetTimelineInOutProvider>
							<ExpandedTracksProvider>
								<AudioLevelsProvider>
									<SettingsNavigationProvider>
										{children}
									</SettingsNavigationProvider>
								</AudioLevelsProvider>
							</ExpandedTracksProvider>
						</SetTimelineInOutProvider>
					</PlayerInternals.PlayerEmitterProvider>
				</MediaVolumeProvider>
			</PreviewSizeProvider>
		</TimelineSequenceHoverProvider>
	);
};
