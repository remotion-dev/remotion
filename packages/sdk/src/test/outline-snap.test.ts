import {expect, test} from 'bun:test';
import type {CanvasOutline} from '../outline-geometry';
import {
	findCanvasOutlineSnap,
	getCanvasOutlineSnapTargets,
} from '../outline-snap';

const makeOutline = ({
	height,
	left,
	scale = 1,
	top,
	width,
}: {
	readonly height: number;
	readonly left: number;
	readonly scale?: number;
	readonly top: number;
	readonly width: number;
}): CanvasOutline => {
	const right = left + width;
	const bottom = top + height;

	return {
		key: 'outline',
		effectGeometry: null,
		dimensions: {width, height},
		uncroppedPoints: null,
		path: null,
		points: [
			{x: left * scale, y: top * scale},
			{x: right * scale, y: top * scale},
			{x: right * scale, y: bottom * scale},
			{x: left * scale, y: bottom * scale},
		],
	};
};

const targets = getCanvasOutlineSnapTargets({
	compositionHeight: 600,
	compositionWidth: 1000,
});

test('outlines snap to the horizontal and vertical canvas center', () => {
	const result = findCanvasOutlineSnap({
		allowX: true,
		allowY: true,
		deltaX: 0,
		deltaY: 0,
		outlines: [makeOutline({left: 455, top: 245, width: 100, height: 110})],
		scale: 1,
		targets,
	});

	expect(result.snapOffsetX).toBe(-5);
	expect(result.snapOffsetY).toBe(0);
	expect(result.activeSnapPoints.map((point) => point.target.type)).toEqual([
		'canvas-horizontal-center',
		'canvas-vertical-center',
	]);
});

test('outlines snap their edges to canvas edges', () => {
	const result = findCanvasOutlineSnap({
		allowX: true,
		allowY: true,
		deltaX: 0,
		deltaY: 0,
		outlines: [makeOutline({left: 892, top: 6, width: 100, height: 100})],
		scale: 1,
		targets,
	});

	expect(result.snapOffsetX).toBe(8);
	expect(result.snapOffsetY).toBe(-6);
	expect(result.activeSnapPoints.map((point) => point.edge)).toEqual([
		'right',
		'top',
	]);
});

test('snap threshold is measured in screen pixels', () => {
	const result = findCanvasOutlineSnap({
		allowX: true,
		allowY: true,
		deltaX: 0,
		deltaY: 0,
		outlines: [
			makeOutline({left: 456, top: 245, width: 100, height: 110, scale: 2}),
		],
		scale: 2,
		targets,
	});

	expect(result.snapOffsetX).toBe(null);
	expect(result.snapOffsetY).toBe(0);
	expect(result.activeSnapPoints.map((point) => point.target.type)).toEqual([
		'canvas-vertical-center',
	]);
});

test('axis lock prevents snapping along the locked axis', () => {
	const result = findCanvasOutlineSnap({
		allowX: false,
		allowY: true,
		deltaX: 0,
		deltaY: 0,
		outlines: [makeOutline({left: 455, top: 245, width: 100, height: 110})],
		scale: 1,
		targets,
	});

	expect(result.snapOffsetX).toBe(null);
	expect(result.snapOffsetY).toBe(0);
	expect(result.activeSnapPoints.map((point) => point.target.type)).toEqual([
		'canvas-vertical-center',
	]);
});

test('full-canvas selections prefer center snap when edges tie', () => {
	const result = findCanvasOutlineSnap({
		allowX: true,
		allowY: true,
		deltaX: 0,
		deltaY: 0,
		outlines: [makeOutline({left: 0, top: 0, width: 1000, height: 600})],
		scale: 1,
		targets,
	});

	expect(result.snapOffsetX).toBe(0);
	expect(result.snapOffsetY).toBe(0);
	expect(result.activeSnapPoints.map((point) => point.target.type)).toEqual([
		'canvas-horizontal-center',
		'canvas-vertical-center',
	]);
});
