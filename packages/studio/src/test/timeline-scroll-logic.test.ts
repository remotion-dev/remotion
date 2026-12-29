import {expect, test} from 'bun:test';
import {createTimelineRefs} from '../components/Timeline/timeline-refs';
import {
	getFrameFromX,
	getFrameFromTimelineDrop,
	getFrameIncrementFromWidth,
	getScrollLeftToKeepCursorInPlace,
} from '../components/Timeline/timeline-scroll-logic';
import {TIMELINE_PADDING} from '../helpers/timeline-layout';

const {
	scrollableRef,
	sliderAreaRef,
	timelineVerticalScroll,
	getTimelineContentWidth,
	prepareToPreserveTimelineCursor,
	startTimelineEdgeAutoScroll,
} = createTimelineRefs();

test('vertical top offset accounts for the covered timeline header', () => {
	timelineVerticalScroll.current = {
		clientHeight: 500,
		getBoundingClientRect: () => ({bottom: 600, top: 100}),
		scrollHeight: 1000,
		scrollTop: 100,
	} as HTMLDivElement;
	const directions: Array<'up' | 'down' | null> = [];
	const autoScroll = startTimelineEdgeAutoScroll({
		includeHorizontal: false,
		includeVertical: true,
		verticalTopOffset: 39,
		onTick: (nextDirections) => {
			directions.push(nextDirections.y);
		},
	});

	autoScroll.update({clientX: 200, clientY: 145});
	autoScroll.stop();
	timelineVerticalScroll.current = null;

	expect(directions).toEqual(['up']);
});

test('getFrameFromX handles collapsed timeline widths', () => {
	expect(
		getFrameFromX({
			clientX: 0,
			durationInFrames: 100,
			extrapolate: 'clamp',
			width: 0,
		}),
	).toBe(0);
});

test('gets a timeline drop frame from viewport coordinates and scroll position', () => {
	expect(
		getFrameFromTimelineDrop({
			clientX: 300,
			durationInFrames: 100,
			scrollLeft: 200,
			timelineLeft: 100,
			timelineWidth: 1000,
		}),
	).toBe(40);
});

test('getFrameIncrementFromWidth never returns a negative increment', () => {
	expect(getFrameIncrementFromWidth(100, 0)).toBe(0.01);
});

test('uses the timeline content width when it is narrower than the viewport', () => {
	scrollableRef.current = {scrollWidth: 1200} as HTMLDivElement;
	sliderAreaRef.current = {clientWidth: 332} as HTMLDivElement;

	expect(getTimelineContentWidth()).toBe(332);

	scrollableRef.current = null;
	sliderAreaRef.current = null;
});

test('keeps the same timeline position under the cursor after zooming', () => {
	const oldTimelineWidth = 1000;
	const newTimelineWidth = 2000;
	const oldScrollLeft = 100;
	const anchorContentX = 700;
	const cursorX = anchorContentX - oldScrollLeft;
	const oldUsableWidth = oldTimelineWidth - TIMELINE_PADDING * 2;
	const newUsableWidth = newTimelineWidth - TIMELINE_PADDING * 2;
	const oldTimelinePosition =
		(anchorContentX - TIMELINE_PADDING) / oldUsableWidth;

	const newScrollLeft = getScrollLeftToKeepCursorInPlace({
		anchorContentX,
		oldScrollLeft,
		oldTimelineWidth,
		newTimelineWidth,
	});
	const newAnchorContentX = newScrollLeft + cursorX;
	const newTimelinePosition =
		(newAnchorContentX - TIMELINE_PADDING) / newUsableWidth;

	expect(newTimelinePosition).toBeCloseTo(oldTimelinePosition, 10);
});

