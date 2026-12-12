// Remotion exports all videos with 2 channels.
export const TARGET_NUMBER_OF_CHANNELS = 2;

export const getTargetSampleRate = () => {
	if (typeof window !== 'undefined' && window.remotion_sampleRate) {
		return window.remotion_sampleRate;
	}

	return 48000;
};

const fixFloatingPoint = (value: number) => {
	if (value % 1 < 0.0000001) {
		return Math.floor(value);
	}

	if (value % 1 > 0.9999999) {
		return Math.ceil(value);
	}

	return value;
};

const clampToS16 = (value: number) => {
	return Math.max(-32768, Math.min(32767, value));
};

export const resampleAudioData = ({
	srcNumberOfChannels,
	sourceChannels,
	destination,
	targetFrames,
	chunkSize,
}: {
	srcNumberOfChannels: number;
	sourceChannels: Int16Array;
	destination: Int16Array;
	targetFrames: number;
	chunkSize: number;
}) => {
	const getSourceValues = (
		startUnfixed: number,
		endUnfixed: number,
		channelIndex: number,
	) => {
		const start = fixFloatingPoint(startUnfixed);
		const end = fixFloatingPoint(endUnfixed);
		const startFloor = Math.floor(start);
		const startCeil = Math.ceil(start);
		const startFraction = start - startFloor;
		const endFraction = end - Math.floor(end);
		const endFloor = Math.floor(end);

		let weightedSum = 0;
		let totalWeight = 0;

		// Handle first fractional sample
		if (startFraction > 0) {
			const firstSample =
				sourceChannels[startFloor * srcNumberOfChannels + channelIndex];
			weightedSum += firstSample * (1 - startFraction);
			totalWeight += 1 - startFraction;
		}

		// Handle full samples
		for (let k = startCeil; k < endFloor; k++) {
			const num = sourceChannels[k * srcNumberOfChannels + channelIndex];
			weightedSum += num;
			totalWeight += 1;
		}

		// Handle last fractional sample
		if (endFraction > 0) {
			const lastSample =
				sourceChannels[endFloor * srcNumberOfChannels + channelIndex];
			weightedSum += lastSample * endFraction;
			totalWeight += endFraction;
		}

		const average = weightedSum / totalWeight;

		return average;
	};

	for (let newFrameIndex = 0; newFrameIndex < targetFrames; newFrameIndex++) {
		const start = newFrameIndex * chunkSize;
		const end = start + chunkSize;

		if (TARGET_NUMBER_OF_CHANNELS === srcNumberOfChannels) {
			for (let i = 0; i < srcNumberOfChannels; i++) {
				destination[newFrameIndex * srcNumberOfChannels + i] = getSourceValues(
					start,
					end,
					i,
				);
			}

			continue;
		}

		// The following formulas were taken from Mediabunnys audio resampler:
		// https://github.com/Vanilagy/mediabunny/blob/b9f7ab2fa2b9167784cbded044d466185308999f/src/conversion.ts

		// Mono to Stereo: M -> L, M -> R
		if (srcNumberOfChannels === 1) {
			const m = getSourceValues(start, end, 0);

			destination[newFrameIndex * 2 + 0] = m;
			destination[newFrameIndex * 2 + 1] = m;
		}

		// Quad to Stereo: 0.5 * (L + SL), 0.5 * (R + SR)
		else if (srcNumberOfChannels === 4) {
			const l = getSourceValues(start, end, 0);
			const r = getSourceValues(start, end, 1);
			const sl = getSourceValues(start, end, 2);
			const sr = getSourceValues(start, end, 3);

			const l2 = 0.5 * (l + sl);
			const r2 = 0.5 * (r + sr);

			destination[newFrameIndex * 2 + 0] = l2;
			destination[newFrameIndex * 2 + 1] = r2;
		}

		// AudioData only reports the channel count. Assume speaker order for
		// 5.0, 5.1 and 7.1, skipping LFE at index 3 when present.
		else if (
			srcNumberOfChannels === 5 ||
			srcNumberOfChannels === 6 ||
			srcNumberOfChannels === 8
		) {
			const l = getSourceValues(start, end, 0);
			const r = getSourceValues(start, end, 1);
			const c = getSourceValues(start, end, 2);
			const surround = srcNumberOfChannels === 5 ? 3 : 4;
			const sl = getSourceValues(start, end, surround);
			const sr = getSourceValues(start, end, surround + 1);

			const sq = Math.SQRT1_2;
			const hasSecondPair = srcNumberOfChannels === 8;
			const norm = 1 / (1 + (hasSecondPair ? 3 : 2) * sq);
			let left = l + sq * (c + sl);
			let right = r + sq * (c + sr);
			if (hasSecondPair) {
				left += sq * getSourceValues(start, end, 6);
				right += sq * getSourceValues(start, end, 7);
			}

			destination[newFrameIndex * 2] = clampToS16(left * norm);
			destination[newFrameIndex * 2 + 1] = clampToS16(right * norm);
		}

		// Treat the third channel as center in 3.0. For unknown layouts,
		// distribute all channels after left and right to both sides.
		else {
			let shared = 0;
			for (let i = 2; i < srcNumberOfChannels; i++) {
				shared += Math.SQRT1_2 * getSourceValues(start, end, i);
			}

			const norm = 1 / (1 + (srcNumberOfChannels - 2) * Math.SQRT1_2);
			destination[newFrameIndex * 2] = clampToS16(
				(getSourceValues(start, end, 0) + shared) * norm,
			);
			destination[newFrameIndex * 2 + 1] = clampToS16(
				(getSourceValues(start, end, 1) + shared) * norm,
			);
		}
	}
};
