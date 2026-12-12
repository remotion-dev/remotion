export const applyVolume = (array: Int16Array, volume: number): void => {
	if (volume === 1) {
		return;
	}

	for (let i = 0; i < array.length; i++) {
		const newValue = array[i] * volume;

		if (newValue < -32768) {
			array[i] = -32768;
		} else if (newValue > 32767) {
			array[i] = 32767;
		} else {
			array[i] = newValue;
		}
	}
};

export const getAudioForRender = (
	array: Int16Array,
	volume: number,
	isClientSideRendering: boolean,
) => {
	if (!isClientSideRendering) {
		applyVolume(array, volume);
		return Array.from(array);
	}

	if (volume === 1) {
		return array;
	}

	// Keep s16 units but leave headroom until the web mixer sums all clips.
	const scaled = new Float32Array(array.length);
	for (let i = 0; i < array.length; i++) {
		scaled[i] = array[i] * volume;
	}

	return scaled;
};
