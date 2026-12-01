import {expect, test} from 'bun:test';
import {
	getCompositionDropPreviewBox,
	snapCompositionDropPosition,
} from '../components/composition-drop-preview';
import {getUnboundedCenterPointWhileScrolling} from '../helpers/get-effective-translation';

const canvasSize = {
	width: 992,
	height: 572,
	left: 0,
	top: 0,
};
const destinationDimensions = {width: 1920, height: 1080};
const previewSize = {
	size: 'auto' as const,
	translation: {x: 0, y: 0},
};

test('centers a composition drop preview under the pointer', () => {
	expect(
		getCompositionDropPreviewBox({
			canvasSize,
			destinationDimensions,
			previewSize,
			preview: {
				compositionDimensions: {width: 640, height: 360},
				dropPosition: {centerX: 960, centerY: 540},
				snapPoints: [],
			},
		}),
	).toEqual({
		left: 333.3333333333333,
		top: 194.5,
		width: 325.3333333333333,
		height: 183,
	});
});

test('previews an equal-sized composition at the drop position', () => {
	expect(
		getCompositionDropPreviewBox({
			canvasSize,
			destinationDimensions,
			previewSize: {
				size: 'auto',
				translation: {x: 20, y: -10},
			},
			preview: {
				compositionDimensions: destinationDimensions,
				dropPosition: {centerX: 200, centerY: 300},
				snapPoints: [],
			},
		}),
	).toEqual({
		left: -398.3333333333333,
		top: -100.5,
		width: 976,
		height: 549,
	});
});

test('does not clamp drop coordinates to the destination', () => {
	expect(
		getUnboundedCenterPointWhileScrolling({
			size: {
				width: 1000,
				height: 600,
				left: 100,
				top: 50,
				windowSize: {width: 1000, height: 600},
				refresh: () => undefined,
			},
			clientX: 100,
			clientY: 50,
			compositionWidth: 1920,
			compositionHeight: 1080,
			scale: 0.5,
			translation: {x: 0, y: 0},
		}),
	).toEqual({centerX: -40, centerY: -60});
});

test('snaps the dragged right edge to the destination left edge', () => {
	expect(
		snapCompositionDropPosition({
			compositionDimensions: {width: 640, height: 360},
			destinationDimensions,
			dropPosition: {centerX: -315, centerY: 540},
			guides: [],
			scale: 1,
		}).dropPosition,
	).toEqual({centerX: -320, centerY: 540});
});

test('snaps the dragged left edge to the destination right edge', () => {
	expect(
		snapCompositionDropPosition({
			compositionDimensions: {width: 640, height: 360},
			destinationDimensions,
			dropPosition: {centerX: 2235, centerY: 540},
			guides: [],
			scale: 1,
		}).dropPosition,
	).toEqual({centerX: 2240, centerY: 540});
});

test('visible guides become snap targets for item edges and centers', () => {
	const {dropPosition, snapPoints} = snapCompositionDropPosition({
		compositionDimensions: {width: 100, height: 100},
		destinationDimensions: {width: 1000, height: 600},
		dropPosition: {centerX: 295, centerY: 175},
		guides: [
			{
				id: 'v',
				compositionId: 'comp',
				orientation: 'vertical',
				position: 300,
				show: true,
			},
			{
				id: 'h',
				compositionId: 'comp',
				orientation: 'horizontal',
				position: 230,
				show: false,
			},
		],
		scale: 1,
	});

	expect(dropPosition).toEqual({centerX: 300, centerY: 175});
	expect(snapPoints).toHaveLength(1);
	expect(snapPoints[0].edge).toBe('center-x');
	expect(snapPoints[0].target).toEqual({
		axis: 'x',
		position: 300,
		type: 'custom',
	});
});
