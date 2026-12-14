// Adapted from node-fft project by Joshua Wong and Ben Bryan
// https://github.com/vail-systems/node-fft

export const complexMagnitude = function (c: [number, number]): number {
	return Math.sqrt(c[0] * c[0] + c[1] * c[1]);
};
