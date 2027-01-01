import {colorCorrection} from '@remotion/effects/color-correction';
import {loadFont} from '@remotion/fonts';
import {Audio, Video} from '@remotion/media';
import {TransitionSeries} from '@remotion/transitions';
import {
	Easing,
	Freeze,
	interpolate,
	Marker,
	Sequence,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {z} from 'zod';
import {CodeBRoll} from '../announcements/whats-new-in-remotion/CodeBRoll';
import {BasicCaptions} from '../basic-captions';
import {ChatGPTPrompt} from '../ChatGPTPrompt';
import {EXPLORE_CAMERA_ANGLE} from '../HomepageAssets/ExploreRemotion/camera-angle';
import {markerTakes} from './marker-takes';
import {MarkerColorPicker} from './MarkerColorPicker';
import {MarkerListCapture} from './MarkerListCapture';
import {MarkerNavigation} from './MarkerNavigation';
import {StudioAddMarkerComposition} from './StudioAddMarkerComposition';
import {StudioDrawRangeMarkerComposition} from './StudioDrawRangeMarkerComposition';
import {StudioSelectMarkersComposition} from './StudioSelectMarkersComposition';

loadFont({
	family: 'Markers GT Planar',
	url: 'https://remotion.media/agentically-programmatically/gt-planar-medium-99485baca015.woff2',
	weight: '500',
});

export const markersShortSchema = z.object({
	format: z.enum(['portrait', 'landscape']).describe('Video format'),
});

const oneMarker = `const MasterComp = () => (
  <>
    <Marker from={8} color="#ffd60a">
      Fix the flicker
    </Marker>
  </>
);`;

const twoMarkers = `const MasterComp = () => (
  <>
    <Marker from={8} color="#ffd60a">
      Fix the flicker
    </Marker>
    <Marker from={54}>
      Lower the volume
    </Marker>
  </>
);`;

const Presenter = ({take}: {readonly take: keyof typeof markerTakes}) => {
	const {width, height} = useVideoConfig();
	const portrait = height > width;
	const panelWidth = portrait ? width : width / 2;
	const panelHeight = portrait ? height / 2 : height;
	const left = [1073, 1094, 1075][take - 1] - panelWidth / 2;
	const top = portrait ? 66 : 0;

	return (
		<>
			<Video
				name={`marker${take}.mov`}
				src={markerTakes[take].video}
				muted
				objectFit="cover"
				effects={[
					colorCorrection(
						take === 3
							? {
									exposure: -0.47,
									temperature: 0.06,
									tint: -0.32,
									contrast: 1.1,
									shadows: 0,
									highlights: 0.23,
									saturation: 1.06,
								}
							: {
									exposure: 0.04,
									temperature: 0.04,
									tint: -0.29,
									contrast: 1.03,
									shadows: 0.05,
									highlights: -0.16,
									saturation: 1,
								},
					),
				]}
				cropLeft={left / 2208}
				cropRight={1 - (left + panelWidth) / 2208}
				cropTop={top / 1242}
				cropBottom={1 - (top + panelHeight) / 1242}
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					width: 2208,
					height: 1242,
					translate: `${width - panelWidth - left}px ${height - panelHeight - top}px`,
				}}
			/>
			<Audio name={`marker${take} – Auphonic`} src={markerTakes[take].audio} />
		</>
	);
};

const alertFrame = 69;

const TimelinePlayback = () => {
	const frame = useCurrentFrame();
	const {height} = useVideoConfig();
	const zoom = interpolate(frame - alertFrame, [0, 8, 16], [0, 1.06, 1], {
		easing: Easing.bezier(0.26, 0.32, 0.28, 1),
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});
	const scale = interpolate(zoom, [0, 1], [1.2, height / 480]);

	return (
		<Freeze frame={alertFrame} active={frame >= alertFrame}>
			<Video
				name="Timeline playback without cursor"
				src="https://remotion.media/agentically-programmatically/soundtrack-timeline-2026-11-04-e0792be009c6.mp4"
				trimBefore={142}
				muted
				style={{
					position: 'absolute',
					left: '50%',
					top: '50%',
					transformOrigin: '0 0',
					transform: `perspective(4200px) rotateY(-2deg) rotateX(7deg) scale(${scale}) translate(-705px, ${-755 + 32 * zoom}px)`,
				}}
			/>
		</Freeze>
	);
};

