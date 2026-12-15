import {Internals, type VolumeProp} from 'remotion';
import type {InlineAudioAsset} from 'remotion/no-react';
import {applyVolume} from './convert-audiodata/apply-volume';
import {TARGET_NUMBER_OF_CHANNELS} from './convert-audiodata/resample-audiodata';
import type {MediaTiming} from './media-timing';
import {extractFrameViaBroadcastChannel} from './video-extraction/extract-frame-via-broadcast-channel';

// Resolve callbacks in the worker which owns the React tree. Only the source
// timestamp and the length of its audio window cross the broadcast channel.
export const extractMediaWindow = async ({
	id,
	timing,
	absoluteFrame,
	volume,
	...request
}: Omit<
	Parameters<typeof extractFrameViaBroadcastChannel>[0],
	'timeInSeconds' | 'playbackRate' | 'durationInSeconds'
> & {
	id: string;
	timing: MediaTiming;
	absoluteFrame: number;
	volume: VolumeProp | undefined;
}) => {
	let mediaDuration: number | null = null;
	if (timing.needsDuration) {
		using lease = request.mediaCache.sinkManager.acquireSink({
			src: request.src,
			logLevel: request.logLevel,
			credentials: request.credentials,
			requestInit: request.requestInit,
			maxCacheSize: request.maxCacheSize,
		});
		const sink = await lease.sink;
		if (sink.formatDetectionError) throw sink.formatDetectionError;
		mediaDuration = await sink.getDuration();
		if (mediaDuration === null)
			throw new Error(`Cannot determine the loop duration of ${request.src}.`);
	}

	const extract = async (frame: number, includeVideo: boolean) => {
		// Always seek from the same origin. Reconstructing pitch context
		// relative to another frame can round a half-sample cut differently.
		const output = frame - timing.timelineOrigin;
		const windows = timing.getWindows({
			output,
			length: 1,
			duration: mediaDuration,
			includeAudio: request.includeAudio,
		});
		const decode = (part: (typeof windows)[number], video: boolean) =>
			extractFrameViaBroadcastChannel({
				...request,
				includeVideo: video,
				timeInSeconds: part.position / timing.fps,
				durationInSeconds: part.length / timing.fps,
				playbackRate: part.playbackRate,
			});
		const result = await decode(windows[0], includeVideo);
		if (result.type !== 'success') return {result, asset: null};
		try {
			const samplesPerFrame = request.sampleRate / timing.fps;
			let audio: Int16Array | null = null;
			let timestamp = 0;
			let duration = 0;
			for (const [index, part] of windows.entries()) {
				const decoded = index === 0 ? result : await decode(part, false);
				if (decoded.type !== 'success') {
					result.frame?.close();
					return {result: decoded, asset: null};
				}

				const gain = Internals.evaluateVolume({
					frame:
						timing.dynamic || index > 0
							? part.callbackFrame
							: timing.positionAt(output, decoded.durationInSeconds)
									.callbackFrame,
					volume,
					mediaVolume: 1,
				});
				Internals.warnAboutTooHighVolume(gain);
				if (!decoded.audio || gain <= 0) continue;
				applyVolume(decoded.audio.data, gain);
				if (windows.length === 1) {
					audio = decoded.audio.data;
					timestamp = decoded.audio.timestamp;
					duration = decoded.audio.durationInMicroSeconds;
				} else {
					if (!audio) {
						audio = new Int16Array(
							Math.ceil(samplesPerFrame) * TARGET_NUMBER_OF_CHANNELS,
						);
						timestamp = decoded.audio.timestamp;
						duration = 1_000_000 / timing.fps;
					}

					const start =
						Math.round(part.start * samplesPerFrame) *
						TARGET_NUMBER_OF_CHANNELS;
					const end = Math.min(
						audio.length,
						Math.ceil((part.start + part.length) * samplesPerFrame) *
							TARGET_NUMBER_OF_CHANNELS,
					);
					audio.set(decoded.audio.data.subarray(0, end - start), start);
				}
			}

			if (!audio) return {result, asset: null};
			const asset: InlineAudioAsset = {
				type: 'inline-audio',
				id,
				audio: request.isClientSideRendering ? audio : Array.from(audio),
				frame,
				startInVideo: timing.origin,
				timestamp,
				duration,
				pitchCurve: timing.dynamicPitch
					? {
							context: [],
							changes:
								windows.length > 1
									? windows.slice(1).map((part) => ({
											sample: Math.round(part.start * samplesPerFrame),
											toneFrequency: part.toneFrequency,
										}))
									: null,
						}
					: null,
				toneFrequency: windows[0].toneFrequency,
			};
			return {result, asset};
		} catch (err) {
			result.frame?.close();
			throw err;
		}
	};

	const current = await extract(absoluteFrame, request.includeVideo);
	const range = request.isClientSideRendering
		? null
		: window.remotion_pitchedAudioRange;
	if (!range || !current.asset?.pitchCurve || current.result.type !== 'success')
		return current;

	// Only the two boundary frames decode the missing audio. Evaluating
	// the callbacks here avoids replaying the composition for the padding.
	const from = absoluteFrame === range.first ? range.from : absoluteFrame;
	const to = absoluteFrame === range.last ? range.to : absoluteFrame + 1;
	try {
		for (let frame = from; frame < to; frame++) {
			if (
				frame === absoluteFrame ||
				frame < timing.firstVisible ||
				frame >= timing.origin + timing.durationInFrames
			)
				continue;
			const padding = await extract(frame, false);
			if (padding.result.type !== 'success') {
				throw new Error(
					`Could not decode pitch context at frame ${frame} for ${request.src} (${padding.result.type}).`,
				);
			}

			if (padding.asset) {
				const {audio, toneFrequency, pitchCurve} = padding.asset;
				current.asset.pitchCurve.context.push({
					frame,
					audio,
					toneFrequency,
					changes: pitchCurve?.changes ?? null,
				});
			}
		}
	} catch (err) {
		current.result.frame?.close();
		throw err;
	}

	return current;
};
