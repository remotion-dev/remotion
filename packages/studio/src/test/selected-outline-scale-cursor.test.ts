import {expect, test} from 'bun:test';
import {getCanvasLayerScaleEdge, type CanvasOutlineEdge} from '@remotion/sdk';
import {getScaleCursor} from '../components/selected-outline-drag';
import type {SelectedOutline} from '../components/selected-outline-geometry';

const getCursor = (
	points: SelectedOutline['points'],
	edge: CanvasOutlineEdge,
) => {
	const edgeInfo = getCanvasLayerScaleEdge({points, edge});
	if (edgeInfo === null) {
		throw new Error('Expected an edge');
	}

	return getScaleCursor(edgeInfo.normal);
};

test('Selected outline scale edge cursors point along the edge normal', () => {
	const points = [
		{x: 0, y: 0},
		{x: 100, y: 0},
		{x: 100, y: 50},
		{x: 0, y: 50},
	] as const;

	expect(getCursor(points, 'right')).toBe('ew-resize');
	expect(getCursor(points, 'top')).toBe('ns-resize');
});

test('Selected outline scale edge cursors follow rotated outlines', () => {
	const rotated90Degrees = [
		{x: 0, y: 0},
		{x: 0, y: 100},
		{x: -50, y: 100},
		{x: -50, y: 0},
	] as const;
	const rotated45Degrees = [
		{x: 0, y: 0},
		{x: 100, y: 100},
		{x: 50, y: 150},
		{x: -50, y: 50},
	] as const;

	expect(getCursor(rotated90Degrees, 'right')).toBe('ns-resize');
	expect(getCursor(rotated90Degrees, 'top')).toBe('ew-resize');
	expect(getCursor(rotated45Degrees, 'right')).toBe('nwse-resize');
	expect(getCursor(rotated45Degrees, 'top')).toBe('nesw-resize');
});