const SelectionCloseup = () => {
	const frame = useCurrentFrame();
	return (
		<div
			style={{
				position: 'absolute',
				inset: '-40%',
				scale: 1.16,
				translate: interpolate(
					frame,
					[100, 195],
					['140px -40px', '-234px -40px'],
					{
						easing: Easing.bezier(0.4, 0, 0.5, 1),
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					},
				),
			}}
		>
			<StudioSelectMarkersComposition />
		</div>
	);
};

const RangeCloseup = () => {
	const frame = useCurrentFrame();
	const {width} = useVideoConfig();
	return (
		<div
			style={{
				position: 'absolute',
				inset: '-40%',
				translate: interpolate(
					frame,
					[0, 24, 55, 144, 209, 269],
					[
						'100px 0px',
						'285px 0px',
						'285px 0px',
						'-145px 0px',
						'-285px 0px',
						'-10px 0px',
					],
					{
						easing: Easing.bezier(0.35, 0, 0.6, 1),
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					},
				),
				scale: interpolate(
					frame,
					[0, 24, 203, 269],
					[1.24, 1.55, 1.55, width / 955],
					{
						output: 'perceptual-scale',
						easing: Easing.bezier(0.35, 0, 0.6, 1),
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					},
				),
			}}
		>
			<StudioDrawRangeMarkerComposition />
		</div>
	);
};

