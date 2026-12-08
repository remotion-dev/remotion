import {expect, test} from 'bun:test';
import type {Caption} from '../caption';
import {
	cutCaptions,
	scaleCaptionSpeed,
	shiftCaptions,
	trimCaptions,
} from '../retime-captions';

const makeCaption = (
	text: string,
	startMs: number,
	endMs: number,
	extra?: Partial<Caption>,
): Caption => ({
	text,
	startMs,
	endMs,
	timestampMs: (startMs + endMs) / 2,
	confidence: 1,
	...extra,
});

test('shiftCaptions should shift all times by a positive offset', () => {
	const {captions} = shiftCaptions({
		captions: [makeCaption('a', 0, 1000), makeCaption('b', 2000, 3000)],
		offsetMs: 500,
	});

	expect(captions).toEqual([
		makeCaption('a', 500, 1500),
		makeCaption('b', 2500, 3500),
	]);
});

test('shiftCaptions should clamp captions crossing zero and drop ones before it', () => {
	const {captions} = shiftCaptions({
		captions: [
			makeCaption('before', 0, 500),
			makeCaption('crossing', 500, 1500),
			makeCaption('after', 2000, 3000),
		],
		offsetMs: -1000,
	});

	expect(captions).toEqual([
		makeCaption('crossing', 0, 500, {timestampMs: 0}),
		makeCaption('after', 1000, 2000),
	]);
});

test('trimCaptions should keep, clamp and rebase overlapping captions', () => {
	const {captions} = trimCaptions({
		captions: [
			makeCaption('outside-before', 0, 500),
			makeCaption('overlapping-start', 500, 1500),
			makeCaption('inside', 2000, 3000),
			makeCaption('overlapping-end', 3500, 5000),
			makeCaption('outside-after', 6000, 7000),
		],
		startMs: 1000,
		endMs: 4000,
	});

	expect(captions).toEqual([
		makeCaption('overlapping-start', 0, 500, {timestampMs: 0}),
		makeCaption('inside', 1000, 2000),
		makeCaption('overlapping-end', 2500, 3000, {timestampMs: 3000}),
	]);
});

test('trimCaptions should clamp timestampMs into the trimmed window', () => {
	const {captions} = trimCaptions({
		captions: [makeCaption('a', 0, 2000, {timestampMs: 100})],
		startMs: 1000,
		endMs: 3000,
	});

	expect(captions[0]).toEqual(makeCaption('a', 0, 1000, {timestampMs: 0}));
});

test('trimCaptions should reject an invalid window', () => {
	expect(() =>
		trimCaptions({captions: [], startMs: 2000, endMs: 1000}),
	).toThrow('endMs (1000) must be greater than startMs (2000)');
});

test('cutCaptions should drop captions inside the cut and ripple later ones', () => {
	const {captions} = cutCaptions({
		captions: [
			makeCaption('before', 0, 1000),
			makeCaption('inside', 1200, 1800),
			makeCaption('after', 3000, 4000),
		],
		cutStartMs: 1000,
		cutEndMs: 2000,
	});

	expect(captions).toEqual([
		makeCaption('before', 0, 1000),
		makeCaption('after', 2000, 3000),
	]);
});

test('cutCaptions should clamp captions overlapping the cut boundaries', () => {
	const {captions} = cutCaptions({
		captions: [
			makeCaption('overlaps-start', 500, 1500),
			makeCaption('overlaps-end', 1500, 3000),
		],
		cutStartMs: 1000,
		cutEndMs: 2000,
	});

	expect(captions).toEqual([
		makeCaption('overlaps-start', 500, 1000, {timestampMs: 1000}),
		makeCaption('overlaps-end', 1000, 2000, {timestampMs: 1250}),
	]);
});

