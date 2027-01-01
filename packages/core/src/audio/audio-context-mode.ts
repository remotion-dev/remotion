export type AudioContextMode = 'suspend-when-idle' | 'keep-alive';

export const validateAudioContextMode = (value: unknown): AudioContextMode => {
	if (value !== 'suspend-when-idle' && value !== 'keep-alive') {
		throw new TypeError(
			`audioContextMode must be "suspend-when-idle" or "keep-alive", got ${String(value)}`,
		);
	}

	return value;
};