export const MarkersShort = ({format}: z.infer<typeof markersShortSchema>) => {
	const portrait = format === 'portrait';
	const width = portrait ? 1080 : 960;
	const height = portrait ? 960 : 1080;
	const panel = {
		left: 0,
		top: 0,
		overflow: 'hidden',
		backgroundColor: '#1f2427',
	} as const;
	return (
		<>
			<div
				style={{
					position: 'absolute',
					inset: 0,
					backgroundColor: '#fff',
					fontFeatureSettings: '"ss03" 1',
				}}
			>
				<TransitionSeries name="Markers">
					<TransitionSeries.Sequence
						name="Set a marker"
						trimBefore={240}
						durationInFrames={310}
					>
						<Presenter take={1} />
						<Sequence
							name="Play the timeline"
							from={240}
							durationInFrames={138}
							width={width}
							height={height}
							style={panel}
						>
							<TimelinePlayback />
							<Audio
								name="Metal Gear Solid alert on “wrong”"
								src="https://remotion.media/studio-markers/short/metal-gear-solid-alert-d94b976a59bf.mp3"
								from={alertFrame}
								trimBefore={15}
								durationInFrames={63}
								volume={0.28}
							/>
						</Sequence>
						<Sequence
							name="Choose Add marker"
							from={378}
							trimBefore={50}
							durationInFrames={210}
							playbackRate={210 / 172}
							width={width}
							height={height}
							style={panel}
						>
							<div
								style={{
									position: 'absolute',
									inset: '-25%',
									translate: portrait ? '8% 20px' : '9% 0px',
									scale: portrait ? 1.17 : 1.24,
								}}
							>
								<Freeze
									frame={210}
									active={(captureFrame) => captureFrame >= 159}
								>
									<StudioAddMarkerComposition />
								</Freeze>
							</div>
						</Sequence>
						<BasicCaptions
							name="Captions"
							width={portrait ? 1040 : 1200}
							combineTokensWithinMilliseconds={10000}
							style={{
								position: 'absolute',
								left: portrait ? 20 : 360,
								top: 860,
								height: 200,
								fontSize: portrait ? 80 : 64,
								backgroundColor: '#fff',
								color: '#000',
								fontFamily: 'Markers GT Planar',
								fontWeight: 500,
								paddingInline: portrait ? 40 : 32,
								whiteSpace: 'nowrap',
							}}
							captions={[
								{
									text: 'Whenever',
									startMs: 3999,
									endMs: 4450,
									timestampMs: 4224,
									confidence: null,
								},
								{
									text: ' something',
									startMs: 4450,
									endMs: 4850,
									timestampMs: 4650,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' feels',
									startMs: 4850,
									endMs: 5150,
									timestampMs: 5000,
									confidence: null,
								},
								{
									text: ' wrong',
									startMs: 5150,
									endMs: 5490,
									timestampMs: 5320,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' in',
									startMs: 5490,
									endMs: 5590,
									timestampMs: 5540,
									confidence: null,
								},
								{
									text: ' your',
									startMs: 5590,
									endMs: 5790,
									timestampMs: 5690,
									confidence: null,
								},
								{
									text: ' video,',
									startMs: 5790,
									endMs: 6290,
									timestampMs: 6040,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' you',
									startMs: 6290,
									endMs: 6410,
									timestampMs: 6350,
									confidence: null,
								},
								{
									text: ' can',
									startMs: 6410,
									endMs: 6590,
									timestampMs: 6500,
									confidence: null,
								},
								{
									text: ' now',
									startMs: 6590,
									endMs: 6890,
									timestampMs: 6740,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' set',
									startMs: 6890,
									endMs: 7250,
									timestampMs: 7070,
									confidence: null,
								},
								{
									text: ' a',
									startMs: 7250,
									endMs: 7390,
									timestampMs: 7320,
									confidence: null,
								},
								{
									text: ' marker',
									startMs: 7390,
									endMs: 8090,
									timestampMs: 7740,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' at',
									startMs: 8090,
									endMs: 8290,
									timestampMs: 8190,
									confidence: null,
								},
								{
									text: ' that',
									startMs: 8290,
									endMs: 8570,
									timestampMs: 8430,
									confidence: null,
								},
								{
									text: ' time.',
									startMs: 8570,
									endMs: 9167,
									timestampMs: 8868,
									confidence: null,
									pageBreakAfter: true,
								},
							]}
						/>
					</TransitionSeries.Sequence>
					<TransitionSeries.Sequence
						name="Comments and sidebar"
						trimBefore={576}
						durationInFrames={406}
					>
						<Presenter take={1} />
						<Sequence
							name="Add a comment"
							from={576}
							trimBefore={43}
							durationInFrames={372}
							playbackRate={372 / 110}
							width={width}
							height={height}
							style={panel}
						>
							<MarkerListCapture />
						</Sequence>
						<Sequence
							name="Navigate markers with the down arrow"
							from={686}
							trimBefore={99}
							durationInFrames={111}
							playbackRate={3 / 8}
							style={panel}
						>
							<MarkerNavigation />
						</Sequence>
						<BasicCaptions
							name="Captions"
							width={portrait ? 1040 : 1200}
							combineTokensWithinMilliseconds={10000}
							style={{
								position: 'absolute',
								left: portrait ? 20 : 360,
								top: 860,
								height: 200,
								fontSize: portrait ? 80 : 64,
								backgroundColor: '#fff',
								color: '#000',
								fontFamily: 'Markers GT Planar',
								fontWeight: 500,
								paddingInline: portrait ? 40 : 32,
								whiteSpace: 'nowrap',
							}}
							captions={[
								{
									text: 'You',
									startMs: 9599,
									endMs: 9790,
									timestampMs: 9694,
									confidence: null,
								},
								{
									text: ' can',
									startMs: 9790,
									endMs: 10030,
									timestampMs: 9910,
									confidence: null,
								},
								{
									text: ' also',
									startMs: 10030,
									endMs: 10370,
									timestampMs: 10200,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' add',
									startMs: 10370,
									endMs: 10530,
									timestampMs: 10450,
									confidence: null,
								},
								{
									text: ' a',
									startMs: 10530,
									endMs: 10630,
									timestampMs: 10580,
									confidence: null,
								},
								{
									text: ' comment',
									startMs: 10630,
									endMs: 10990,
									timestampMs: 10810,
									confidence: null,
								},
								{
									text: ' to',
									startMs: 10990,
									endMs: 11210,
									timestampMs: 11100,
									confidence: null,
								},
								{
									text: ' it',
									startMs: 11210,
									endMs: 11430,
									timestampMs: 11320,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' and',
									startMs: 11430,
									endMs: 11610,
									timestampMs: 11520,
									confidence: null,
								},
								{
									text: ' see',
									startMs: 11610,
									endMs: 11930,
									timestampMs: 11770,
									confidence: null,
								},
								{
									text: ' a',
									startMs: 11930,
									endMs: 12070,
									timestampMs: 12000,
									confidence: null,
								},
								{
									text: ' list',
									startMs: 12070,
									endMs: 12350,
									timestampMs: 12210,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' of',
									startMs: 12350,
									endMs: 12570,
									timestampMs: 12460,
									confidence: null,
								},
								{
									text: ' all',
									startMs: 12570,
									endMs: 12710,
									timestampMs: 12640,
									confidence: null,
								},
								{
									text: ' of',
									startMs: 12710,
									endMs: 12810,
									timestampMs: 12760,
									confidence: null,
								},
								{
									text: ' your',
									startMs: 12810,
									endMs: 13010,
									timestampMs: 12910,
									confidence: null,
								},
								{
									text: ' markers',
									startMs: 13010,
									endMs: 13910,
									timestampMs: 13460,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' in',
									startMs: 13910,
									endMs: 14010,
									timestampMs: 13960,
									confidence: null,
								},
								{
									text: ' the',
									startMs: 14010,
									endMs: 14150,
									timestampMs: 14080,
									confidence: null,
								},
								{
									text: ' sidebar',
									startMs: 14150,
									endMs: 14790,
									timestampMs: 14470,
									confidence: null,
								},
								{
									text: ' of',
									startMs: 14790,
									endMs: 14910,
									timestampMs: 14850,
									confidence: null,
								},
								{
									text: ' the',
									startMs: 14910,
									endMs: 15050,
									timestampMs: 14980,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' Remotion',
									startMs: 15050,
									endMs: 15650,
									timestampMs: 15350,
									confidence: null,
								},
								{
									text: ' Studio.',
									startMs: 15650,
									endMs: 16367,
									timestampMs: 16008,
									confidence: null,
									pageBreakAfter: true,
								},
							]}
						/>
					</TransitionSeries.Sequence>
					<TransitionSeries.Sequence
						name="Ask an agent"
						trimBefore={130}
						durationInFrames={298}
					>
						<Presenter take={2} />
						<Sequence
							name="Resolve the notes"
							from={130}
							durationInFrames={298}
							width={width}
							height={height}
							style={{...panel, backgroundColor: '#0d0d0d'}}
						>
							<ChatGPTPrompt
								theme="dark"
								pluginName="Remotion"
								isInitialPrompt={false}
								showTools
								showCaret
								name="Ask an agent to work through the markers"
								prompt="Fix and delete my markers as I add them."
								heading=""
								projectName="markers"
								typingStartFrame={6}
								typingDurationInFrames={84}
								style={{
									position: 'absolute',
									left: '50%',
									top: '46%',
									width: 880,
									height: 622,
									translate: '-50% -50%',
									rotate: EXPLORE_CAMERA_ANGLE,
									scale: portrait ? 1.12 : 1,
								}}
							/>
						</Sequence>
						<BasicCaptions
							name="Captions"
							width={portrait ? 1040 : 1200}
							combineTokensWithinMilliseconds={10000}
							style={{
								position: 'absolute',
								left: portrait ? 20 : 360,
								top: 860,
								height: 200,
								fontSize: portrait ? 80 : 64,
								backgroundColor: '#fff',
								color: '#000',
								fontFamily: 'Markers GT Planar',
								fontWeight: 500,
								paddingInline: portrait ? 40 : 32,
								whiteSpace: 'nowrap',
							}}
							captions={[
								{
									text: 'Of',
									startMs: 2166,
									endMs: 2450,
									timestampMs: 2308,
									confidence: null,
								},
								{
									text: ' course,',
									startMs: 2450,
									endMs: 2790,
									timestampMs: 2620,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' your',
									startMs: 2790,
									endMs: 2930,
									timestampMs: 2860,
									confidence: null,
								},
								{
									text: ' agent',
									startMs: 2930,
									endMs: 3290,
									timestampMs: 3110,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' can',
									startMs: 3290,
									endMs: 3590,
									timestampMs: 3440,
									confidence: null,
								},
								{
									text: ' also',
									startMs: 3590,
									endMs: 3970,
									timestampMs: 3780,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' read',
									startMs: 3970,
									endMs: 4290,
									timestampMs: 4130,
									confidence: null,
								},
								{
									text: ' markers',
									startMs: 4290,
									endMs: 5030,
									timestampMs: 4660,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' and',
									startMs: 5030,
									endMs: 5210,
									timestampMs: 5120,
									confidence: null,
								},
								{
									text: ' process',
									startMs: 5210,
									endMs: 5670,
									timestampMs: 5440,
									confidence: null,
								},
								{
									text: ' them',
									startMs: 5670,
									endMs: 6110,
									timestampMs: 5890,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' as',
									startMs: 6110,
									endMs: 6230,
									timestampMs: 6170,
									confidence: null,
								},
								{
									text: ' you',
									startMs: 6230,
									endMs: 6530,
									timestampMs: 6380,
									confidence: null,
								},
								{
									text: ' add',
									startMs: 6530,
									endMs: 6690,
									timestampMs: 6610,
									confidence: null,
								},
								{
									text: ' them.',
									startMs: 6690,
									endMs: 7133,
									timestampMs: 6912,
									confidence: null,
									pageBreakAfter: true,
								},
							]}
						/>
					</TransitionSeries.Sequence>
					<TransitionSeries.Sequence
						name="Programmatic markers"
						trimBefore={458}
						durationInFrames={464}
					>
						<Presenter take={2} />
						<Sequence
							name="Select and move two markers"
							from={458}
							trimBefore={38}
							durationInFrames={194}
							playbackRate={194 / 128}
							width={width}
							height={height}
							style={panel}
						>
							<SelectionCloseup />
						</Sequence>
						<Sequence
							name="A marker in JSX"
							from={586}
							durationInFrames={336}
							width={width}
							height={height}
							style={{...panel, backgroundColor: '#24292e'}}
						>
							<CodeBRoll
								name="Add a second marker in code"
								width={1000}
								height={1150}
								trimBefore={14}
								durationInFrames={99}
								playbackRate={99 / 336}
								previousCode={oneMarker}
								code={twoMarkers}
								style={{
									left: '58%',
									top: portrait ? '40%' : '39%',
									translate: '-50% -50%',
									rotate: EXPLORE_CAMERA_ANGLE,
									scale: portrait ? 1.22 : 1.09,
								}}
							/>
						</Sequence>
						<BasicCaptions
							name="Captions"
							width={portrait ? 1040 : 1200}
							combineTokensWithinMilliseconds={10000}
							style={{
								position: 'absolute',
								left: portrait ? 20 : 360,
								top: 860,
								height: 200,
								fontSize: portrait ? 80 : 64,
								backgroundColor: '#fff',
								color: '#000',
								fontFamily: 'Markers GT Planar',
								fontWeight: 500,
								paddingInline: portrait ? 40 : 32,
								whiteSpace: 'nowrap',
							}}
							captions={[
								{
									text: 'And',
									startMs: 7632,
									endMs: 7890,
									timestampMs: 7761,
									confidence: null,
								},
								{
									text: ' like',
									startMs: 7890,
									endMs: 8130,
									timestampMs: 8010,
									confidence: null,
								},
								{
									text: ' many',
									startMs: 8130,
									endMs: 8350,
									timestampMs: 8240,
									confidence: null,
								},
								{
									text: ' things',
									startMs: 8350,
									endMs: 8630,
									timestampMs: 8490,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' in',
									startMs: 8630,
									endMs: 8750,
									timestampMs: 8690,
									confidence: null,
								},
								{
									text: ' Remotion,',
									startMs: 8750,
									endMs: 9810,
									timestampMs: 9280,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' markers',
									startMs: 9810,
									endMs: 10430,
									timestampMs: 10120,
									confidence: null,
								},
								{
									text: ' are',
									startMs: 10430,
									endMs: 10610,
									timestampMs: 10520,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' powered',
									startMs: 10610,
									endMs: 11030,
									timestampMs: 10820,
									confidence: null,
								},
								{
									text: ' by',
									startMs: 11030,
									endMs: 11330,
									timestampMs: 11180,
									confidence: null,
								},
								{
									text: ' code,',
									startMs: 11330,
									endMs: 12150,
									timestampMs: 11740,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' so',
									startMs: 12150,
									endMs: 12330,
									timestampMs: 12240,
									confidence: null,
								},
								{
									text: ' they',
									startMs: 12330,
									endMs: 12530,
									timestampMs: 12430,
									confidence: null,
								},
								{
									text: ' can',
									startMs: 12530,
									endMs: 12750,
									timestampMs: 12640,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' be',
									startMs: 12750,
									endMs: 12970,
									timestampMs: 12860,
									confidence: null,
								},
								{
									text: ' added',
									startMs: 12970,
									endMs: 13430,
									timestampMs: 13200,
									confidence: null,
									pageBreakAfter: false,
								},
								{
									text: ' ',
									startMs: 13430,
									endMs: 13430,
									timestampMs: 13430,
									confidence: null,
									pageBreakAfter: false,
								},
								{
									text: ' ',
									startMs: 13430,
									endMs: 13430,
									timestampMs: 13430,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' programmatically',
									startMs: 13430,
									endMs: 14630,
									timestampMs: 14030,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' as',
									startMs: 14630,
									endMs: 14790,
									timestampMs: 14710,
									confidence: null,
								},
								{
									text: ' well.',
									startMs: 14790,
									endMs: 15367,
									timestampMs: 15078,
									confidence: null,
									pageBreakAfter: true,
								},
							]}
						/>
					</TransitionSeries.Sequence>
					<TransitionSeries.Sequence
						name="Draw a range"
						trimBefore={446}
						durationInFrames={450}
					>
						<Presenter take={3} />
						<Sequence
							name="Right-click and drag along the ruler"
							from={446}
							durationInFrames={282}
							playbackRate={(frame) => (frame < 120 ? 0.2 : 258 / 330)}
							width={width}
							height={height}
							style={panel}
						>
							<RangeCloseup />
						</Sequence>
						<BasicCaptions
							name="Captions"
							width={portrait ? 1040 : 1200}
							combineTokensWithinMilliseconds={10000}
							style={{
								position: 'absolute',
								left: portrait ? 20 : 360,
								top: 860,
								height: 200,
								fontSize: portrait ? 80 : 64,
								backgroundColor: '#fff',
								color: '#000',
								fontFamily: 'Markers GT Planar',
								fontWeight: 500,
								paddingInline: portrait ? 40 : 32,
								whiteSpace: 'nowrap',
							}}
							captions={[
								{
									text: 'My',
									startMs: 7432,
									endMs: 7770,
									timestampMs: 7601,
									confidence: null,
								},
								{
									text: ' favorite',
									startMs: 7770,
									endMs: 8250,
									timestampMs: 8010,
									confidence: null,
								},
								{
									text: ' thing?',
									startMs: 8250,
									endMs: 8870,
									timestampMs: 8560,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' You',
									startMs: 8870,
									endMs: 9010,
									timestampMs: 8940,
									confidence: null,
								},
								{
									text: ' can',
									startMs: 9010,
									endMs: 9330,
									timestampMs: 9170,
									confidence: null,
								},
								{
									text: ' right-click',
									startMs: 9330,
									endMs: 10230,
									timestampMs: 9780,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' and',
									startMs: 10230,
									endMs: 10530,
									timestampMs: 10380,
									confidence: null,
								},
								{
									text: ' drag',
									startMs: 10530,
									endMs: 11470,
									timestampMs: 11000,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' to',
									startMs: 11470,
									endMs: 11630,
									timestampMs: 11550,
									confidence: null,
								},
								{
									text: ' draw',
									startMs: 11630,
									endMs: 12090,
									timestampMs: 11860,
									confidence: null,
								},
								{
									text: ' a',
									startMs: 12090,
									endMs: 12290,
									timestampMs: 12190,
									confidence: null,
								},
								{
									text: ' marker',
									startMs: 12290,
									endMs: 13110,
									timestampMs: 12700,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' over',
									startMs: 13110,
									endMs: 13450,
									timestampMs: 13280,
									confidence: null,
								},
								{
									text: ' a',
									startMs: 13450,
									endMs: 13610,
									timestampMs: 13530,
									confidence: null,
								},
								{
									text: ' period',
									startMs: 13610,
									endMs: 14110,
									timestampMs: 13860,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' of',
									startMs: 14110,
									endMs: 14250,
									timestampMs: 14180,
									confidence: null,
								},
								{
									text: ' time.',
									startMs: 14250,
									endMs: 14933,
									timestampMs: 14592,
									confidence: null,
									pageBreakAfter: true,
								},
							]}
						/>
					</TransitionSeries.Sequence>
					<TransitionSeries.Sequence
						name="Markers guide"
						trimBefore={934}
						durationInFrames={402}
					>
						<Presenter take={3} />
						<Sequence
							name="Show the completed range"
							from={934}
							durationInFrames={67}
							freeze={281}
							width={width}
							height={height}
							style={panel}
						>
							<RangeCloseup />
						</Sequence>
						<Sequence
							name="Change the marker color"
							from={1001}
							trimBefore={141}
							durationInFrames={242}
							playbackRate={(frame) => {
								if (frame < 86) {
									return 128 / 86;
								}

								return frame < 114 ? 65 / 28 : 1;
							}}
							width={width}
							height={height}
							style={panel}
						>
							<MarkerColorPicker />
						</Sequence>
						<Sequence
							name="Markers guide URL"
							from={1164}
							durationInFrames={172}
							width={width}
							height={height}
							style={{
								...panel,
								alignItems: 'center',
								justifyContent: 'center',
								fontFamily: 'Markers GT Planar',
								fontWeight: 500,
								fontSize: portrait ? 94 : 84,
								letterSpacing: '-0.03em',
								backgroundColor: '#fff',
								color: '#000',
							}}
						>
							<div style={{whiteSpace: 'nowrap'}}>remotion.dev/markers</div>
						</Sequence>
						<BasicCaptions
							name="Captions"
							width={portrait ? 1040 : 1200}
							combineTokensWithinMilliseconds={10000}
							style={{
								position: 'absolute',
								left: portrait ? 20 : 360,
								top: 860,
								height: 200,
								fontSize: portrait ? 80 : 64,
								backgroundColor: '#fff',
								color: '#000',
								fontFamily: 'Markers GT Planar',
								fontWeight: 500,
								paddingInline: portrait ? 40 : 32,
								whiteSpace: 'nowrap',
							}}
							captions={[
								{
									text: 'Learn',
									startMs: 15566,
									endMs: 16130,
									timestampMs: 15848,
									confidence: null,
								},
								{
									text: ' this',
									startMs: 16130,
									endMs: 16670,
									timestampMs: 16400,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' and',
									startMs: 16670,
									endMs: 17090,
									timestampMs: 16880,
									confidence: null,
								},
								{
									text: ' all',
									startMs: 17090,
									endMs: 17310,
									timestampMs: 17200,
									confidence: null,
								},
								{
									text: ' things',
									startMs: 17310,
									endMs: 17870,
									timestampMs: 17590,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' markers',
									startMs: 17870,
									endMs: 18850,
									timestampMs: 18360,
									confidence: null,
									pageBreakAfter: true,
								},
								{
									text: ' on',
									startMs: 18850,
									endMs: 19150,
									timestampMs: 19000,
									confidence: null,
								},
								{
									text: ' the',
									startMs: 19150,
									endMs: 19400,
									timestampMs: 19275,
									confidence: null,
									pageBreakAfter: true,
								},
							]}
						/>
					</TransitionSeries.Sequence>
				</TransitionSeries>
			</div>
			<Marker from={2069} color={'#64d2ff'} />
		</>
	);
};
