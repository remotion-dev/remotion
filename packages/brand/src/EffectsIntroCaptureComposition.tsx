import {MacOSCursor, resolveCursor} from '@remotion/mac-cursors';
import {Video} from '@remotion/media';
import {HtmlInCanvasMotionBlur} from '@remotion/motion-blur';
import {
	Easing,
	Interactive,
	interpolate,
	Sequence,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';

const EffectsIntroCaptureContent = ({
	introEdit,
}: {
	readonly introEdit: boolean;
}) => {
	const frame = useCurrentFrame();
	const recordedCursorFrame = introEdit
		? Math.min(177, Math.max(114, frame))
		: frame;
	const approach = introEdit
		? interpolate(frame, [80, 114], [1, 0], {
				easing: Easing.bezier(0.22, 0.1, 0.25, 1),
				extrapolateLeft: 'clamp',
				extrapolateRight: 'clamp',
			})
		: 0;
	const cursor = interpolate(
		recordedCursorFrame,
		[4, 32, 33, 69, 70, 90, 91, 133, 142, 143, 147, 148, 181],
		[
			'auto',
			'ns-resize',
			'auto',
			'ns-resize',
			'auto',
			'ns-resize',
			'auto',
			'default',
			'auto',
			'default',
			'auto',
			'default',
			'auto',
		],
		{
			easing: Easing.step1,
			extrapolateLeft: 'clamp',
			extrapolateRight: 'clamp',
		},
	);
	const hotspot = resolveCursor(cursor)?.hotspot;
	const cursorDensity =
		3.7434121673081022 *
		interpolate(
			recordedCursorFrame,
			[0, 120, 123, 172, 176, 280, 284],
			[1, 0.9, 1, 0.9, 1, 0.9, 1],
			{
				easing: Easing.step1,
				extrapolateLeft: 'clamp',
				extrapolateRight: 'clamp',
			},
		);
	const hotspotX = (hotspot?.x ?? 0) * cursorDensity;
	const hotspotY = (hotspot?.y ?? 0) * cursorDensity;

	return (
		<>
			<Video
				src="https://remotion.media/effects-promo-2026-11-27/intro-range-input-capture-22ca8e28d9e9.mp4"
				muted
				freeze={introEdit && frame > 177 ? 177 : null}
				durationInFrames={287}
				style={{
					position: 'absolute',
					width: 1616,
					height: 1440,
				}}
			/>
			{introEdit ? (
				<svg
					width={420}
					height={340}
					viewBox="0 0 420 340"
					role="img"
					aria-label="Any HTML"
					style={{
						position: 'absolute',
						left: 452,
						top: -252,
						color: 'white',
						pointerEvents: 'none',
					}}
				>
					<path
						d="M 210 236 Q 210 293 151 332 M 158 321 L 151 332 L 164 330"
						fill="none"
						stroke="currentColor"
						strokeWidth={5}
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
					<text
						textAnchor="middle"
						dominantBaseline="central"
						fill="currentColor"
						fontFamily="Effects GT Planar, sans-serif"
						fontWeight={900}
						fontSize={104}
					>
						<tspan x={210} y={50}>
							Any
						</tspan>
						<tspan x={210} y={170}>
							HTML
						</tspan>
					</text>
				</svg>
			) : null}
			<MacOSCursor
				cursor={cursor}
				style={{
					position: 'absolute',
					left: -155 * approach,
					top: 205 * approach,
					opacity: introEdit
						? interpolate(frame, [80, 88], [0, 1], {
								easing: Easing.inOut(Easing.quad),
								extrapolateLeft: 'clamp',
								extrapolateRight: 'clamp',
							})
						: 1,
					width: 32 * cursorDensity,
					height: 32 * cursorDensity,
					marginLeft: -hotspotX,
					marginTop: -hotspotY,
					transformOrigin: `${hotspotX}px ${hotspotY}px`,
					translate: interpolate(
						recordedCursorFrame,
						[
							4, 5, 6, 7, 8, 9, 10, 11, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
							27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 67, 68, 69,
							70, 71, 72, 73, 74, 75, 76, 77, 78, 80, 81, 82, 83, 84, 85, 86,
							87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 106, 107, 108,
							109, 110, 111, 112, 113, 114, 130, 131, 132, 133, 134, 135, 136,
							137, 138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149,
							150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 180, 181,
							182, 184, 185, 186, 245, 246, 247, 248, 249, 250, 251, 252, 253,
							254, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266,
							267, 268, 269, 270, 271, 272, 273, 274, 275, 276, 277,
						],
						[
							'712.3303918681519px 3482.6162454177115px',
							'721.177127654173px 3383.9861084314102px',
							'614.0219543649786px 2738.393736608548px',
							'642.59471754826px 1716.2959878956506px',
							'859.0692242858738px 980.4815337591518px',
							'957.3630390852686px 611.0681682017121px',
							'970.0994140763833px 564.6703291123815px',
							'970.2895092255044px 564.2316479990251px',
							'970.2895092255044px 564.2316479990251px',
							'957.9771926439676px 557.6660540024574px',
							'835.0294992739421px 493.4285163032992px',
							'731.0474527046924px 436.7947845689856px',
							'681.0670511896178px 406.905978045635px',
							'645.2999177472913px 382.9832346639317px',
							'616.8148907866811px 365.1874041654396px',
							'578.0793484773094px 342.99013982960486px',
							'543.628258375052px 318.7164515572164px',
							'498.03466799354163px 290.04132944748517px',
							'474.66758735542305px 275.76957055962305px',
							'460.33733765244676px 265.13886491261917px',
							'439.39762584156705px 245.54444184936582px',
							'433.9287346283904px 237.70667262406448px',
							'428.8400337134559px 228.07031083400184px',
							'418.15083725133786px 213.5499659819044px',
							'407.2130548249845px 200.03858769052673px',
							'399.12669963544784px 188.1503295185678px',
							'397.73754277648584px 183.7635183850036px',
							'396.65546269687337px 178.7917991002975px',
							'395.8658366928318px 175.80876752947387px',
							'395.85121398905324px 175.67716319546696px',
							'395.85121398905324px 175.384709119896px',
							'395.85121398905324px 175.384709119896px',
							'396.07055454573145px 179.94699269880275px',
							'411.5121297358774px 212.86269890431268px',
							'442.93632015597547px 269.30633548950516px',
							'467.06378139057847px 307.5593285741848px',
							'481.35016298221916px 327.18299704499526px',
							'494.1304060846695px 345.3005270266153px',
							'498.75118047869046px 353.6354681803873px',
							'501.31015363993623px 358.4609604273079px',
							'502.33374290443453px 360.52276166008306px',
							'502.33374290443453px 362.3359769286229px',
							'502.33374290443453px 362.3359769286229px',
							'502.33374290443453px 362.3359769286229px',
							'501.07619037947944px 360.17181676939794px',
							'498.7073123673548px 357.39350305147394px',
							'495.4610721285173px 354.0449038861866px',
							'485.10819785330585px 344.3939193923454px',
							'466.94679976035013px 325.4867634066838px',
							'448.5660611107162px 303.2310082557348px',
							'428.63531586055626px 277.68514475461274px',
							'414.46591589914397px 255.29778526965686px',
							'404.52247732973177px 234.10948749454187px',
							'397.8837698142713px 217.4542278907765px',
							'393.3653543467002px 201.676330513724px',
							'390.821003889233px 191.9961006123257px',
							'389.4172243264925px 181.58473552200005px',
							'388.5691075073367px 174.06866577982674px',
							'387.48702742772423px 163.1308833534734px',
							'386.7705149425754px 152.07611929689165px',
							'385.5129624176203px 141.9718309859155px',
							'384.67946830224315px 137.68737877880113px',
							'384.3723915228937px 137.38030199945163px',
							'384.3723915228937px 137.38030199945163px',
							'382.9686119601531px 139.70531190024064px',
							'377.4119845243051px 150.16054510190196px',
							'374.5459345837099px 159.69454796551477px',
							'373.7563085796683px 163.78890502350802px',
							'373.4638545040974px 167.06439066990262px',
							'373.4638545040974px 168.04411182306526px',
							'373.4638545040974px 168.05873452684384px',
							'373.4638545040974px 168.58515186287153px',
							'373.4638545040974px 168.58515186287153px',
							'373.6247042456614px 168.7021334930999px',
							'389.5634513642779px 180.25406947815225px',
							'394.9007382434477px 184.33380383236695px',
							'405.78002985468686px 195.41781329650578px',
							'419.0866902931649px 212.7749626816414px',
							'436.51695319719323px 247.86945175015484px',
							'449.3410644109792px 285.49366857235697px',
							'470.9680432994506px 335.2693522345319px',
							'486.13178711780415px 376.5346222975923px',
							'507.2177259664693px 431.7353290616083px',
							'524.0630807193558px 483.00252850919503px',
							'536.1268113366573px 515.7720076769194px',
							'542.3707058500969px 538.6419163865673px',
							'543.3504270032596px 561.4533342811011px',
							'544.6810930471074px 585.9463631101678px',
							'547.9273332859449px 612.1941163926601px',
							'550.0622480376128px 649.4235202128416px',
							'554.4636818749556px 692.8237050275699px',
							'564.2755161103607px 734.6007697228794px',
							'567.1123206433989px 764.2702356895518px',
							'569.8467662499872px 799.3647247580653px',
							'570.0368613991084px 815.4058308031316px',
							'570.0368613991084px 815.4058308031316px',
							'571.6746042223057px 880.9886572499162px',
							'571.6746042223057px 902.6448815459447px',
							'571.6746042223057px 918.817591925018px',
							'572.2302669658905px 926.9770606334473px',
							'572.5665891527971px 931.5393442123541px',
							'572.6250799679112px 933.5865227413507px',
							'572.9321567472607px 934.3469033378352px',
							'572.9321567472607px 934.3469033378352px',
							'572.9321567472607px 934.3030352264996px',
							'572.9321567472607px 933.7912405942504px',
							'572.9321567472607px 933.7912405942504px',
							'572.7859297094752px 933.7912405942504px',
							'572.3618712998974px 933.7912405942504px',
							'572.3618712998974px 933.7912405942504px',
							'533.3046295073976px 1374.16858758898px',
							'461.9458350680869px 2163.9700640758756px',
							'449.26795089208645px 2431.5655432232907px',
							'449.4580460412076px 2602.2709871340517px',
							'450.6132396397128px 2661.0250109162544px',
							'450.6132396397128px 2689.597774099536px',
							'450.6132396397128px 2689.597774099536px',
							'449.6920093016643px 2824.345989418849px',
							'453.3915533576368px 2910.5029600820494px',
							'479.6539293439077px 3111.9160819277595px',
							'499.5700518902891px 3209.698102094905px',
							'510.361607278857px 3213.0174558526355px',
							'535.7319983346365px 3210.385369172497px',
							'565.9425043411152px 3198.9942829290085px',
							'595.6119703077876px 3195.8942697279567px',
							'621.5234014033733px 3201.948069092275px',
							'631.3498583425571px 3243.520415934685px',
							'653.0791961574783px 3319.2513988037813px',
							'660.6245113072088px 3359.288361749444px',
							'662.7740487626552px 3374.715314235811px',
							'662.7740487626552px 3394.3682281141787px',
							'662.715557947541px 3419.753241873737px',
							'661.4726281263645px 3428.058937619952px',
							'661.2679102734648px 3451.7477177411984px',
							'660.5660204920946px 3465.4345684779187px',
							'660.6683794185444px 3480.01340414513px',
							'661.2679102734648px 3498.2332930532px',
							'663.0518801344476px 3512.6805243864046px',
							'665.04056784833px 3520.5767844268203px',
							'667.6726545284686px 3530.7395635529106px',
							'672.4981467753892px 3542.5693309097555px',
							'675.0571199366349px 3546.868405820648px',
						],
						{
							extrapolateLeft: 'clamp',
							extrapolateRight: 'clamp',
						},
					),
				}}
			/>
		</>
	);
};

export const EffectsIntroCaptureComposition = Interactive.create({
	Component: EffectsIntroCaptureContent,
	layout: 'absolute-fill',
	schema: {
		introEdit: {
			type: 'boolean',
			default: false,
			description: 'Edit the cursor entrance and hold on Add effect',
		},
	},
});

const zoomStartFrame = 3;
const zoomEndFrame = 33;

const RangeInputIntroCamera = () => {
	const frame = useCurrentFrame();
	const {width} = useVideoConfig();
	const pullback = Easing.inOut(Easing.sin);

	return (
		<div
			style={{
				position: 'absolute',
				left: '50%',
				top: '50%',
				width: 1616,
				height: 1440,
				scale: width / 1060,
				transformOrigin: 'top left',
			}}
		>
			<EffectsIntroCaptureComposition
				name="Recorded slider and cursor"
				introEdit
				trimBefore={69}
				durationInFrames={125}
				width={1616}
				height={1440}
				style={{
					overflow: 'visible',
					// Zoom around the center of the two-line label in capture coordinates.
					transformOrigin: '662px -142px',
					scale: interpolate(frame, [zoomStartFrame, zoomEndFrame], [3, 1], {
						easing: pullback,
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					}),
					translate: interpolate(
						frame,
						[zoomStartFrame, zoomEndFrame, 58, 91],
						['-662px 142px', '-603px -162px', '-603px -162px', '-603px -924px'],
						{
							easing: [
								pullback,
								Easing.linear,
								Easing.bezier(0.42, 0, 0.35, 1),
							],
							extrapolateLeft: 'clamp',
							extrapolateRight: 'clamp',
						},
					),
				}}
			/>
		</div>
	);
};

export const EffectsRangeInputIntro = () => {
	const frame = useCurrentFrame();
	const {width, height} = useVideoConfig();

	return (
		<HtmlInCanvasMotionBlur
			name="Opening zoom motion blur"
			width={width}
			height={height}
			shutterAngle={240}
			samples={8}
			disabled={frame <= zoomStartFrame || frame >= zoomEndFrame}
		>
			<div style={{position: 'absolute', inset: 0, perspective: 1400}}>
				<Sequence name="Screen tilt" style={{rotate: '0.88 -0.06 -0.46 18deg'}}>
					<RangeInputIntroCamera />
				</Sequence>
			</div>
		</HtmlInCanvasMotionBlur>
	);
};
