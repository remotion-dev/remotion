import {colorCorrection} from '@remotion/effects/color-correction';
import {Audio, Video} from '@remotion/media';
import {TransitionSeries} from '@remotion/transitions';
import {Marker} from 'remotion';
import {markerTakes} from './marker-takes';

export const ReviewNotes = () => {
	return (
		<>
			<TransitionSeries name="Talking head">
				<TransitionSeries.Sequence
					name="Adding markers and comments"
					trimBefore={240}
					durationInFrames={1200}
				>
					<Video
						src={markerTakes[1].video}
						muted
						effects={[
							colorCorrection({
								exposure: 0.04,
								temperature: 0.04,
								tint: -0.29,
								contrast: 1.03,
								shadows: 0.05,
								highlights: -0.16,
								saturation: 1,
							}),
						]}
						style={{
							position: 'absolute',
							width: 2208,
							height: 1242,
							left: -113,
							top: -66,
						}}
					/>
					<Audio src={markerTakes[1].audio} />
				</TransitionSeries.Sequence>
			</TransitionSeries>
			<Marker from={86} durationInFrames={138}>
				the pacing is too fast here
			</Marker>
			<Marker from={341} color="#bf5af2">
				should we add a sound effect here?
			</Marker>
			<Marker from={522} durationInFrames={172} color="#ff9f0a">
				the footage looks a bit overexposed
			</Marker>
			<Marker from={440} color="#ff453a">
				the animation is a bit janky here.
			</Marker>
		</>
	);
};
