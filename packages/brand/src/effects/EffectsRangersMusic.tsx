import {Audio} from '@remotion/media';
import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {z} from 'zod';

export const rangersMusicSchema = z
	.enum([
		'Dialogue only',
		'Enough This Time',
		'Inferadise + servo',
		'Landed + servo',
	])
	.describe('Power Rangers soundtrack');

export const EffectsRangersMusic = ({
	music,
}: {
	readonly music: z.infer<typeof rangersMusicSchema>;
}) => {
	const frame = useCurrentFrame();

	if (music === 'Dialogue only') {
		return null;
	}

	const musicFrom = music === 'Inferadise + servo' ? 38 : 0;
	const fadeIn = interpolate(frame - musicFrom, [0, 36], [0, 1], {
		easing: Easing.inOut(Easing.sin),
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});

	if (music === 'Enough This Time') {
		return (
			<Audio
				name="Enough This Time — Rockin’ For Decades"
				src="https://remotion.media/effects-promo-2026-11-27/power-rangers/enough-this-time-587e074ab1f1.flac"
				durationInFrames={226}
				volume={
					fadeIn *
					interpolate(frame, [176, 197], [0.145, 0.19], {
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					})
				}
			/>
		);
	}

	const isLanded = music === 'Landed + servo';
	const fadeOut = isLanded
		? interpolate(frame, [212, 225], [1, 0], {
				easing: Easing.inOut(Easing.sin),
				extrapolateLeft: 'clamp',
				extrapolateRight: 'clamp',
			})
		: 1;

	return (
		<>
			<Audio
				name={isLanded ? 'Landed — Parellite' : 'Inferadise — Lupus Nocte'}
				src={
					isLanded
						? 'https://remotion.media/effects-promo-2026-11-27/landed-intro-3f3dadebe64a.flac'
						: 'https://remotion.media/effects-promo-2026-11-27/power-rangers/inferadise-3e535e8bc394.flac'
				}
				from={musicFrom}
				durationInFrames={226 - musicFrom}
				volume={
					fadeIn *
					fadeOut *
					interpolate(
						frame,
						[95, 102, 121, 132, 176, 197],
						[0.145, 0.1, 0.1, 0.145, 0.145, 0.19],
						{extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
					)
				}
			/>
			<Audio
				name="Transformer servo"
				src="https://remotion.media/effects-promo-2026-11-27/power-rangers/transformer-servo-7bebeb2f81d7.flac"
				from={101}
				durationInFrames={25}
			/>
		</>
	);
};
