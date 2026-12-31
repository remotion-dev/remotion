import {expect, test} from 'bun:test';
import {getExtraFramesToCapture} from '../get-extra-frames-to-capture';

test('Extra frames to capture 0', () => {
	const {
		extraFramesToCaptureAssetsBackend,
		extraFramesToCaptureAssetsFrontend,
	} = getExtraFramesToCapture({
		fps: 30,
		compositionStart: 0,
		realFrameRange: [0, 30],
		forSeamlessAacConcatenation: true,
		sampleRate: 48000,
	});

	expect([
		...extraFramesToCaptureAssetsFrontend,
		...extraFramesToCaptureAssetsBackend,
	]).toEqual([31]);
});

test('Extra frames to capture 1', () => {
	const {
		extraFramesToCaptureAssetsBackend,
		extraFramesToCaptureAssetsFrontend,
	} = getExtraFramesToCapture({
		fps: 30,
		compositionStart: 100,
		realFrameRange: [100, 116],
		forSeamlessAacConcatenation: true,
		sampleRate: 48000,
	});

	expect([
		...extraFramesToCaptureAssetsFrontend,
		...extraFramesToCaptureAssetsBackend,
	]).toEqual([117, 118]);
});

test('Extra frames to capture 2', () => {
	const {
		extraFramesToCaptureAssetsBackend,
		extraFramesToCaptureAssetsFrontend,
	} = getExtraFramesToCapture({
		fps: 30,
		compositionStart: 100,
		realFrameRange: [151, 167],
		forSeamlessAacConcatenation: true,
		sampleRate: 48000,
	});

	expect([
		...extraFramesToCaptureAssetsFrontend,
		...extraFramesToCaptureAssetsBackend,
	]).toEqual([...Array.from({length: 21}, (_, i) => 130 + i), 168, 169]);
});

test('Extra frames to capture 3', () => {
	const {
		extraFramesToCaptureAssetsBackend,
		extraFramesToCaptureAssetsFrontend,

		trimLeftOffset,
		trimRightOffset,
		chunkLengthInSeconds,
	} = getExtraFramesToCapture({
		fps: 30,
		compositionStart: 100,
		realFrameRange: [134, 150],
		forSeamlessAacConcatenation: true,
		sampleRate: 48000,
	});

	expect([
		...extraFramesToCaptureAssetsFrontend,
		...extraFramesToCaptureAssetsBackend,
	]).toEqual([...Array.from({length: 21}, (_, i) => 113 + i), 151, 152]);
	expect(trimLeftOffset).toEqual(0.01466666666666665);
	expect(trimRightOffset).toEqual(-0.0173333333333332);
	expect(chunkLengthInSeconds).toEqual(1.3013333333333335);
});

test('Extra frames to capture 4', () => {
	const {
		extraFramesToCaptureAssetsBackend,
		extraFramesToCaptureAssetsFrontend,
		trimLeftOffset,
		trimRightOffset,
		chunkLengthInSeconds,
	} = getExtraFramesToCapture({
		compositionStart: 100,
		realFrameRange: [117, 133],
		fps: 30,
		forSeamlessAacConcatenation: true,
		sampleRate: 48000,
	});

	expect([
		...extraFramesToCaptureAssetsFrontend,
		...extraFramesToCaptureAssetsBackend,
	]).toEqual([...Array.from({length: 17}, (_, i) => 100 + i), 134, 135]);
	expect(trimLeftOffset).toEqual(0);
	expect(trimRightOffset).toEqual(-0.02666666666666657);
	expect(chunkLengthInSeconds).toEqual(1.1733333333333333);
});
