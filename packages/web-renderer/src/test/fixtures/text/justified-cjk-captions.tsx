import {AbsoluteFill, useCurrentFrame} from 'remotion';

const cases = [
	{text: '今天天气很好，我们一起去公园散步吧。', textAlign: 'justify'},
	{
		text: '今日はとても良い天気なので一緒に公園へ散歩に行きましょう。',
		textAlign: 'justify',
	},
	{
		text: '오늘은 날씨가 좋으니 함께 공원으로 산책하러 갑시다.',
		textAlign: 'left',
	},
	{text: 'Motion 2026 今天一起去公园散步吧。', textAlign: 'justify'},
	{text: '你好', textAlign: 'justify'},
	{text: 'abcdefgh中', textAlign: 'left'},
	{text: 'abcdefgh中', textAlign: 'left'},
	{text: '你好', textAlign: 'justify'},
	{text: '你好', textAlign: 'justify'},
	{text: '你好', textAlign: 'justify'},
	{text: 'カタカナ', textAlign: 'justify'},
] as const;

// The narrow wrapping examples leave the right side of each cell free.
const Annotation = ({frame}: {readonly frame: number}) => (
	<div
		style={{
			position: 'absolute',
			left: 108,
			top: 12,
			width: 180,
			height: 150,
			font: 'bold 30px/1.7 Arial',
			color: '#213345',
			textAlign: 'center',
			writingMode: frame === 7 ? 'vertical-rl' : 'horizontal-tb',
		}}
	>
		{frame === 5 ? (
			<>
				<ruby>
					東京<rp>(</rp>
					<rt style={{color: '#c03c1e'}}>とうきょう</rt>
					<rp>)</rp>
				</ruby>
				へ<br />
				<ruby style={{rubyPosition: 'under'}}>
					Title<rt style={{transform: 'translateX(12px)'}}>Note</rt>
				</ruby>
			</>
		) : frame === 6 ? (
			<>
				<span style={{textEmphasis: 'filled circle #c03c1e'}}>Tokyo</span>
				<br />
				<strong
					style={{
						textEmphasis: 'open triangle #1741ce',
						textEmphasisPosition: 'under right',
					}}
				>
					字幕
				</strong>
			</>
		) : (
			<>
				<ruby>
					東京<rt>とうきょう</rt>
				</ruby>
				へ<br />
				<span style={{textEmphasis: 'filled sesame #c03c1e'}}>字幕</span>
			</>
		)}
	</div>
);

const Caption = () => {
	const frame = useCurrentFrame();
	const {text, textAlign} = cases[frame];
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 12,
					top: 8,
					width: 270,
					font: 'bold 32px/1.2 Arial',
					color: '#213345',
					...(frame === 4 || frame === 7
						? {
								WebkitTextStroke: '12px red',
								paintOrder: 'stroke fill',
								fontSize: 48,
							}
						: {}),
					...(frame === 5
						? {overflowWrap: 'anywhere', width: 76, lineHeight: '24px'}
						: {}),
					...(frame === 6
						? {display: 'flex', overflowWrap: 'anywhere', width: 76}
						: {}),
					...(frame === 7 ? {width: 48, lineHeight: '24px', top: 30} : {}),
					...(frame >= 8
						? {
								left: 40,
								top: 50,
								width: 180,
								textShadow: '0 0 20px rgba(0,0,0,.5)',
								textAlignLast: frame > 8 ? 'justify' : 'auto',
							}
						: {}),
					textAlign,
					whiteSpace: textAlign === 'left' ? 'pre-wrap' : 'normal',
				}}
			>
				{text}
			</div>
			{frame >= 5 && frame <= 7 ? <Annotation frame={frame} /> : null}
		</AbsoluteFill>
	);
};

export const cjkCaptions = {
	id: 'cjk-captions',
	width: 300,
	height: 260,
	durationInFrames: cases.length,
	fps: 30,
	component: Caption,
} as const;