test('cutCaptions should shorten a caption spanning the whole cut', () => {
	const {captions} = cutCaptions({
		captions: [makeCaption('spanning', 0, 3000)],
		cutStartMs: 1000,
		cutEndMs: 2000,
	});

	expect(captions).toEqual([makeCaption('spanning', 0, 2000)]);
});

test('cutCaptions should reject an invalid cut', () => {
	expect(() =>
		cutCaptions({captions: [], cutStartMs: 1000, cutEndMs: 1000}),
	).toThrow('cutEndMs (1000) must be greater than cutStartMs (1000)');
});

test('scaleCaptionSpeed should halve timestamps at 2x speed', () => {
	const {captions} = scaleCaptionSpeed({
		captions: [makeCaption('a', 0, 1000), makeCaption('b', 2000, 3001)],
		factor: 2,
	});

	expect(captions).toEqual([
		makeCaption('a', 0, 500),
		makeCaption('b', 1000, 1501, {timestampMs: 1250}),
	]);
});

test('scaleCaptionSpeed should double timestamps at 0.5x speed', () => {
	const {captions} = scaleCaptionSpeed({
		captions: [makeCaption('a', 1000, 2000)],
		factor: 0.5,
	});

	expect(captions).toEqual([makeCaption('a', 2000, 4000)]);
});

test('scaleCaptionSpeed should reject a non-positive factor', () => {
	expect(() => scaleCaptionSpeed({captions: [], factor: 0})).toThrow(
		'factor must be a positive finite number, got 0',
	);
});

test('should reject negative caption times', () => {
	expect(() =>
		shiftCaptions({captions: [makeCaption('a', -100, 500)], offsetMs: 0}),
	).toThrow('Caption times must not be negative');
});

test('should preserve null timestampMs', () => {
	const {captions} = shiftCaptions({
		captions: [makeCaption('a', 0, 1000, {timestampMs: null})],
		offsetMs: 100,
	});

	expect(captions[0].timestampMs).toBeNull();
});

test('shiftCaptions should keep a zero-length caption at 0, so shifting by 0 is a no-op', () => {
	const input = [
		makeCaption('zero-length', 0, 0, {timestampMs: 0}),
		makeCaption('a', 500, 1000),
	];

	expect(shiftCaptions({captions: input, offsetMs: 0}).captions).toEqual(input);
});

test('shiftCaptions should drop a zero-length caption shifted below 0', () => {
	const {captions} = shiftCaptions({
		captions: [makeCaption('zero-length', 0, 0, {timestampMs: 0})],
		offsetMs: -1,
	});

	expect(captions).toEqual([]);
});

test('trimCaptions should keep a zero-length caption exactly at the window start', () => {
	const {captions} = trimCaptions({
		captions: [makeCaption('zero-length', 1000, 1000, {timestampMs: 1000})],
		startMs: 1000,
		endMs: 2000,
	});

	expect(captions).toEqual([
		makeCaption('zero-length', 0, 0, {timestampMs: 0}),
	]);
});

test('cutCaptions should move pageBreakAfter onto the last kept caption when dropping one', () => {
	const {captions} = cutCaptions({
		captions: [
			makeCaption('Hello ', 0, 1000),
			makeCaption('um', 1000, 2000, {pageBreakAfter: true}),
			makeCaption(' world', 2000, 3000),
		],
		cutStartMs: 1000,
		cutEndMs: 2000,
	});

	expect(captions).toEqual([
		makeCaption('Hello ', 0, 1000, {pageBreakAfter: true}),
		makeCaption(' world', 1000, 2000),
	]);
});

test('trimCaptions should move pageBreakAfter onto the last kept caption when dropping one', () => {
	const {captions} = trimCaptions({
		captions: [
			makeCaption('kept', 1500, 2000),
			makeCaption('dropped', 3000, 4000, {pageBreakAfter: true}),
		],
		startMs: 1000,
		endMs: 2500,
	});

	expect(captions).toEqual([
		makeCaption('kept', 500, 1000, {pageBreakAfter: true}),
	]);
});
