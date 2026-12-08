import {Video} from '@remotion/media';
import {
	AbsoluteFill,
	Easing,
	Img,
	interpolate,
	Sequence,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {getSlideOffset} from './slide-up';
import {
	FAINT,
	FONT,
	HAIRLINE,
	INK,
	Mention,
	StreamedReply,
	SURFACE,
} from './theme';

const BEFORE_LINK = ' We’re launching ';
const AFTER_LINK = '. Help me create my demo.';
const PROMPT_KEYSTROKES = BEFORE_LINK.length + 1 + AFTER_LINK.length;

const LaunchPrompt = ({keystrokes}: {readonly keystrokes: number}) => (
	<>
		<Mention />
		{BEFORE_LINK.slice(0, keystrokes)}
		{keystrokes > BEFORE_LINK.length && (
			<>
				<span style={{color: '#4B7ACC', whiteSpace: 'nowrap'}}>
					acme.com/dogs
				</span>
				{AFTER_LINK.slice(0, keystrokes - BEFORE_LINK.length - 1)}
			</>
		)}
	</>
);
const SENT_PROMPT_WIDTH = 480;
const ATTACHMENT_WIDTH = 248;
const THUMBNAIL_HEIGHT = 158;
const ATTACHMENT_INSET = 24;
const ATTACHMENT_BORDER = 2;
const ATTACHMENT_SPACE = THUMBNAIL_HEIGHT + 58 + 2 * ATTACHMENT_BORDER + 10;

// Genuine dark Studio screenshot (2112x1800), shown at its native aspect ratio.
const PANE_HEIGHT = 1080;
const PANE_SCALE = PANE_HEIGHT / 1800;
const PANE_WIDTH = 2112 * PANE_SCALE;
const PANE_LEFT = 1920 - PANE_WIDTH;
const PANE_START_FRAME = 45;
const PANE_SLIDE_FRAMES = 18;

// Position the playing video over the preview inside the Studio screenshot.
const PREVIEW_LEFT = 45 * PANE_SCALE;
const PREVIEW_TOP = 130 * PANE_SCALE;
const PREVIEW_WIDTH = 2023 * PANE_SCALE;

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const EASE = Easing.bezier(0.33, 0, 0.2, 1);

export const ComposePrompt: React.FC = () => {
	const frame = useCurrentFrame();
	const {width, height, fps, durationInFrames} = useVideoConfig();
	const columnWidth = 1000;
	const columnLeft = (width - columnWidth) / 2;

	const linkPasteFrame = 40;
	const typingResumes = linkPasteFrame + 8;
	const typingEnd = typingResumes + 33;
	const keystrokes = Math.floor(
		frame < linkPasteFrame
			? interpolate(frame, [6, 30], [0, BEFORE_LINK.length], clamp)
			: interpolate(
					frame,
					[typingResumes, typingEnd],
					[BEFORE_LINK.length + 1, PROMPT_KEYSTROKES],
					clamp,
				),
	);
	const caretOn =
		frame < typingEnd || Math.floor((frame - typingEnd) / 15) % 2 === 0;

	const attachmentTransition = {
		...clamp,
		easing: Easing.bezier(0.2, 0.8, 0.2, 1),
	};
	const attach = interpolate(
		frame - typingEnd,
		[9, 22],
		[0, 1],
		attachmentTransition,
	);
	const attachmentSpace = interpolate(
		frame - typingEnd,
		[6, 19],
		[0, ATTACHMENT_SPACE],
		attachmentTransition,
	);
	const composerHeight = 176 + attachmentSpace;

	return (
		<AbsoluteFill style={{background: '#fff', color: INK, fontFamily: FONT}}>
			{/* Composer */}
			<div
				style={{
					position: 'absolute',
					left: columnLeft,
					top:
						(height - composerHeight) / 2 +
						getSlideOffset(frame - durationInFrames, fps),
					width: columnWidth,
					height: composerHeight,
					scale: '1.4',
					transformOrigin: '50% 42%',
					fontSize: 28,
					borderRadius: 36,
					background: '#fff',
					boxShadow: '0 0 0 1.5px #ededed, 0 5px 36px rgba(0, 0, 0, 0.045)',
					overflow: 'hidden',
				}}
			>
				{/* Attached video */}
				<div
					style={{
						position: 'absolute',
						left: ATTACHMENT_INSET,
						top: ATTACHMENT_INSET,
						width: ATTACHMENT_WIDTH,
						boxSizing: 'border-box',
						borderRadius: 18,
						border: `${ATTACHMENT_BORDER}px solid ${HAIRLINE}`,
						overflow: 'hidden',
						background: '#fff',
						scale: String(attach),
						transformOrigin: `50% ${ATTACHMENT_BORDER + THUMBNAIL_HEIGHT / 2}px`,
					}}
				>
					<Img
						src="https://remotion.media/chatgpt-promo/graded/jonny-thumbnail-8a19e5b1d78b.png"
						style={{
							width: '100%',
							height: THUMBNAIL_HEIGHT,
							objectFit: 'cover',
							objectPosition: '50% 28%',
							display: 'block',
						}}
					/>
					<div
						style={{
							height: 58,
							display: 'flex',
							alignItems: 'center',
							gap: 8,
							padding: '0 14px',
							lineHeight: 1,
							whiteSpace: 'nowrap',
						}}
					>
						<svg
							width={26}
							height={26}
							viewBox="0 0 24 24"
							fill="none"
							stroke="#a44aff"
							strokeWidth={1.55}
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden
						>
							<rect x={2} y={4} width={20} height={16} rx={3} />
							<path d="M2 10h20M8 4l-3 6m9-6-3 6m9-6-3 6" />
						</svg>
						recording.mov
					</div>
				</div>

				{/* Prompt line */}
				<div
					style={{
						position: 'absolute',
						left: ATTACHMENT_INSET,
						right: ATTACHMENT_INSET,
						top: ATTACHMENT_INSET + attachmentSpace,
						lineHeight: 1.4,
					}}
				>
					<LaunchPrompt keystrokes={keystrokes} />
					<span
						style={{
							display: 'inline-block',
							marginLeft: keystrokes === 0 ? '0.17em' : 1,
							width: 2,
							height: '1.05em',
							verticalAlign: '-0.15em',
							background: INK,
							opacity: caretOn ? 1 : 0,
						}}
					/>
				</div>

				<div
					style={{
						position: 'absolute',
						left: 26,
						right: 16,
						bottom: 14,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						lineHeight: 1,
						whiteSpace: 'nowrap',
					}}
				>
					<svg
						width={30}
						height={30}
						viewBox="0 0 24 24"
						fill="none"
						stroke={INK}
						strokeWidth={1.6}
						strokeLinecap="round"
					>
						<path d="M12 5v14M5 12h14" />
					</svg>
					<div
						style={{
							display: 'flex',
							alignItems: 'center',
							gap: 28,
						}}
					>
						<div
							style={{
								display: 'flex',
								alignItems: 'center',
								gap: '0.32em',
								color: '#191a1c',
							}}
						>
							<svg width="1em" height="1em" viewBox="0 0 24 24" aria-hidden>
								<path
									d="M11.9125 21.4125C11.5292 21.8625 11.0292 22.0958 10.4125 22.1125C9.79586 22.1291 9.29586 21.9208 8.91252 21.4875C8.53752 21.0541 8.45836 20.4541 8.67503 19.6875L9.68752 16H4.57502C4.00836 16 3.56669 15.8375 3.25002 15.5125C2.93336 15.1791 2.77502 14.7791 2.77502 14.3125C2.77502 13.8375 2.92919 13.4125 3.23752 13.0375L12.1375 2.47497C12.5209 2.02497 13.0209 1.79164 13.6375 1.77497C14.2542 1.75831 14.75 1.96664 15.125 2.39997C15.5084 2.83331 15.5917 3.43331 15.375 4.19997L14.3125 7.99998H19.425C19.9917 7.99998 20.4334 8.16664 20.75 8.49997C21.075 8.83331 21.2375 9.23748 21.2375 9.71247C21.2375 10.1791 21.0792 10.5958 20.7625 10.9625L11.9125 21.4125Z"
									fill="currentColor"
								/>
							</svg>
							<span>GPT-6.2</span>
							<span style={{color: FAINT}}>High</span>
						</div>
						<svg
							width={28}
							height={28}
							viewBox="0 0 24 24"
							fill="none"
							stroke={INK}
							strokeWidth={1.65}
							strokeLinecap="round"
						>
							<rect x={8.75} y={3.25} width={6.5} height={10.5} rx={3.25} />
							<path d="M5.75 11.5a6.25 6.25 0 0 0 12.5 0M12 17.75v3M9.25 20.75h5.5" />
						</svg>
						<div
							style={{
								width: 50,
								height: 50,
								borderRadius: '50%',
								background: '#000',
								display: 'grid',
								placeItems: 'center',
							}}
						>
							<svg
								width={26}
								height={26}
								viewBox="0 0 24 24"
								fill="none"
								stroke="#fff"
								strokeWidth={1.8}
								strokeLinecap="round"
								strokeLinejoin="round"
							>
								<path d="M12 20V4M5.5 10.5 12 4l6.5 6.5" />
							</svg>
						</div>
					</div>
				</div>
			</div>
		</AbsoluteFill>
	);
};

export const Conversation: React.FC = () => {
	const frame = useCurrentFrame();
	const {fps, width, height} = useVideoConfig();

	const paneFrame = frame - PANE_START_FRAME;
	const slide = interpolate(paneFrame, [0, PANE_SLIDE_FRAMES], [0, 1], {
		...clamp,
		easing: EASE,
	});
	const columnWidth = interpolate(slide, [0, 1], [940, SENT_PROMPT_WIDTH]);
	const chatWidth = interpolate(slide, [0, 1], [width, PANE_LEFT]);
	const columnLeft = (chatWidth - columnWidth) / 2;

	return (
		<div
			style={{
				position: 'absolute',
				left: 0,
				top: 0,
				width: 1920,
				height: 1080,
				overflow: 'hidden',
				background: '#fff',
				fontFamily: FONT,
				color: INK,
			}}
		>
			{/* Conversation */}
			<div
				style={{
					position: 'absolute',
					left: columnLeft,
					width: columnWidth,
					top:
						interpolate(slide, [0, 1], [height / 2, 100]) +
						getSlideOffset(frame, fps),
					translate: `0 ${interpolate(slide, [0, 1], [-50, 0])}%`,
					scale: '1.12',
					fontSize: 36,
					display: 'flex',
					flexDirection: 'column',
					alignItems: 'flex-end',
				}}
			>
				<div
					style={{
						position: 'relative',
						width: 180,
						height: 180,
						borderRadius: 22,
						overflow: 'hidden',
						boxShadow: `0 0 0 1px ${HAIRLINE}`,
					}}
				>
					<Img
						src="https://remotion.media/chatgpt-promo/graded/jonny-thumbnail-8a19e5b1d78b.png"
						style={{width: '100%', height: '100%', display: 'block'}}
					/>
					<div
						style={{
							position: 'absolute',
							left: 12,
							bottom: 12,
							padding: '4px 10px 4px 8px',
							borderRadius: 99,
							background: 'rgba(0, 0, 0, 0.62)',
							color: '#fff',
							fontSize: 17,
							fontWeight: 500,
							display: 'flex',
							alignItems: 'center',
							gap: 5,
						}}
					>
						<svg width={14} height={14} viewBox="0 0 24 24" fill="#fff">
							<path d="M7 4.5v15l13-7.5z" />
						</svg>
						0:17
					</div>
				</div>
				<div
					style={{
						marginTop: 14,
						width: SENT_PROMPT_WIDTH,
						boxSizing: 'border-box',
						padding: '18px 26px',
						borderRadius: 30,
						background: SURFACE,
						lineHeight: '52px',
					}}
				>
					<LaunchPrompt keystrokes={PROMPT_KEYSTROKES} />
				</div>

				{/* Assistant turn */}
				<div
					style={{
						alignSelf: 'flex-start',
						position: 'relative',
						width: 'min(540px, 100%)',
						height: interpolate(slide, [0, 1], [52, 170]),
						marginTop: 44,
					}}
				>
					<span
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							lineHeight: '52px',
							opacity: interpolate(paneFrame, [-12, -2], [1, 0], clamp),
							backgroundImage:
								'linear-gradient(90deg, #a6a6a6 0%, #a6a6a6 38%, #0d0d0d 50%, #a6a6a6 62%, #a6a6a6 100%)',
							backgroundSize: '260% 100%',
							backgroundPosition: `${100 - ((frame % 36) / 36) * 100}% 0`,
							WebkitBackgroundClip: 'text',
							backgroundClip: 'text',
							color: 'transparent',
						}}
					>
						Creating Remotion project
					</span>
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: '100%',
							fontSize: 34,
							lineHeight: '50px',
						}}
					>
						<StreamedReply
							text="Your demo is open in the Remotion Studio."
							frame={paneFrame - PANE_SLIDE_FRAMES}
						/>
					</div>
				</div>
			</div>

			<Sequence
				name="3–4 · Studio plays the demo from the beginning"
				from={PANE_START_FRAME}
				durationInFrames={225}
				premountFor={30}
			>
				<div
					style={{
						position: 'absolute',
						left: chatWidth,
						top: 0,
						width: PANE_WIDTH,
						height: PANE_HEIGHT,
						overflow: 'hidden',
						background: '#1f2428',
					}}
				>
					<Sequence
						name="Studio screenshot and playback"
						from={PANE_SLIDE_FRAMES}
						premountFor={PANE_SLIDE_FRAMES}
						style={{
							opacity: interpolate(
								paneFrame - PANE_SLIDE_FRAMES,
								[0, 12],
								[0, 1],
								clamp,
							),
						}}
					>
						<Img
							src="https://remotion.media/chatgpt-promo/graded/studio-pane-25c445b752df.png"
							style={{width: '100%', height: '100%', display: 'block'}}
						/>
						<svg
							aria-label="Pause"
							role="img"
							viewBox="-1 -1 16 16"
							style={{
								position: 'absolute',
								left: 1072 * PANE_SCALE,
								top: 1308 * PANE_SCALE,
								width: 32 * PANE_SCALE,
								height: 32 * PANE_SCALE,
								background: '#1f2428',
								fill: '#bcbdbf',
							}}
						>
							<rect x={1} y={1} width={5} height={12} rx={1} />
							<rect x={8} y={1} width={5} height={12} rx={1} />
						</svg>
						<Video
							name="AcmeForDogs"
							src="https://remotion.media/chatgpt-promo/graded/acme-for-dogs-63fde24967ff.mp4"
							muted
							style={{
								position: 'absolute',
								left: PREVIEW_LEFT,
								top: PREVIEW_TOP,
								width: PREVIEW_WIDTH,
								height: (PREVIEW_WIDTH * 1080) / 1920,
							}}
						/>
					</Sequence>
				</div>
			</Sequence>
		</div>
	);
};
