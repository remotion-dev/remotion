import {PlayerInternals} from '@remotion/player';
import {
	createContext,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type React from 'react';
import {startEscapeCancelableCapturedPointerSession} from '../../helpers/escape-cancelable-pointer-session';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {getCurrentFrame} from './imperative-state';
import {scrollableRef, timelineRulerRef} from './timeline-refs';
import {
	getFrameFromX,
	getFrameIncrementFromWidth,
	getPlayheadSnapOffset,
	getTimelineContentWidth,
	SCROLL_INCREMENT,
	startTimelineEdgeAutoScroll,
} from './timeline-scroll-logic';
import type {useAddMarker} from './use-add-marker';

type MarkerRange = {
	frame: number;
	durationInFrames: number;
	rulerPreviewId: number;
};
let nextRulerPreviewId = 0;
const DRAG_THRESHOLD_PX = 3;

export const TimelineRulerGestureContext = createContext<{
	readonly preview: MarkerRange | null;
	readonly shouldOpenMenu: (event: MouseEvent) => boolean | Promise<boolean>;
}>({preview: null, shouldOpenMenu: () => true});

const frameAtClientX = (
	clientX: number,
	durationInFrames: number,
	scrollable: HTMLDivElement,
	playheadFrame: number,
) => {
	const width = getTimelineContentWidth();
	const contentX =
		clientX - scrollable.getBoundingClientRect().left + scrollable.scrollLeft;
	const offset = getPlayheadSnapOffset({
		contentX,
		playheadFrame,
		frameIncrement: getFrameIncrementFromWidth(durationInFrames, width),
	});
	if (offset !== null) return playheadFrame;
	return getFrameFromX({
		clientX: contentX,
		durationInFrames,
		width,
		extrapolate: 'clamp',
	});
};

export const getTimelineRulerFrame = (
	event: MouseEvent,
	durationInFrames: number | null,
	playheadFrame: number,
) => {
	const ruler = timelineRulerRef.current?.getBoundingClientRect();
	const scrollable = scrollableRef.current;
	if (
		!ruler ||
		!scrollable ||
		durationInFrames === null ||
		event.clientX < ruler.left ||
		event.clientX >= ruler.right ||
		event.clientY < ruler.top ||
		event.clientY >= ruler.bottom
	) {
		return null;
	}

	return frameAtClientX(
		event.clientX,
		durationInFrames,
		scrollable,
		playheadFrame,
	);
};

export const useTimelineRulerGesture = ({
	compositionId,
	durationInFrames,
	canAddMarker,
	addMarker,
}: {
	readonly compositionId: string | null;
	readonly durationInFrames: number | null;
	readonly canAddMarker: boolean;
	readonly addMarker: ReturnType<typeof useAddMarker>['addMarker'];
}) => {
	const {isPlaying, pause, play, seek} = PlayerInternals.usePlayerMethods();
	const [preview, setPreview] = useState<MarkerRange | null>(null);
	const cancelSession = useRef<(() => void) | null>(null);
	const clickResult = useRef<Promise<boolean> | null>(null);
	useLayoutEffect(
		() => () => cancelSession.current?.(),
		[compositionId, durationInFrames, canAddMarker],
	);

	const shouldOpenMenu = useCallback((event: MouseEvent) => {
		return event.button === 2 ? (clickResult.current ?? true) : true;
	}, []);

	const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
		if (event.button !== 2 || event.pointerType === 'touch') {
			if (!cancelSession.current) clickResult.current = null;
			return;
		}

		cancelSession.current?.();
		clickResult.current = null;
		// Scrubbing moves the playhead, so snap both ends to its frame at pointer-down.
		const initialPlayheadFrame = getCurrentFrame();
		const start = getTimelineRulerFrame(
			event.nativeEvent,
			durationInFrames,
			initialPlayheadFrame,
		);
		const scrollable = scrollableRef.current;
		if (
			start === null ||
			!scrollable ||
			durationInFrames === null ||
			!(event.target instanceof Element)
		)
			return;

		const markerButton = event.target.closest('button');
		const canDraw = canAddMarker && !markerButton;
		const target = markerButton ?? event.target;
		const downX = event.clientX;
		const downY = event.clientY;
		let clientX = downX;
		let didDrag = false;
		let resumePlayback = false;
		let previewFrame: number | null = null;
		const rulerPreviewId = nextRulerPreviewId++;

		const getRange = (end: number): MarkerRange => ({
			rulerPreviewId,
			frame: Math.min(start, end),
			durationInFrames: Math.abs(start - end) + 1,
		});
		const scrub = () => {
			const end = frameAtClientX(
				clientX,
				durationInFrames,
				scrollable,
				initialPlayheadFrame,
			);
			if (end === previewFrame) return;
			previewFrame = end;
			seek(end);
			setPreview(getRange(end));
		};

		const scroller = startTimelineEdgeAutoScroll({
			includeHorizontal: true,
			includeVertical: false,
			verticalTopOffset: 0,
			onTick: ({x}) => {
				scrollable.scrollLeft +=
					x === 'left' ? -SCROLL_INCREMENT : SCROLL_INCREMENT;
				scrub();
			},
		});

		clickResult.current = new Promise<boolean>((resolve) => {
			cancelSession.current = startEscapeCancelableCapturedPointerSession({
				event: event.nativeEvent,
				captureTarget: target,
				onMove: (move) => {
					clientX = move.clientX;
					if (!didDrag) {
						if (Math.abs(clientX - downX) < DRAG_THRESHOLD_PX) return;
						didDrag = true;
						if (canDraw) {
							resumePlayback = isPlaying();
							pause();
						}
					}

					if (canDraw && scroller.update(move).x === null) scrub();
				},
				onEnd: (reason, up) => {
					scroller.stop();
					cancelSession.current = null;
					const released = isPointerSessionRelease(reason, up);
					if (released && Math.abs(up.clientX - downX) >= DRAG_THRESHOLD_PX)
						didDrag = true;
					resolve(
						released &&
							!didDrag &&
							Math.abs(up.clientY - downY) < DRAG_THRESHOLD_PX,
					);
					if (didDrag && canDraw && released) {
						const end = frameAtClientX(
							up.clientX,
							durationInFrames,
							scrollable,
							initialPlayheadFrame,
						);
						seek(end);
						addMarker({
							...getRange(end),
							name: null,
							color: null,
							children: null,
						});
					}

					setPreview(null);
					if (resumePlayback) play();
				},
			});
		});
	};

	const context = useMemo(
		() => ({preview, shouldOpenMenu}),
		[preview, shouldOpenMenu],
	);
	return {context, onPointerDown};
};
