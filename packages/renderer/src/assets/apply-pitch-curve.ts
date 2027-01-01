import {readSync, writeSync} from 'node:fs';
import {setImmediate} from 'node:timers/promises';
import {NoReactInternals, type InlineAudioAsset} from 'remotion/no-react';
import {cancelErrorMessages, type CancelSignal} from '../make-cancel-signal';

type PitchFrame = {
	frame: number;
	start: number;
	length: number;
	toneFrequency: number;
	changes: NonNullable<InlineAudioAsset['pitchCurve']>['changes'];
	// Only padding and partially trimmed frames need a second copy.
	pcm: Int16Array | null;
};

export type PitchCurve = {
	fps: number;
	frames: Map<number, PitchFrame>;
};

const bytesPerSample = 2 * Int16Array.BYTES_PER_ELEMENT;

// Workers finish in arbitrary order. Shift each block in composition order,
// leaving the unshifted lookahead in the file for the next block. The same
// block rendered on two different machines sees exactly the same samples.
export const applyPitchCurve = async ({
	fd,
	curve,
	headerSize,
	sampleRate,
	outputLength,
	cancelSignal,
}: {
	fd: number;
	curve: PitchCurve;
	headerSize: number;
	sampleRate: number;
	outputLength: number;
	cancelSignal: CancelSignal | undefined;
}) => {
	let cancelled = false;
	cancelSignal?.(() => {
		cancelled = true;
	});
	const frames = Array.from(curve.frames.values()).sort(
		(a, b) => a.frame - b.frame,
	);
	const shifter = NoReactInternals.createPitchCurveShifter({
		sampleRate,
		fps: curve.fps,
		onBlock: (data, block) => {
			const {start} = block[0];
			const from = Math.max(0, -start);
			const to = Math.min(data.length / 2, outputLength - start);
			if (to <= from) return;
			writeSync(
				fd,
				data,
				from * bytesPerSample,
				(to - from) * bytesPerSample,
				headerSize + (start + from) * bytesPerSample,
			);
		},
	});
	for (const frame of frames) {
		if (cancelled) throw new Error(cancelErrorMessages.renderMedia);
		const pcm = frame.pcm ?? new Int16Array(frame.length * 2);
		if (frame.pcm === null) {
			readSync(
				fd,
				pcm,
				0,
				pcm.byteLength,
				headerSize + frame.start * bytesPerSample,
			);
		}

		if (shifter.append({...frame, pcm})) await setImmediate();
	}

	shifter.flush();
};
