import {useContext, useMemo} from 'react';
import {
	Internals,
	type LoopVolumeCurveBehavior,
	type PlaybackRate,
	useCurrentFrame,
	useVideoConfig,
	useRemotionEnvironment,
} from 'remotion';
import {
	type ToneFrequency,
	validateToneFrequency,
} from './validate-tone-frequency';

// A partial server render only needs to extend the last audio interval.
// All other seeks can stop evaluating the ramp at the next frame.
export const getRenderThroughFrame = (frame: number, pitched: boolean) => {
	const range =
		pitched && typeof window !== 'undefined'
			? window.remotion_pitchedAudioRange
			: null;
	return range && Math.round(frame) === range.last ? range.to : frame + 1;
};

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
	const frame = useCurrentFrame();
	const sequenceRate = sequence?.playbackRate ?? 1;
	const mapping = sequence?.frameMapping ?? null;
	const origin = sequence?.absoluteFrom ?? 0;
	const startsAt =
		Internals.useMediaStartsAt() + Internals.useLoopCallbackOffset(behavior);
	const {isRendering} = useRemotionEnvironment();
	const outputFrame = mapping
		? mapping.toComposition(frame) - origin
		: frame / sequenceRate;
	const ramp = typeof playbackRate === 'function' || mapping !== null;
	const dynamicPitch =
		typeof toneFrequency === 'function' || (preservePitch && ramp);
	const through =
		isRendering && mapping
			? getRenderThroughFrame(outputFrame + origin, dynamicPitch)
			: Infinity;
	const firstLocal = -(sequence?.cumulatedNegativeFrom ?? 0);
	const firstVisible = mapping
		? mapping.toComposition(firstLocal)
		: origin + firstLocal / sequenceRate;
	const localEnd = sequence?.getLocalFrameEnd(through) ?? durationInFrames;
	const outputDuration = mapping
		? mapping.toComposition(localEnd) - origin
		: localEnd / sequenceRate;
	const timing = useMemo(() => {
		const positionAt = (
			output: number,
			mediaDurationInSeconds: number | null,
		) => {
			const local = mapping
				? mapping.toLocal(origin + output)
				: output * sequenceRate;
			return Internals.getPlaybackState({
				frame: local,
				startsAt,
				playbackRate,
				behavior,
				loopDuration: loop
					? (trimAfter ?? (mediaDurationInSeconds ?? Infinity) * fps) -
						(trimBefore ?? 0)
					: null,
			});
		};

		const pitchAt = (callbackFrame: number) => {
			const pitch =
				typeof toneFrequency === 'function'
					? toneFrequency(callbackFrame)
					: toneFrequency;
			validateToneFrequency({toneFrequency: pitch, component});
			return pitch;
		};

		const getWindow = (
			output: number,
			length: number,
			mediaDurationInSeconds: number | null,
		) => {
			const current = positionAt(output, mediaDurationInSeconds);
			const rate =
				typeof playbackRate === 'number' && !mapping
					? playbackRate * sequenceRate
					: (positionAt(output + length, mediaDurationInSeconds).position -
							current.position) /
						length;
			const pitch = pitchAt(current.callbackFrame);
			return {
				...current,
				playbackRate: rate,
				toneFrequency: pitch / (preservePitch ? rate : 1),
			};
		};

		return {
			fps,
			origin,
			firstVisible,
			durationInFrames: outputDuration,
			positionAt,
			pitchAt,
			getWindow,
			dynamicPitch,
			dynamic: ramp || dynamicPitch,
			needsDuration:
				loop &&
				trimAfter === undefined &&
				(ramp || dynamicPitch) &&
				behavior === 'repeat',
		};
	}, [
		behavior,
		component,
		firstVisible,
		dynamicPitch,
		ramp,
		fps,
		loop,
		mapping,
		origin,
		outputDuration,
		playbackRate,
		preservePitch,
		sequenceRate,
		startsAt,
		toneFrequency,
		trimAfter,
		trimBefore,
	]);

	return {timing, outputFrame, frame};
};

export type MediaTiming = ReturnType<typeof useMediaTiming>['timing'];
