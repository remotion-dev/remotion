import {
	AbsoluteFill,
	Img,
	Sequence,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {CaptionClickCaptureComposition} from './CaptionClickCaptureComposition';
import {CaptionEditCaptureComposition} from './CaptionEditCaptureComposition';
import {ComposePrompt, Conversation} from './remotion-in-chatgpt/ChatGptStage';
import {ChatGptWindow} from './remotion-in-chatgpt/ChatGptWindow';
import {ExportConversation} from './remotion-in-chatgpt/ExportConversation';
import {getSlideOffset} from './remotion-in-chatgpt/slide-up';
import {
	FONT,
	INK,
	MENTION_BLUE,
	RemotionMark,
} from './remotion-in-chatgpt/theme';
import {SpeakerResizeDragCaptureComposition} from './SpeakerResizeDragCaptureComposition';

const CAPTURE_ANGLE =
	'perspective(2400px) rotateY(-12deg) rotateX(5deg) rotateZ(-2deg)';
const EXPORT_START = 630;
const EXPORT_DURATION = 135;
const END_CARD_DURATION = 135;
export const PROMO_DURATION_IN_FRAMES =
	EXPORT_START + EXPORT_DURATION + END_CARD_DURATION;

// "Remotion in ChatGPT" promo · 1920x1080 · 30 fps · 900 frames (30.0 s) · muted
//
//   1) Compose "Remotion …" + attach video      0–150   0.0–5.0 s
//   2) "Creating Remotion project"              150–195   5.0–6.5 s
//   3) Studio opens and starts demo playback    195–270   6.5–9.0 s
//   4) Pull back to the ChatGPT split screen     270–420   9.0–14.0 s
//   5) Canvas Capture · click a caption          420–483  14.0–16.1 s
//   6) Canvas Capture · edit "Dogs." → "Dogs!"   483–556  16.1–18.53 s
//   7) Resize and drag the speaker video         556–630  18.53–21.0 s
//   8) Chat requests and receives the MP4       630–765  21.0–25.5 s
//   9) End frame "Try Remotion in ChatGPT"      765–900  25.5–30.0 s
export const RemotionInChatGPT: React.FC = () => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const endCardStart = EXPORT_START + EXPORT_DURATION;
	const closingSlideStyle = {
		translate: `0 ${getSlideOffset(frame - endCardStart, fps)}px`,
	};
	return (
		<AbsoluteFill style={{background: '#fff'}}>
			<Sequence name="1 · Compose and send" durationInFrames={150}>
				<ComposePrompt />
			</Sequence>
			<Sequence
				name="2–4 · Creating Remotion project, Studio, demo footage"
				from={150}
				durationInFrames={270}
			>
				<ChatGptWindow>
					<Conversation />
				</ChatGptWindow>
			</Sequence>

			<Sequence
				name="5 · Click the caption"
				from={420}
				durationInFrames={63}
				width={2560}
				height={1402}
				style={{
					left: -330,
					top: -135,
					transformOrigin: '1255px 660px',
					transform: `${CAPTURE_ANGLE} scale(1.05)`,
				}}
			>
				<Sequence
					name="Approach the caption"
					layout="none"
					trimBefore={32}
					durationInFrames={31}
				>
					<CaptionClickCaptureComposition />
				</Sequence>
				<Sequence
					name="Click and release"
					layout="none"
					from={31}
					trimBefore={75}
					durationInFrames={32}
				>
					<CaptionClickCaptureComposition />
				</Sequence>
			</Sequence>
			<Sequence
				name="6 · Edit the caption from Dogs. to Dogs!"
				from={483}
				trimBefore={91}
				durationInFrames={73}
				width={1648}
				height={1440}
				style={{
					left: -160,
					top: -380,
					transformOrigin: '1145px 917px',
					transform: `${CAPTURE_ANGLE} scale(2.15)`,
				}}
			>
				<CaptionEditCaptureComposition />
			</Sequence>
			<Sequence
				name="7 · Resize and drag Jonny’s speaker video"
				from={556}
				trimBefore={207}
				durationInFrames={74}
				width={1960}
				height={1440}
				style={{
					left: -60,
					top: -80,
					transformOrigin: '1090px 620px',
					transform: `${CAPTURE_ANGLE} scale(1.26)`,
				}}
			>
				<SpeakerResizeDragCaptureComposition />
			</Sequence>

			<Sequence
				name="8 · Export as MP4"
				from={EXPORT_START}
				durationInFrames={EXPORT_DURATION}
				style={closingSlideStyle}
			>
				<ExportConversation />
			</Sequence>
			<Sequence
				name="9 · End frame"
				from={endCardStart}
				durationInFrames={END_CARD_DURATION}
				style={closingSlideStyle}
			>
				<AbsoluteFill
					style={{
						background: '#fff',
						alignItems: 'center',
						justifyContent: 'center',
					}}
				>
					<div
						style={{
							fontFamily: FONT,
							fontSize: 116,
							fontWeight: 600,
							wordSpacing: '0.16em',
							color: INK,
							whiteSpace: 'nowrap',
						}}
					>
						Try{' '}
						<span style={{color: MENTION_BLUE}}>
							<RemotionMark style={{marginRight: '-0.08em'}} />
							Remotion
						</span>{' '}
						in{' '}
						<Img
							src="https://remotion.media/chatgpt-promo/promo/chatgpt-mark-9968b3b256d5.svg"
							alt=""
							style={{
								width: '1.02em',
								height: '1.02em',
								verticalAlign: '-0.155em',
								marginRight: '0.08em',
							}}
						/>
						ChatGPT
					</div>
				</AbsoluteFill>
			</Sequence>
		</AbsoluteFill>
	);
};
