import {loadFont} from '@remotion/fonts';
import type {CSSProperties} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const fontFamily = 'Vertical coverage Bangers';
const uppercaseFamily = 'Vertical uppercase subset';
const fontUrl = new URL(
	'../../../../example/public/bangers.woff2',
	import.meta.url,
).href;
export const verticalTextFontReady = Promise.all([
	loadFont({
		family: fontFamily,
		url: fontUrl,
		format: 'woff2',
	}),
	loadFont({
		family: uppercaseFamily,
		url: fontUrl,
		format: 'woff2',
		unicodeRange: 'U+0041-005A',
	}),
]);

const verticalTextCases = [
	{
		id: 'upright',
		writingMode: 'vertical-rl',
		textOrientation: 'upright',
		text: 'Motion',
		decorated: false,
	},
	{
		id: 'mixed-script',
		writingMode: 'vertical-rl',
		textOrientation: 'mixed',
		text: 'Fly 日 up',
		decorated: true,
	},
	{
		id: 'left-column',
		writingMode: 'vertical-lr',
		textOrientation: 'sideways',
		text: 'Go אב',
		decorated: true,
	},
	{
		id: 'sideways',
		writingMode: 'sideways-lr',
		textOrientation: 'mixed',
		text: 'Motion',
		decorated: false,
	},
] as const satisfies readonly {
	id: string;
	writingMode: CSSProperties['writingMode'];
	textOrientation: CSSProperties['textOrientation'];
	text: string;
	decorated: boolean;
}[];

