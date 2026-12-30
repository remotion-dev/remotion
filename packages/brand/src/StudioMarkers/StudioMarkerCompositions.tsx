import {Composition, Folder} from 'remotion';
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
