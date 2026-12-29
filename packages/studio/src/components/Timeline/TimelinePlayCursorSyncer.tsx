import type React from 'react';
import {useContext, useEffect, useRef} from 'react';
import {Internals} from 'remotion';
import {getTimelineZoom} from '../../helpers/get-timeline-max-zoom';
import {TimelineZoomCtx} from '../../state/timeline-zoom';
import {useTimelineRefs} from './timeline-refs';

// Keep track of the state when the last play happened
// so when "Enter" is pressed, we can restore the last timeline scroll position
type TimelinePosition = {
	scrollLeft: number;
	frame: number;
	zoomLevel: number;
	durationInFrames: number;
};

export const TimelinePlayCursorSyncer: React.FC = () => {
	const {
		scrollableRef,
		setCurrentFrame,
		setCurrentZoom,
		setCurrentDuration,
		setCurrentFps,
		setCurrentDimensions,
		ensureFrameIsInViewport,
		getCurrentFrame,
		getCurrentZoom,
		getCurrentDuration,
		isCursorInViewport,
	} = useTimelineRefs();

	const lastTimelinePositionWhileScrolling = useRef<TimelinePosition | null>(
		null,
	);
	const video = Internals.useVideo();
	const timelinePosition = Internals.Timeline.useTimelinePosition();
	const playing = Internals.usePlaying();
	const {playbackRate} = Internals.usePlaybackRate();
	const {zoom: zoomMap} = useContext(TimelineZoomCtx);

	const zoom = getTimelineZoom({
		durationInFrames: video?.durationInFrames ?? 1,
		timelineViewportWidth: scrollableRef.current?.clientWidth ?? 0,
		zoom: video ? (zoomMap[video.id] ?? null) : null,
	});

	if (video) {
		setCurrentFrame(timelinePosition);
		setCurrentZoom(zoom);
		setCurrentDuration(video.durationInFrames);
		setCurrentFps(video.fps);
		setCurrentDimensions(video.width, video.height);
	}

	/**
	 * While playing (forwards or backwards), jump one viewport width to the left or right when the cursor goes out of the viewport.
	 */
	useEffect(() => {
		if (!video || !scrollableRef.current) {
			return;
		}

		if (!playing) {
			return;
		}

		ensureFrameIsInViewport({
			direction: playbackRate > 0 ? 'page-right' : 'page-left',
			durationInFrames: video.durationInFrames,
			frame: timelinePosition,
		});
	}, [
		playbackRate,
		playing,
		timelinePosition,
		video,
		ensureFrameIsInViewport,
		scrollableRef,
	]);

	/**
	 * Restore state if `enter` is being pressed
	 */

	useEffect(() => {
		const {current} = scrollableRef;

		if (!current) {
			return;
		}

		if (playing) {
			lastTimelinePositionWhileScrolling.current = {
				scrollLeft: current.scrollLeft,
				frame: getCurrentFrame(),
				zoomLevel: getCurrentZoom(),
				durationInFrames: getCurrentDuration(),
			};
		} else if (lastTimelinePositionWhileScrolling.current !== null) {
			if (
				isCursorInViewport({
					frame: getCurrentFrame(),
					durationInFrames: getCurrentDuration(),
				})
			) {
				return;
			}

			if (
				lastTimelinePositionWhileScrolling.current.zoomLevel ===
					getCurrentZoom() &&
				lastTimelinePositionWhileScrolling.current.durationInFrames ===
					getCurrentDuration()
			) {
				current.scrollLeft =
					lastTimelinePositionWhileScrolling.current.scrollLeft;
			} else {
				ensureFrameIsInViewport({
					direction: 'center',
					durationInFrames: getCurrentDuration(),
					frame: lastTimelinePositionWhileScrolling.current.frame,
				});
			}
		}
	}, [
		playing,
		ensureFrameIsInViewport,
		getCurrentDuration,
		getCurrentFrame,
		getCurrentZoom,
		isCursorInViewport,
		scrollableRef,
	]);

	return null;
};