const Caption = ({frame}: {readonly frame: number}) => {
	const entry = verticalTextCases[frame % verticalTextCases.length];
	if (frame >= 120) {
		const offset = [0.25, 0.5, 0.75, 0][Math.floor((frame - 120) / 8)];
		const row = Math.floor((frame - 120) / 4);
		const transform = [
			'translateX(-6px)',
			undefined,
			'translate(6.25px,3.25px)',
			undefined,
			'none',
			'translate(-6.5px,3.5px)',
			'translateX(0.25px)',
			'translateY(-0.5px)',
		][row];
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 60 + offset,
						top: 32 + offset,
						width: 116,
						height: 146,
						font: '25px/28px Arial',
						writingMode: entry.writingMode,
						textOrientation: entry.textOrientation,
						textAlign: 'center',
						opacity: row >= 6 ? 0.5 : 1,
						translate: row < 6 && row % 2 ? '15% 5%' : undefined,
						transform,
					}}
				>
					{entry.text}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 104) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 66,
						top: 40,
						width: 80,
						height: 140,
						writingMode: entry.writingMode,
						textOrientation: entry.textOrientation,
						font: '24px/28px Arial',
						overflow: 'clip',
						borderRadius: frame >= 112 ? '45% / 35%' : 0,
						border: frame >= 116 ? '6px solid transparent' : undefined,
						overflowClipMargin:
							frame >= 112 ? '0px' : frame < 108 ? '20px' : '8px',
						whiteSpace: 'nowrap',
						textShadow: '0 -16px red',
					}}
				>
					{entry.text}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 96) {
		const flex = frame < 100;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						top: 20,
						left: flex ? 20 : 110,
						width: flex ? 180 : 0,
						height: 200,
						writingMode: entry.writingMode,
						textOrientation: entry.textOrientation,
						font: '24px/28px Arial',
						display: flex ? 'flex' : 'block',
						alignItems: 'center',
						justifyContent: 'center',
						overflow: 'visible',
					}}
				>
					{entry.text}
					{flex ? <span style={{display: 'none'}}>Hidden</span> : null}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 88) {
		const upper = frame < 92;
		const letter = upper ? 'i' : 'I';
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					lang="tr"
					style={{
						position: 'absolute',
						left: 20,
						top: 20,
						width: 170,
						height: 190,
						writingMode: entry.writingMode,
						font: '36px/48px Arial',
						textTransform: upper ? 'uppercase' : 'lowercase',
					}}
				>
					{letter}
					<span lang="">{letter}</span>
					<span lang="tr">{letter}</span>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 80) {
		const hidden = frame < 84;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 10,
						top: 10,
						width: 200,
						height: 200,
						writingMode: entry.writingMode,
						...(hidden
							? {
									font: '20px/40px Arial',
									visibility: 'hidden',
									background: 'red',
								}
							: {
									columnCount: 2,
									columnRule: '4px solid blue',
									columnGap: 20,
									font: '20px/200px Arial',
								}),
					}}
				>
					{hidden ? (
						<>
							Hide <span style={{visibility: 'visible'}}>Show</span>
						</>
					) : (
						'Column Column'
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 72) {
		const columns = frame < 76;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 20,
						top: 20,
						width: 180,
						height: 200,
						writingMode: entry.writingMode,
						font: '22px/30px Arial',
						...(columns
							? {
									columnCount: 2,
									columnGap: '24px',
									columnFill: frame % 2 ? 'auto' : 'balance',
								}
							: {
									fontFamily: uppercaseFamily,
									fontSize: 40,
									lineHeight: '48px',
									textTransform: 'uppercase',
								}),
					}}
				>
					{columns ? (
						'one two three four five six seven eight nine ten'
					) : (
						<span lang="tr">ılık</span>
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 64) {
		const plane = frame < 68;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{frame === 64 ? (
					<div
						style={{
							position: 'absolute',
							top: 185,
							left: 20,
							width: 40,
							height: 40,
							backfaceVisibility: 'hidden',
							transformStyle: 'preserve-3d',
							transform: 'rotateY(180deg)',
							backgroundColor: 'red',
						}}
					>
						<div
							style={{
								width: 40,
								height: 40,
								transform: 'translateZ(-10px) rotateY(180deg)',
								backgroundColor: 'blue',
							}}
						/>
					</div>
				) : null}
				<div
					style={{
						position: 'absolute',
						left: 30,
						top: 25,
						font: '24px/30px Arial',
						writingMode: frame % 2 ? 'vertical-lr' : 'vertical-rl',
						textDecoration: plane ? 'none' : 'underline 4px red',
					}}
				>
					{plane ? (
						<div style={{transformStyle: 'preserve-3d'}}>
							<span style={{backgroundColor: '#fa3'}}>Caption</span>
							{frame >= 66 ? (
								<span style={{backgroundColor: 'cyan'}}> 2</span>
							) : null}
						</div>
					) : (
						<div style={{display: frame < 70 ? 'inline-flex' : 'inline-block'}}>
							Caption
						</div>
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 56) {
		const scroll = frame >= 58 && frame < 62;
		const columns = frame === 60 || frame === 61;
		const reverse = frame % 2 === 0;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					ref={(node) => {
						if (!node || !scroll) return;
						if (columns) node.scrollLeft = reverse ? -34 : 34;
						else node.scrollTop = 43;
					}}
					style={{
						position: 'absolute',
						top: 20,
						left: scroll ? 68 : 116,
						width: 52,
						alignContent: frame < 58 ? 'center' : 'normal',
						height: scroll ? 90 : 150,
						font: '20px/24px Arial',
						writingMode: reverse ? 'vertical-rl' : 'vertical-lr',
						padding: 4,
						whiteSpace: columns ? 'normal' : 'nowrap',
						overflow: scroll ? 'hidden' : 'visible',
						...(frame >= 62
							? {
									textDecoration: 'underline 6px red',
									textUnderlinePosition: 'left',
									textUnderlineOffset: reverse ? '100px' : '320%',
								}
							: {}),
					}}
				>
					{frame === 56 ? <div hidden>Hidden block</div> : null}
					{frame === 57 ? <a style={{display: 'none'}}>Hidden link</a> : null}
					{scroll ? 'One two three four five six seven eight' : 'Caption'}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 52) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 10,
						top: 8,
						width: 190,
						height: 154,
						font: '24px/30px Arial',
						writingMode: 'vertical-rl',
						textWrap: 'balance',
					}}
				>
					{
						[
							'The quick brown fox jumps',
							'One two three four five',
							'Go\u0001now',
							'Go 🚀'.slice(0, -1),
						][frame - 52]
					}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 44) {
		const clipped = frame < 48;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 48,
						top: 44,
						width: 80,
						height: clipped ? 76 : 132,
						writingMode: entry.writingMode,
						textOrientation: entry.textOrientation,
						fontFamily: 'Arial',
						fontSize: 20,
						lineHeight: '24px',
						whiteSpace: 'nowrap',
						padding: '10px 14px 12px 8px',
						overflow: clipped ? 'hidden' : 'visible',
						textOverflow: clipped ? 'ellipsis' : 'clip',
						textShadow: clipped ? '7px -6px red' : 'none',
					}}
				>
					{clipped ? (
						'Motion captions'
					) : (
						<span
							style={{
								...(frame === 49 || frame === 50
									? {
											backgroundColor: '#fc3',
											padding: '3px 5px',
											borderLeft: '5px solid transparent',
											backgroundClip:
												frame === 49 ? 'content-box' : 'padding-box',
										}
									: {}),
								outline: '3px solid red',
								outlineOffset: frame === 48 ? 44 : 4,
							}}
						>
							Clip
						</span>
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 36) {
		const rounded = frame < 40;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 56,
						top: 44,
						width: 86,
						height: rounded ? 64 : 166,
						writingMode: entry.writingMode,
						textOrientation: entry.textOrientation,
						fontFamily: 'Arial',
						fontSize: 22,
						lineHeight: '26px',
						whiteSpace: 'nowrap',
						borderRadius: rounded ? 30 : 0,
						overflow: 'visible',
						textShadow: rounded ? '2px 2px red' : 'none',
					}}
				>
					{rounded ? (
						'Motion'
					) : (
						<span
							style={{
								borderBottom: '3px solid red',
								borderLeft: '2px solid blue',
							}}
						>
							{entry.text}
						</span>
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 28) {
		const centered = frame < 32;
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					writingMode: entry.writingMode,
					textOrientation: entry.textOrientation,
					fontFamily: 'Arial',
					fontSize: 24,
					lineHeight: '28px',
					flexDirection: centered ? 'column' : 'row',
					alignItems: centered ? 'center' : 'flex-end',
					justifyContent: centered ? 'center' : 'flex-start',
					padding: 16,
					boxSizing: 'border-box',
				}}
			>
				{entry.text}
			</AbsoluteFill>
		);
	}

	if (frame >= 16) {
		const decorated = frame < 20;
		const clipped = frame >= 20 && frame < 24;
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 30,
						top: 20,
						width: 140,
						height: 160,
						writingMode: entry.writingMode,
						textDecoration: decorated
							? 'underline 2px solid #df3800'
							: undefined,
					}}
				>
					<div
						style={{
							width: 110,
							height: clipped ? 84 : 152,
							fontFamily: 'Arial',
							fontSize: 24,
							lineHeight: '32px',
							textOrientation: entry.textOrientation,
							...(clipped
								? {
										overflow: 'hidden',
										whiteSpace: 'nowrap',
										textOverflow: 'ellipsis',
									}
								: {}),
							color: '#14293b',
						}}
					>
						{decorated ? (
							'Video'
						) : clipped ? (
							'Long caption in motion'
						) : (
							<>
								Go <strong style={{color: 'red'}}>live</strong>{' '}
								<span style={{fontSize: 18, color: 'blue'}}>today</span>
							</>
						)}
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: frame < 4 ? 24 : 76.25,
					top: frame < 4 ? 20 : 62.5,
					width: 116,
					height: 146,
					...(frame >= 8 && frame < 12
						? {padding: '4px 6px', height: 74, textShadow: '2px 2px 4px #4568'}
						: {}),
					...(frame >= 12
						? {textAlign: 'center', transform: 'translateX(-6px)'}
						: {}),

					fontFamily:
						frame >= 12 ? 'Arial' : '"' + fontFamily + '", sans-serif',
					fontSize: 25,
					lineHeight: '28px',
					writingMode: entry.writingMode,
					textOrientation: entry.textOrientation,
					color: '#14293b',
					textDecoration: entry.decorated
						? 'underline 2px wavy #bf1233'
						: undefined,
					textDecorationSkipInk: 'none',
				}}
			>
				{entry.text}
			</div>
		</AbsoluteFill>
	);
};

