import {loadFont} from '@remotion/fonts';
import type {CSSProperties} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const fontFamily = 'Vertical coverage Bangers';
export const verticalTextFontReady = loadFont({
	family: fontFamily,
	url: new URL('../../../../example/public/bangers.woff2', import.meta.url)
		.href,
	format: 'woff2',
});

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

const Caption = () => {
	const frame = useCurrentFrame();
	const entry = verticalTextCases[frame % verticalTextCases.length];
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

export const verticalCaption = {
	id: 'vertical-caption',
	width: 220,
	height: 240,
	fps: 30,
	durationInFrames: 16,
	component: Caption,
} as const;
