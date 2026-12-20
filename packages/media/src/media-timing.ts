import {useContext, useMemo} from 'react';
import {
	Internals,
	type LoopVolumeCurveBehavior,
	type PlaybackRate,
	useVideoConfig,
	useRemotionEnvironment,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	type ToneFrequency,
	validateToneFrequency,
} from './validate-tone-frequency';

export const usePitchedAudioRange = (enabled: boolean) => {
	const {frameRange} = useContext(Internals.RenderResourceManagerContext);
	// useVideoConfig() reports the enclosing sequence's duration. The range
	// and pitch blocks are measured in composition frames.
	const video = Internals.useVideo();
	return useMemo(() => {
		if (!enabled || !frameRange || !video) {
			return null;
		}

		return NoReactInternals.getPitchedAudioRange({
			first: frameRange[0],
			last: frameRange[1],
			fps: video.fps,
			durationInFrames: video.durationInFrames,
		});
	}, [enabled, frameRange, video]);
};

export const getRenderThroughFrame = (
	frame: number,
	range: ReturnType<typeof usePitchedAudioRange>,
) => (range && Math.round(frame) === range.last ? range.to : frame + 1);

export const useMediaTiming = ({
	component,
	playbackRate,
	toneFrequency,
	preservePitch,
	loop,
	behavior,
	trimBefore,
	trimAfter,
}: {
	component: 'Audio' | 'Video';
	playbackRate: PlaybackRate;
	toneFrequency: ToneFrequency;
	preservePitch: boolean;
	loop: boolean;
	behavior: LoopVolumeCurveBehavior;
	trimBefore: number | undefined;
	trimAfter: number | undefined;
}) => {
	const sequence = useContext(Internals.SequenceContext);
	const {fps, durationInFrames} = useVideoConfig();
	const absoluteFrame = Internals.useTimelinePosition();
	const sequenceRate = sequence?.playbackRate ?? 1;
	const mapping = sequence?.frameMapping ?? null;
	const origin = sequence?.absoluteFrom ?? 0;
	// Freeze gives its children a local timeline while the asset retains
	// its original placement in the composition.
	const timelineOrigin =
		mapping || !sequence
			? origin
			: sequence.cumulatedFrom + sequence.relativeFrom;
	const outputFrame = absoluteFrame - timelineOrigin;
	const frame = mapping
		? mapping.toLocal(absoluteFrame)
		: outputFrame * sequenceRate;
	const startsAt =
		Internals.useMediaStartsAt() + Internals.useLoopCallbackOffset(behavior);
	const {isRendering} = useRemotionEnvironment();
	const ramp = typeof playbackRate === 'function' || mapping !== null;
	const dynamicPitch =
		typeof toneFrequency === 'function' || (preservePitch && ramp);
	const pitchedAudioRange = usePitchedAudioRange(dynamicPitch);
	const renderThrough =
		isRendering && mapping
			? getRenderThroughFrame(absoluteFrame, pitchedAudioRange)
			: Infinity;
	const firstLocal = -(sequence?.cumulatedNegativeFrom ?? 0);
	const firstVisible = mapping
		? mapping.toComposition(firstLocal)
		: origin + firstLocal / sequenceRate;
	const localEnd =
		sequence?.getLocalFrameEnd(renderThrough) ?? durationInFrames;
	const outputDuration = mapping
		? mapping.toComposition(localEnd) - origin
		: localEnd / sequenceRate;
	const timing = useMemo(() => {
		const compositionEnd = origin + outputDuration;
		const fractionalReset =
			!isRendering &&
			Boolean(sequence?.getLoopWindow) &&
			Math.abs(compositionEnd - Math.round(compositionEnd)) >
				Number.EPSILON * Math.max(1, Math.abs(compositionEnd)) * 8;
		const localAt = (output: number) =>
			mapping ? mapping.toLocal(origin + output) : output * sequenceRate;
		const loopLength = (duration: number | null) =>
			loop
				? (trimAfter ?? (duration ?? Infinity) * fps) - (trimBefore ?? 0)
				: null;
		const positionAt = (output: number, duration: number | null) =>
			Internals.getPlaybackState({
				frame: localAt(output),
				startsAt,
				playbackRate,
				behavior,
				loopDuration: loopLength(duration),
			});

		const pitchAt = (callbackFrame: number) => {
			const pitch =
				typeof toneFrequency === 'function'
					? toneFrequency(callbackFrame)
					: toneFrequency;
			validateToneFrequency({toneFrequency: pitch, component});
			return pitch;
		};

		const getWindows = ({
			output,
			length,
			duration,
			includeAudio,
		}: {
			output: number;
			length: number;
			duration: number | null;
			includeAudio: boolean;
		}) => {
			const start = origin + output;
			const through = start + length;
			const tolerance = Number.EPSILON * Math.max(1, Math.abs(through)) * 8;
			const loopDuration = loopLength(duration);
			const windows: (ReturnType<typeof positionAt> & {
				start: number;
				length: number;
				playbackRate: number;
				toneFrequency: number;
				restart: boolean;
			})[] = [];
			const appendPass = (
				from: number,
				until: number,
				clock: typeof mapping,
				offset: number,
			) => {
				const parents = clock?.ranges(from, until) ?? [
					{
						from,
						end: until,
						source: (from - origin) * sequenceRate,
						rate: sequenceRate,
					},
				];
				let previousPass: number | null = null;
				for (const parent of parents) {
					const parts = Internals.getPlaybackSegments({
						parent,
						playbackRate,
						startsAt: offset,
						behavior,
						loopDuration,
						clock: typeof toneFrequency === 'function' ? 'pitch' : 'media',
					});
					for (const part of parts) {
						const pitch =
							pitchAt(part.callbackFrame) / (preservePitch ? part.rate : 1);
						// Resampling consecutive frames separately rounds their sample
						// counts independently. Keep one window until the rate or pitch
						// changes or a callback resets. The decoder handles source loops.
						const pass = behavior === 'repeat' ? part.iteration : 0;
						const previous =
							previousPass === pass ? windows[windows.length - 1] : null;
						if (
							previous &&
							previous.playbackRate === part.rate &&
							previous.toneFrequency === pitch
						) {
							previous.length = part.end - start - previous.start;
							continue;
						}

						previousPass = pass;
						windows.push({
							position: part.position,
							sourceFrame: part.sourceFrame,
							callbackFrame: part.callbackFrame,
							start: part.from - start,
							length: part.end - part.from,
							playbackRate: part.rate,
							toneFrequency: pitch,
							restart: part.from === from && from > start,
						});
					}
				}
			};

			let passEnd = Math.max(start, Math.min(through, compositionEnd));
			if (!includeAudio || passEnd === start) {
				const point = positionAt(output, duration);
				return [
					{
						...point,
						start: 0,
						length: passEnd - start,
						playbackRate: 1,
						toneFrequency: pitchAt(point.callbackFrame),
						restart: false,
					},
				];
			}

			appendPass(start, passEnd, mapping, startsAt);
			if (!sequence?.getLoopWindow) return windows;
			while (through - passEnd > tolerance) {
				const pass = sequence.getLoopWindow(passEnd, through);
				if (!pass) break;
				const from = Math.max(passEnd, pass.mapping.toComposition(pass.first));
				const until = Math.min(through, pass.mapping.toComposition(pass.end));
				if (until - from <= tolerance) break;
				const extension =
					behavior === 'extend'
						? pass.iteration * (sequence.loopDuration ?? 0)
						: 0;
				appendPass(from, until, pass.mapping, extension - pass.first);
				passEnd = until;
			}

			return windows;
		};

		return {
			fps,
			origin,
			timelineOrigin,
			pitchedAudioRange,
			firstVisible,
			// The preview schedules up to the next video frame. A fractional
			// loop tail belongs to the iterator of the current pass.
			durationInFrames: fractionalReset
				? Math.ceil(compositionEnd) - origin
				: outputDuration,
			positionAt,
			pitchAt,
			getWindows,
			requiresAudioWindows: ramp || dynamicPitch || fractionalReset,
			dynamicPitch,
			dynamic: ramp || dynamicPitch,
			needsDuration:
				loop &&
				trimAfter === undefined &&
				(ramp || dynamicPitch || Boolean(sequence?.getLoopWindow)) &&
				behavior === 'repeat',
		};
	}, [
		behavior,
		component,
		firstVisible,
		isRendering,
		dynamicPitch,
		ramp,
		fps,
		loop,
		mapping,
		origin,
		timelineOrigin,
		pitchedAudioRange,
		outputDuration,
		playbackRate,
		preservePitch,
		sequenceRate,
		sequence,
		startsAt,
		toneFrequency,
		trimAfter,
		trimBefore,
	]);

	return {timing, outputFrame, frame, absoluteFrame};
};

export type MediaTiming = ReturnType<typeof useMediaTiming>['timing'];
