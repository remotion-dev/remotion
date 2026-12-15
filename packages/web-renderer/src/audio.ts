import type {TRenderAsset} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';

const TARGET_NUMBER_OF_CHANNELS = 2;

type PendingAudioFrame = {
	timestamp: number;
	mixed: Float64Array;
	pendingAssets: number;
};

type PitchShiftState = {
	shifter: InstanceType<typeof NoReactInternals.StreamingPitchShifter>;
	pending: {frame: PendingAudioFrame; written: number}[];
};

// A shifter may need input from later video frames before it can finish an
// earlier audio frame. Keep those frames until every contributing asset is ready.
export const createAudioMixer = ({
	startFrame,
	fps,
	sampleRate,
}: {
	fps: number;
	sampleRate: number;
	startFrame: number;
}) => {
	const toneFrequencies = new Map<string, number>();
	const shifters = new Map<string, PitchShiftState>();
	const sampleAt = (frame: number) => Math.round((frame * sampleRate) / fps);
	const pendingFrames: PendingAudioFrame[] = [];
	let frameIndex = startFrame;

	const createCurve = (origin: number | null) => ({
		origin,
		...NoReactInternals.createPitchCurveShifter<{
			target: PendingAudioFrame | null;
		}>({
			fps,
			sampleRate,
			onBlock(data, frames) {
				let offset = 0;
				for (const {length, target} of frames) {
					const count = length * TARGET_NUMBER_OF_CHANNELS;
					// Boundary context contributes to the shifter only.
					if (target) {
						for (let i = 0; i < count; i++) {
							target.mixed[i] += data[offset + i];
						}

						target.pendingAssets--;
					}

					offset += count;
				}
			},
		}),
	});
	const curves = new Map<string, ReturnType<typeof createCurve>>();

	const mixShiftedOutput = (state: PitchShiftState, output: Float32Array[]) => {
		let offset = 0;
		while (offset < output[0].length) {
			const pending = state.pending[0];
			const frameLength =
				pending.frame.mixed.length / TARGET_NUMBER_OF_CHANNELS;
			const count = Math.min(
				frameLength - pending.written,
				output[0].length - offset,
			);
			for (let i = 0; i < count; i++) {
				for (let channel = 0; channel < TARGET_NUMBER_OF_CHANNELS; channel++) {
					pending.frame.mixed[
						(pending.written + i) * TARGET_NUMBER_OF_CHANNELS + channel
					] += output[channel][offset + i] * 32768;
				}
			}

			pending.written += count;
			offset += count;
			if (pending.written === frameLength) {
				pending.frame.pendingAssets--;
				state.pending.shift();
			}
		}
	};

	return {
		addFrame: ({
			assets,
			timestamp,
			isLastFrame,
		}: {
			assets: TRenderAsset[];
			timestamp: number;
			isLastFrame: boolean;
		}) => {
			const inlineAudio = assets.filter(
				(asset) => asset.type === 'inline-audio',
			);
			const activeIds = new Set(inlineAudio.map((asset) => asset.id));
			// Round sample boundaries cumulatively so fractional samples per video
			// frame do not accumulate into audio/video drift.
			const numberOfFrames = sampleAt(frameIndex + 1) - sampleAt(frameIndex);
			frameIndex++;
			const frame: PendingAudioFrame = {
				timestamp,
				mixed: new Float64Array(numberOfFrames * TARGET_NUMBER_OF_CHANNELS),
				pendingAssets: 0,
			};
			pendingFrames.push(frame);

			for (const asset of inlineAudio) {
				const previousFrequency = toneFrequencies.get(asset.id);
				if (
					previousFrequency !== undefined &&
					!asset.pitchCurve &&
					previousFrequency !== asset.toneFrequency
				) {
					throw new Error(
						`toneFrequency must be the same across the entire audio, got ${asset.toneFrequency}, but before it was ${previousFrequency}`,
					);
				}

				toneFrequencies.set(asset.id, asset.toneFrequency);
				if (asset.pitchCurve) {
					let curve = curves.get(asset.id);
					// React keeps the same Sequence ID when its parent loops.
					// Each pass starts a new source window, as it does on the server.
					if (!curve || curve.origin !== asset.startInVideo) {
						curve?.flush();
						curve = createCurve(asset.startInVideo);
						curves.set(asset.id, curve);
					}

					frame.pendingAssets++;
					const ordered = [asset, ...asset.pitchCurve.context].sort(
						(a, b) => a.frame - b.frame,
					);
					for (const part of ordered) {
						const start = sampleAt(part.frame);
						curve.append({
							frame: part.frame,
							start,
							length: Math.min(
								part.audio.length / TARGET_NUMBER_OF_CHANNELS,
								sampleAt(part.frame + 1) - start,
							),
							pcm: part.audio,
							toneFrequency: part.toneFrequency,
							changes:
								'pitchCurve' in part ? asset.pitchCurve.changes : part.changes,
							target: part === asset ? frame : null,
						});
					}

					continue;
				}

				if (asset.toneFrequency === 1) {
					for (
						let i = 0;
						i < Math.min(asset.audio.length, frame.mixed.length);
						i++
					) {
						frame.mixed[i] += asset.audio[i];
					}

					continue;
				}

				let state = shifters.get(asset.id);
				if (!state) {
					state = {
						shifter: new NoReactInternals.StreamingPitchShifter({
							numberOfChannels: TARGET_NUMBER_OF_CHANNELS,
							sampleRate,
						}),
						pending: [],
					};
					shifters.set(asset.id, state);
				}

				const planar = Array.from(
					{length: TARGET_NUMBER_OF_CHANNELS},
					(_, channel) => {
						const data = new Float32Array(numberOfFrames);
						for (let i = 0; i < numberOfFrames; i++) {
							data[i] =
								(asset.audio[i * TARGET_NUMBER_OF_CHANNELS + channel] ?? 0) /
								32768;
						}

						return data;
					},
				);
				frame.pendingAssets++;
				state.pending.push({frame, written: 0});
				mixShiftedOutput(
					state,
					state.shifter.append(planar, asset.toneFrequency, null),
				);
			}

			for (const [id, state] of shifters) {
				if (isLastFrame || !activeIds.has(id)) {
					mixShiftedOutput(state, state.shifter.finalize());
					shifters.delete(id);
				}
			}

			for (const [id, curve] of curves) {
				if (isLastFrame || !activeIds.has(id)) {
					curve.flush();
					curves.delete(id);
				}
			}
		},
		getReadyAudio: (): AudioData | null => {
			const frame = pendingFrames[0];
			if (!frame || frame.pendingAssets > 0) {
				return null;
			}

			pendingFrames.shift();
			const data = new Int16Array(frame.mixed.length);
			for (let i = 0; i < data.length; i++) {
				data[i] = Math.max(-32768, Math.min(32767, frame.mixed[i]));
			}

			return new AudioData({
				data,
				format: 's16',
				numberOfChannels: TARGET_NUMBER_OF_CHANNELS,
				numberOfFrames: data.length / TARGET_NUMBER_OF_CHANNELS,
				sampleRate,
				timestamp: frame.timestamp,
			});
		},
	};
};