const BlurredCaption = () => {
	const frame = useCurrentFrame();
	if (frame >= 22) {
		const padding = frame % 2 ? 160 : 0;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{frame >= 26 ? (
					<svg width={0} height={0}>
						<defs>
							<filter
								id="shift-caption"
								filterUnits="userSpaceOnUse"
								x="0"
								y="0"
								width="160"
								height="60"
							>
								<feOffset dx="100" />
							</filter>
						</defs>
					</svg>
				) : null}
				<div
					style={{
						position: 'absolute',
						top: 100 - padding,
						left: 100 - padding,
						padding,
						filter: 'opacity(.5)',
						font: '32px/1 Arial',
						width: 50,
						boxSizing: 'content-box',
					}}
				>
					{frame < 24 ? (
						<span style={{filter: 'blur(20px)', transform: 'scale(.1)'}}>
							你
						</span>
					) : frame < 26 ? (
						<>
							<div
								style={{
									width: 20,
									height: 20,
									transformOrigin: 'top left',
									transform: 'scale(4)',
									outline: '20px solid black',
								}}
							/>
							你
						</>
					) : (
						<div style={{filter: 'url(#shift-caption)'}}>你</div>
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 18) {
		const extra = frame % 2 ? 240 : 0;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						top: 20,
						left: 20,
						width: 'max-content',
						paddingRight: extra,
						paddingBottom: extra,
						filter: 'opacity(.5)',
					}}
				>
					<div
						style={{
							font: '16px/1 Arial',
							transformOrigin: 'top left',
							transform: 'scale(4)',
							textShadow: frame < 20 ? '45px 0 black' : '0 40px 2px black',
						}}
					>
						你
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 14) {
		const padding = frame % 2 ? 75 : 0;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 80 - padding,
						top: 80 - padding,
						width: 'max-content',
						padding,
						filter: 'opacity(.5)',
						font: 'italic 64px/1 serif',
					}}
				>
					{frame < 16 ? (
						'你f'
					) : (
						<span
							style={{transform: 'scale(.1)', WebkitTextStroke: '40px red'}}
						>
							你
						</span>
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 10) {
		const outlined = frame < 12;
		const padding = frame % 2 ? 90 : 0;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						top: 80 - padding,
						left: 90 - padding,
						...(outlined
							? {}
							: {textDecoration: 'underline 4px', textUnderlineOffset: '60px'}),
					}}
				>
					<div
						style={{
							padding,
							filter: 'opacity(.5)',
							width: 100,
							boxSizing: 'content-box',
							font: '32px/1 Arial',
						}}
					>
						{outlined ? (
							<div
								style={{
									font: '20px/1 Arial',
									transform: 'scale(4)',
									transformOrigin: 'top left',
									WebkitTextStroke: '20px red',
								}}
							>
								你
							</div>
						) : (
							'你好'
						)}
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 6) {
		const padding = frame % 2 ? 40 : 0;
		const nested = frame < 8;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 60 - padding,
						top: 70 - padding,
						padding,
						width: 120,
						boxSizing: 'content-box',
						font: '32px/1 Arial',
						filter: nested ? 'blur(0px)' : 'opacity(.5)',
						...(nested
							? {}
							: {
									textDecorationLine: 'underline',
									textUnderlineOffset: '20px',
									textDecorationThickness: '4px',
								}),
					}}
				>
					{nested ? <div style={{filter: 'blur(10px)'}}>你好</div> : '你好'}
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 40,
					top: 50,
					width: 180,
					font: 'bold 32px/1.2 Arial',
					color: '#213345',
					textAlign: 'justify',
					...(frame >= 2 ? {left: 55, top: 65, fontSize: 48, width: 110} : {}),
					...(frame === 2 || frame === 3
						? {WebkitTextStroke: '20px red', paintOrder: 'stroke fill'}
						: {}),
					...(frame === 3
						? {left: 25, top: 35, padding: 30, boxSizing: 'content-box'}
						: {}),
					...(frame >= 4 ? {letterSpacing: '-18px'} : {}),
					filter: [
						'blur(10px)',
						'blur(10px) drop-shadow(0 0 transparent)',
						'blur(0px)',
						'blur(0px)',
						'opacity(.5)',
						'opacity(.5) drop-shadow(0 0 transparent)',
					][frame],
				}}
			>
				你好
			</div>
		</AbsoluteFill>
	);
};

export const blurredCaption = {
	...cjkCaptions,
	id: 'blurred-caption',
	durationInFrames: 28,
	component: BlurredCaption,
} as const;
