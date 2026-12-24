import {expect, test} from 'bun:test';
import {
	getAssetPositionForDrop,
	getCompositionPositionForDrop,
	getDurationInFrames,
	getFromForDrop,
} from '../layer-addition';

test('places Canvas drops at the composition start when they cover the playhead', () => {
	expect(
		getFromForDrop({
			durationInFrames: 46,
			from: 45,
			preferCompositionStart: true,
		}),
	).toBe(null);
	expect(
		getFromForDrop({
			durationInFrames: null,
			from: 45,
			preferCompositionStart: true,
		}),
	).toBe(null);
	expect(
		getFromForDrop({
			durationInFrames: undefined,
			from: 45,
			preferCompositionStart: true,
		}),
	).toBe(null);
});

test('places Canvas drops at the playhead when their duration would not cover it', () => {
	expect(
		getFromForDrop({
			durationInFrames: 45,
			from: 45,
			preferCompositionStart: true,
		}),
	).toBe(45);
});

test('places timeline drops at the pointer frame', () => {
	expect(
		getFromForDrop({
			durationInFrames: 46,
			from: 45,
			preferCompositionStart: false,
		}),
	).toBe(45);
	expect(
		getFromForDrop({
			durationInFrames: 46,
			from: 45,
			preferCompositionStart: null,
		}),
	).toBe(45);
});

test('converts media duration to composition frames with two decimals', () => {
	expect(getDurationInFrames({durationInSeconds: 1.2345, fps: 30})).toBe(37.03);
	expect(getDurationInFrames({durationInSeconds: 2, fps: 29.97})).toBe(59.94);
	expect(getDurationInFrames({durationInSeconds: null, fps: 30})).toBe(null);
	expect(getDurationInFrames({durationInSeconds: 0, fps: 30})).toBe(null);
	expect(getDurationInFrames({durationInSeconds: -1, fps: 30})).toBe(null);
	expect(getDurationInFrames({durationInSeconds: Number.NaN, fps: 30})).toBe(
		null,
	);
});

test('centers a composition with matching destination dimensions', () => {
	expect(
		getCompositionPositionForDrop({
			compositionDimensions: {width: 1920, height: 1080},
			dropPosition: {centerX: 400, centerY: 300},
		}),
	).toEqual({x: -560, y: -240});
});

test('centers a composition with different destination dimensions', () => {
	expect(
		getCompositionPositionForDrop({
			compositionDimensions: {width: 1280, height: 720},
			dropPosition: {centerX: 400, centerY: 300},
		}),
	).toEqual({x: -240, y: -60});
});

test('aligns an asset with matching destination dimensions', () => {
	expect(
		getAssetPositionForDrop({
			assetDimensions: {width: 1920, height: 1080},
			destinationDimensions: {width: 1920, height: 1080},
			dropPosition: {centerX: 400, centerY: 300},
		}),
	).toBe(null);
});

test('centers an asset with different destination dimensions', () => {
	expect(
		getAssetPositionForDrop({
			assetDimensions: {width: 1280, height: 720},
			destinationDimensions: {width: 1920, height: 1080},
			dropPosition: {centerX: 400, centerY: 300},
		}),
	).toEqual({x: -240, y: -60});
});
