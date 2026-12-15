import {Internals, type VolumeProp} from 'remotion';
import type {InlineAudioAsset} from 'remotion/no-react';
import {applyVolume} from './convert-audiodata/apply-volume';
import type {MediaTiming} from './media-timing';
import {extractFrameViaBroadcastChannel} from './video-extraction/extract-frame-via-broadcast-channel';

// Resolve callbacks in the worker which owns the React tree. Only the source
// timestamp and the length of its audio window cross the broadcast channel.
export const extractMediaWindow = async ({
	id,
	timing,
	outputFrame,
	absoluteFrame,
	volume,
	...request
}: Omit<
	Parameters<typeof extractFrameViaBroadcastChannel>[0],
	'timeInSeconds' | 'playbackRate' | 'durationInSeconds'
> & {
	id: string;
	timing: MediaTiming;
	outputFrame: number;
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
		const output = outputFrame + (frame - absoluteFrame);
		const length = Math.max(0, Math.min(1, timing.durationInFrames - output));
		const mediaWindow = timing.getWindow(output, length || 1, mediaDuration);
		const result = await extractFrameViaBroadcastChannel({
			...request,
			includeVideo,
			timeInSeconds: mediaWindow.position / timing.fps,
			durationInSeconds: length / timing.fps,
			playbackRate: mediaWindow.playbackRate,
		});
		if (result.type !== 'success') return {result, asset: null};
		try {
			const gain = Internals.evaluateVolume({
				frame: timing.dynamic
					? mediaWindow.callbackFrame
					: timing.positionAt(output, result.durationInSeconds).callbackFrame,
				volume,
				mediaVolume: 1,
			});
			Internals.warnAboutTooHighVolume(gain);
			const {audio} = result;
			if (!audio || gain <= 0) return {result, asset: null};
			applyVolume(audio.data, gain);

			const asset: InlineAudioAsset = {
				type: 'inline-audio',
				id,
				audio: request.isClientSideRendering
					? audio.data
					: Array.from(audio.data),
				frame,
				startInVideo: timing.origin,
				timestamp: audio.timestamp,
				duration: audio.durationInMicroSeconds,
				pitchCurve: timing.dynamicPitch ? {context: []} : null,
				toneFrequency: mediaWindow.toneFrequency,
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
				const {audio, toneFrequency} = padding.asset;
				current.asset.pitchCurve.context.push({frame, audio, toneFrequency});
			}
		}
	} catch (err) {
		current.result.frame?.close();
		throw err;
	}

	return current;
};