const panelWidth = 212;
const panelHeight = 228;
const CaptionGrid = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill>
			{Array.from({length: 8}, (_, index) => (
				<div
					key={index}
					style={{
						position: 'absolute',
						left: panelWidth * (index % 4),
						top: panelHeight * Math.floor(index / 4),
						width: panelWidth,
						height: panelHeight,
					}}
				>
					<Caption frame={frame * 8 + index} />
				</div>
			))}
		</AbsoluteFill>
	);
};

export const verticalCaption = {
	id: 'vertical-caption',
	width: panelWidth * 4,
	height: panelHeight * 2,
	fps: 30,
	durationInFrames: 19,
	component: CaptionGrid,
} as const;

// An array gives one left offset per pair of panels. Trim the blank side
// of each pair to fit eight panels across, except for the wide frame 7.
// Clip only the margins, retaining the panel's original containing block.
// Keep frame 0 first. Moving it between raster tiles changes text coverage.
const sheetWidth = 704;
const rows = [
	{frame: 0, left: [80, 8, 112, 48], columns: 8, height: 216},
	{frame: 11, left: [120, 8, 120, 8], columns: 8, height: 216},
	{frame: 14, left: 62, columns: 8, height: 216},
	{frame: 8, left: 12, columns: 8, height: 216},
	{frame: 2, left: [104, 8, 104, 8], columns: 8, height: 176},
	{frame: 5, left: [80, 24, 80, 24], columns: 8, height: 216},
	{frame: 7, left: 16, columns: 4, height: 104},
];
const CompactCaptions = () => (
	<AbsoluteFill style={{backgroundColor: 'white'}}>
		{rows.map(({frame, left, columns, height}) => (
			<div
				key={frame}
				style={{height: (height * 8) / columns, position: 'relative'}}
			>
				{Array.from({length: 8}, (_, index) => (
					<div
						key={index}
						style={{
							position: 'absolute',
							width: sheetWidth / columns,
							height,
							top: Math.floor(index / columns) * height,
							left: (index % columns) * (sheetWidth / columns),
							overflow: 'hidden',
						}}
					>
						<div
							style={{
								position: 'absolute',
								width: panelWidth,
								height: panelHeight,
								left: -(Array.isArray(left)
									? left[Math.floor(index / 2)]
									: left),
								top: -12,
							}}
						>
							<Caption frame={frame * 8 + index} />
						</div>
					</div>
				))}
			</div>
		))}
	</AbsoluteFill>
);
export const compactVerticalCaption = {
	...verticalCaption,
	width: sheetWidth,
	height: rows.reduce((sum, r) => sum + (r.height * 8) / r.columns, 0),
	durationInFrames: 1,
	component: CompactCaptions,
} as const;
