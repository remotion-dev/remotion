import {PNG} from 'pngjs';

export type NativePngComparison = {
	width: number;
	height: number;
	mismatchedPixels: number;
	firstMismatch: {x: number; y: number} | null;
	maxChannelDelta: number;
	onlyOpaqueDifferences: boolean;
	diff: string | null;
};

export const compareNativePngs = (
	reference: string,
	actual: string,
	createDiff: boolean,
): NativePngComparison => {
	const expected = PNG.sync.read(Buffer.from(reference, 'base64'));
	const received =
		actual === reference
			? expected
			: PNG.sync.read(Buffer.from(actual, 'base64'));
	if (
		expected.width !== received.width ||
		expected.height !== received.height
	) {
		throw new Error(
			`Dimensions differ: ${expected.width}x${expected.height} vs ${received.width}x${received.height}`,
		);
	}

	// Most comparisons match. Only inspect individual channels and encode
	// a diff when the decoded RGBA buffers disagree.
	const {buffer, byteOffset, byteLength} = received.data;
	if (expected.data.equals(new Uint8Array(buffer, byteOffset, byteLength))) {
		return {
			width: expected.width,
			height: expected.height,
			mismatchedPixels: 0,
			firstMismatch: null,
			maxChannelDelta: 0,
			onlyOpaqueDifferences: true,
			diff: null,
		};
	}

	let mismatchedPixels = 0;
	let firstMismatch: NativePngComparison['firstMismatch'] = null;
	let maxChannelDelta = 0;
	let onlyOpaqueDifferences = true;
	let diff: PNG | null = null;
	for (let offset = 0; offset < expected.data.length; offset += 4) {
		let differs = false;
		for (let channel = 0; channel < 4; channel++) {
			const delta = Math.abs(
				expected.data[offset + channel] - received.data[offset + channel],
			);
			if (delta !== 0) differs = true;
			maxChannelDelta = Math.max(maxChannelDelta, delta);
		}

		if (differs) {
			if (
				expected.data[offset + 3] !== 255 ||
				received.data[offset + 3] !== 255
			) {
				onlyOpaqueDifferences = false;
			}

			firstMismatch ??= {
				x: (offset / 4) % expected.width,
				y: Math.floor(offset / 4 / expected.width),
			};
			mismatchedPixels++;
			if (createDiff) {
				diff ??= new PNG({width: expected.width, height: expected.height});
				diff.data.set([255, 0, 255, 255], offset);
			}
		}
	}

	return {
		width: expected.width,
		height: expected.height,
		mismatchedPixels,
		firstMismatch,
		maxChannelDelta,
		onlyOpaqueDifferences,
		diff: diff ? PNG.sync.write(diff).toString('base64') : null,
	};
};