test('accounts for the timeline Flexer when preserving the cursor', () => {
	const fullTimelineWidth = 1200;
	const flexValues = [0.15, 0.2, 0.5];

	for (const flexValue of flexValues) {
		const scrollableWidth = fullTimelineWidth * (1 - flexValue);
		const oldTimelineWidth = scrollableWidth;
		const newTimelineWidth = scrollableWidth * 2;
		const anchorContentX = oldTimelineWidth * 0.75;
		const newScrollLeft = getScrollLeftToKeepCursorInPlace({
			anchorContentX,
			oldScrollLeft: 0,
			oldTimelineWidth,
			newTimelineWidth,
		});
		const cursorX = anchorContentX;
		const oldTimelinePosition =
			(anchorContentX - TIMELINE_PADDING) /
			(oldTimelineWidth - TIMELINE_PADDING * 2);
		const newTimelinePosition =
			(newScrollLeft + cursorX - TIMELINE_PADDING) /
			(newTimelineWidth - TIMELINE_PADDING * 2);

		expect(newTimelinePosition).toBeCloseTo(oldTimelinePosition, 10);
	}
});

test('does not drift after zooming in and back out', () => {
	const initialTimelineWidth = 1000;
	const zoomedTimelineWidth = 2500;
	const cursorX = 750;
	const zoomedScrollLeft = getScrollLeftToKeepCursorInPlace({
		anchorContentX: cursorX,
		oldScrollLeft: 0,
		oldTimelineWidth: initialTimelineWidth,
		newTimelineWidth: zoomedTimelineWidth,
	});
	const restoredScrollLeft = getScrollLeftToKeepCursorInPlace({
		anchorContentX: zoomedScrollLeft + cursorX,
		oldScrollLeft: zoomedScrollLeft,
		oldTimelineWidth: zoomedTimelineWidth,
		newTimelineWidth: initialTimelineWidth,
	});

	expect(restoredScrollLeft).toBeCloseTo(0, 10);
});

test('lands on the same frame after zooming out past the scroll range and back in', () => {
	const viewportWidth = 1000;
	let contentWidth = 2500;
	let scrollLeft = 0;
	scrollableRef.current = {
		get scrollLeft() {
			return scrollLeft;
		},
		// Like the browser, keep the offset inside the scrollable range.
		set scrollLeft(value: number) {
			scrollLeft = Math.min(Math.max(value, 0), contentWidth - viewportWidth);
		},
	} as HTMLDivElement;
	sliderAreaRef.current = {
		get clientWidth() {
			return contentWidth;
		},
	} as HTMLDivElement;

	const zoomTo = (newContentWidth: number) => {
		const preserveTimelineCursor = prepareToPreserveTimelineCursor({
			currentFrame: 0,
			currentDurationInFrames: 100,
			anchorFrame: 60,
			anchorContentX: null,
			anchorViewportX: 300,
		});
		contentWidth = newContentWidth;
		preserveTimelineCursor();
	};

	zoomTo(2500);
	const zoomedScrollLeft = scrollLeft;
	zoomTo(1200);
	zoomTo(1000);
	expect(scrollLeft).toBe(0);
	zoomTo(1200);
	zoomTo(2500);
	scrollableRef.current = null;
	sliderAreaRef.current = null;

	expect(zoomedScrollLeft).toBeGreaterThan(0);
	expect(scrollLeft).toBeCloseTo(zoomedScrollLeft, 10);
});

test('the last frame contributes one frame width to the timeline', () => {
	const durationInFrames = 100;
	const oldTimelineWidth = 1000;
	const newTimelineWidth = 2000;
	const oldFrameIncrement = getFrameIncrementFromWidth(
		durationInFrames,
		oldTimelineWidth,
	);
	const newFrameIncrement = getFrameIncrementFromWidth(
		durationInFrames,
		newTimelineWidth,
	);
	const oldLastFrameX =
		TIMELINE_PADDING + oldFrameIncrement * (durationInFrames - 1);
	const newLastFrameX =
		TIMELINE_PADDING + newFrameIncrement * (durationInFrames - 1);
	const newScrollLeft = getScrollLeftToKeepCursorInPlace({
		anchorContentX: oldLastFrameX,
		oldScrollLeft: 0,
		oldTimelineWidth,
		newTimelineWidth,
	});

	expect(newScrollLeft + oldLastFrameX).toBeCloseTo(newLastFrameX, 10);
	expect(newTimelineWidth - TIMELINE_PADDING - newLastFrameX).toBeCloseTo(
		newFrameIncrement,
		10,
	);
});
