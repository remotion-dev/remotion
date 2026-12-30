import {Video} from '@remotion/media';
import {Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';

const pressTimes = [2.126, 2.472, 3.036];
const pressDuration = 0.095;

export const MarkerNavigation = () => {
	const {width, height, fps} = useVideoConfig();
	const captureTime = useCurrentFrame() / fps;
	const portrait = height > width;
	const panelWidth = portrait ? width : width / 2;
	const scale = (panelWidth - 32) / 895;
	const top = (portrait ? 0 : 36) + 20 * scale;
	const src =
		'https://remotion.media/studio-markers/short/marker-navigation-e5142bbf126b.mp4';
	const pressStart = pressTimes.find(
		(start) => captureTime >= start && captureTime < start + pressDuration,
	);
	const elapsed = pressStart === undefined ? null : captureTime - pressStart;
	const shadowOpacity =
		elapsed === null
			? 0
			: interpolate(elapsed, [0, 0.024, pressDuration], [0.2, 0.32, 0]);

	return (
		<>
			<Video
				name="Step down the marker list"
				src={src}
				muted
				style={{
					position: 'absolute',
					width: 1944,
					height: 1438,
					clipPath: 'inset(0 14px 722px 1035px)',
					transformOrigin: '0 0',
					transform: `translate(16px, ${top}px) scale(${scale}) translateX(-1035px)`,
				}}
			/>
			<div
				style={{
					position: 'absolute',
					inset: portrait ? '50% 0 0' : '0 0 0 50%',
					overflow: 'hidden',
					background: 'linear-gradient(#1f2427 50%, #15171c 50%)',
				}}
			>
				<Video
					name="Follow the playhead"
					src={src}
					muted
					style={{
						position: 'absolute',
						width: 1944,
						height: 1438,
						clipPath:
							'polygon(140px 724px, 100% 724px, 100% 100%, 0 100%, 0 825px, 140px 825px)',
						maskImage: 'linear-gradient(black 91%, transparent)',
						transformOrigin: '0 0',
						transform: `translate(${panelWidth / 2}px, ${portrait ? 314 : 372}px) perspective(2200px) rotateX(12deg) rotateY(-1deg) scale(${panelWidth / 1140}) translate(-628px, -906px)`,
					}}
				/>
			</div>
			<kbd
				style={{
					position: 'absolute',
					left: '50%',
					top: top + (portrait ? 688 : 720) * scale,
					translate: '-50% -50%',
					scale:
						elapsed !== null
							? interpolate(elapsed, [0, 0.024, 0.055], [0.89, 1.04, 1], {
									easing: Easing.out(Easing.quad),
									extrapolateRight: 'clamp',
								})
							: 1,
					display: captureTime >= pressTimes[0] ? 'grid' : 'none',
					placeItems: 'center',
					width: 160,
					height: 104,
					borderRadius: 20,
					background: '#080a0c',
					color: '#c2c7cc',
					boxShadow: `0 0 24px rgba(255, 255, 255, ${shadowOpacity})`,
				}}
			>
				<svg width="64" height="64" viewBox="0 0 24 24" aria-label="Down Arrow">
					<path
						d="M12 3v18m-8-8 8 8 8-8"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</svg>
			</kbd>
		</>
	);
};
