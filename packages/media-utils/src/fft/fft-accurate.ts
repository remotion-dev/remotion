// Adapted from node-fft project by Joshua Wong and Ben Bryan
// https://github.com/vail-systems/node-fft

import {exponent} from './exponent';

export const fftAccurate = function (vector: Int16Array): [number, number][] {
	const N = vector.length;
	const real = new Float64Array(N);
	const imag = new Float64Array(N);

	let bits = 0;
	while (1 << bits < N) {
		bits++;
	}

	for (let i = 0; i < N; i++) {
		let rev = 0;
		for (let b = 0; b < bits; b++) {
			rev |= ((i >> b) & 1) << (bits - 1 - b);
		}

		real[i] = vector[rev];
	}

	for (let size = 2; size <= N; size *= 2) {
		const half = size / 2;
		for (let k = 0; k < half; k++) {
			const [wRe, wIm] = exponent(k, size);
			for (let start = 0; start < N; start += size) {
				const even = start + k;
				const odd = even + half;
				const oRe = real[odd];
				const oIm = imag[odd];
				const eRe = wRe * oRe - wIm * oIm;
				const eIm = wRe * oIm + wIm * oRe;
				const tRe = real[even];
				const tIm = imag[even];
				real[even] = tRe + eRe;
				imag[even] = tIm + eIm;
				real[odd] = tRe - eRe;
				imag[odd] = tIm - eIm;
			}
		}
	}

	const X: [number, number][] = new Array(N);
	for (let i = 0; i < N; i++) {
		X[i] = [real[i], imag[i]];
	}

	return X;
};
