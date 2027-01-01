import {expect, test} from 'bun:test';
import {
	applyCanvasOutlineDragAxisLock,
	canvasOutlineDragThresholdPx,
	isCanvasOutlineDragPastThreshold,
} from '../outline-translate-drag';

test('outline dragging can lock movement to the dominant axis', () => {
	expect(
		applyCanvasOutlineDragAxisLock({
			deltaX: 12,
			deltaY: 7,
			axisLocked: true,
		}),
	).toEqual({deltaX: 12, deltaY: 0});
	expect(
		applyCanvasOutlineDragAxisLock({
			deltaX: 12,
			deltaY: 13,
			axisLocked: true,
		}),
	).toEqual({deltaX: 0, deltaY: 13});
	expect(
		applyCanvasOutlineDragAxisLock({
			deltaX: 12,
			deltaY: 13,
			axisLocked: false,
		}),
	).toEqual({deltaX: 12, deltaY: 13});
});

test('outline dragging starts after a screen pixel threshold', () => {
	expect(
		isCanvasOutlineDragPastThreshold({
			deltaX: canvasOutlineDragThresholdPx - 0.1,
			deltaY: 0,
		}),
	).toBe(false);
	expect(
		isCanvasOutlineDragPastThreshold({
			deltaX: canvasOutlineDragThresholdPx,
			deltaY: 0,
		}),
	).toBe(true);
	expect(
		isCanvasOutlineDragPastThreshold({
			deltaX: 3,
			deltaY: 3,
		}),
	).toBe(true);
});
