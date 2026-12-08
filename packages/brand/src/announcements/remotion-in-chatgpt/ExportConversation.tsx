import {
	AbsoluteFill,
	Easing,
	Img,
	interpolate,
	useCurrentFrame,
} from 'remotion';
import {FONT, HAIRLINE, INK, MUTED, StreamedReply, SURFACE} from './theme';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

export const ExportConversation = () => {
	const frame = useCurrentFrame();
	const promptOffset = interpolate(frame, [0, 18], [130, 0], {
		...clamp,
		easing: Easing.bezier(0.33, 0, 0.2, 1),
	});
	const renderingOpacity = interpolate(
		frame,
		[18, 24, 49, 54],
		[0, 1, 1, 0],
		clamp,
	);
	const workedOpacity = interpolate(frame, [54, 59], [0, 1], clamp);
	const playerOpacity = interpolate(frame, [80, 91], [0, 1], clamp);

	return (
		<AbsoluteFill
			style={{
				alignItems: 'center',
				justifyContent: 'center',
				background: '#fff',
				fontFamily: FONT,
				color: INK,
			}}
		>
			<div
				style={{
					width: 900,
					display: 'flex',
					flexDirection: 'column',
					fontSize: 40,
					lineHeight: '56px',
				}}
			>
				<div
					style={{
						alignSelf: 'flex-end',
						borderRadius: 34,
						padding: '17px 29px',
						background: SURFACE,
						translate: `0 ${promptOffset}px`,
					}}
				>
					That&apos;s perfect. Export it as MP4!
				</div>
				<div style={{position: 'relative', margin: '34px 0 32px'}}>
					<span
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							opacity: renderingOpacity,
							color: 'transparent',
							backgroundImage: `linear-gradient(90deg, #a6a6a6 38%, ${INK} 50%, #a6a6a6 62%)`,
							backgroundSize: '260% 100%',
							backgroundPosition: `${interpolate(frame, [18, 56], [100, 0], clamp)}% 0`,
							backgroundClip: 'text',
							WebkitBackgroundClip: 'text',
						}}
					>
						Rendering
					</span>
					<span
						style={{
							display: 'flex',
							alignItems: 'center',
							gap: 8,
							color: '#9D9E9F',
							opacity: workedOpacity,
						}}
					>
						Worked for 30s
						<svg
							width={28}
							height={28}
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth={2}
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<path d="m9 5 7 7-7 7" />
						</svg>
					</span>
				</div>
				<div style={{marginBottom: 32}}>
					<StreamedReply text="Here is your video!" frame={frame - 66} />
				</div>
				<div
					style={{
						width: '100%',
						boxSizing: 'border-box',
						border: `1px solid ${HAIRLINE}`,
						borderRadius: 12,
						overflow: 'hidden',
						boxShadow: '0 2px 6px rgba(0, 0, 0, 0.05)',
						opacity: playerOpacity,
					}}
				>
					<Img
						src="https://remotion.media/chatgpt-promo/graded/acme-for-dogs-poster-721bc50d5778.png"
						alt="First frame of the exported Acme for Dogs video"
						style={{width: '100%', aspectRatio: '16 / 9', display: 'block'}}
					/>
					<div
						style={{
							height: 52,
							padding: '0 20px',
							borderTop: '1px solid #f2f2f2',
							display: 'flex',
							alignItems: 'center',
							gap: 16,
							color: MUTED,
							fontSize: 16,
							lineHeight: 1,
							fontVariantNumeric: 'tabular-nums',
						}}
					>
						<svg
							width={20}
							height={20}
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth={1.6}
							aria-label="Play"
						>
							<path d="M6 4.9c0-.8.8-1.3 1.5-.9l12 7.1c.7.4.7 1.4 0 1.8L7.5 20c-.7.4-1.5-.1-1.5-.9z" />
						</svg>
						<div
							style={{
								flex: 1,
								height: 3,
								borderRadius: 2,
								background: '#ededed',
								display: 'flex',
								alignItems: 'center',
							}}
						>
							<div
								style={{
									width: 17,
									height: 17,
									borderRadius: '50%',
									background: '#fff',
									border: '1px solid #ddd',
								}}
							/>
						</div>
						<span>0:00 / 0:16</span>
						<svg
							width={21}
							height={21}
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth={1.5}
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-label="Volume"
						>
							<path d="M3 9h4l5-5v16l-5-5H3zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
						</svg>
						<svg
							width={22}
							height={20}
							viewBox="0 0 24 24"
							fill="currentColor"
							aria-label="More options"
						>
							<circle cx={4} cy={12} r={1.5} />
							<circle cx={12} cy={12} r={1.5} />
							<circle cx={20} cy={12} r={1.5} />
						</svg>
						<svg
							width={20}
							height={20}
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth={1.5}
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-label="Fullscreen"
						>
							<path d="M14 4h6v6m0-6-7 7M10 20H4v-6m0 6 7-7" />
						</svg>
					</div>
				</div>
			</div>
		</AbsoluteFill>
	);
};
