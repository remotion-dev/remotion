import {Composition, Folder} from 'remotion';
import {MarkersShort, markersShortSchema} from './MarkersShort';
import {ReviewNotes} from './ReviewNotes';
import {
	StudioAddMarkerCommentComposition,
	studioAddMarkerCommentDuration,
} from './StudioAddMarkerCommentComposition';
import {
	StudioAddMarkerComposition,
	studioAddMarkerDuration,
} from './StudioAddMarkerComposition';
import {
	StudioDrawRangeMarkerComposition,
	studioDrawRangeMarkerDuration,
} from './StudioDrawRangeMarkerComposition';
import {
	StudioMarkerColorsComposition,
	studioMarkerColorsDuration,
} from './StudioMarkerColorsComposition';
import {
	StudioMarkerCommentComposition,
	studioMarkerCommentDuration,
} from './StudioMarkerCommentComposition';
import {
	StudioMarkersHeroComposition,
	studioMarkersHeroDuration,
} from './StudioMarkersHeroComposition';
import {
	StudioRangeMarkersComposition,
	studioRangeMarkersDuration,
} from './StudioRangeMarkersComposition';
import {
	StudioSelectMarkersComposition,
	studioSelectMarkersDuration,
} from './StudioSelectMarkersComposition';

export const StudioMarkerCompositions = () => {
	return (
		<Folder name="Markers">
			<Composition
				id="MarkersShort"
				component={MarkersShort}
				schema={markersShortSchema}
				defaultProps={{format: 'portrait' as const}}
				calculateMetadata={({props}) => ({
					width: props.format === 'portrait' ? 1080 : 1920,
					height: props.format === 'portrait' ? 1920 : 1080,
				})}
				durationInFrames={2330}
				fps={60}
				width={1080}
				height={1920}
			/>
			<Composition
				id="ReviewNotes"
				component={ReviewNotes}
				durationInFrames={1200}
				fps={60}
				width={1920}
				height={1080}
			/>
			<Composition
				id="StudioMarkersHero"
				component={StudioMarkersHeroComposition}
				durationInFrames={studioMarkersHeroDuration}
				fps={60}
				width={1536}
				height={512}
			/>
			<Composition
				id="StudioAddMarker"
				component={StudioAddMarkerComposition}
				durationInFrames={studioAddMarkerDuration}
				fps={60}
				width={1280}
				height={720}
			/>
			<Composition
				id="StudioMarkerComment"
				component={StudioMarkerCommentComposition}
				durationInFrames={studioMarkerCommentDuration}
				fps={60}
				width={1280}
				height={720}
			/>
			<Composition
				id="StudioAddMarkerComment"
				component={StudioAddMarkerCommentComposition}
				durationInFrames={studioAddMarkerCommentDuration}
				fps={60}
				width={1280}
				height={720}
			/>
			<Composition
				id="StudioMarkerColors"
				component={StudioMarkerColorsComposition}
				durationInFrames={studioMarkerColorsDuration}
				fps={60}
				width={1280}
				height={720}
			/>
			<Composition
				id="StudioSelectMarkers"
				component={StudioSelectMarkersComposition}
				durationInFrames={studioSelectMarkersDuration}
				fps={60}
				width={1280}
				height={720}
			/>
			<Composition
				id="StudioRangeMarkers"
				component={StudioRangeMarkersComposition}
				durationInFrames={studioRangeMarkersDuration}
				fps={60}
				width={1280}
				height={720}
			/>
			<Composition
				id="StudioDrawRangeMarker"
				component={StudioDrawRangeMarkerComposition}
				durationInFrames={studioDrawRangeMarkerDuration}
				fps={60}
				width={1280}
				height={720}
			/>
		</Folder>
	);
};
