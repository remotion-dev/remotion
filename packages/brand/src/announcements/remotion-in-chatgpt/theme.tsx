import {Img, interpolate} from 'remotion';

// System font stack only: nothing is downloaded at render time.
export const FONT =
	'ui-sans-serif, -apple-system, system-ui, "Segoe UI", Helvetica, Arial, sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// Light-mode ChatGPT palette
export const INK = '#0d0d0d';
export const MUTED = '#5d5d5d';
export const FAINT = '#8f8f8f';
export const HAIRLINE = '#e5e5e5';
export const SURFACE = '#f4f4f4';

export const StreamedReply = ({
	text,
	frame,
}: {
	readonly text: string;
	readonly frame: number;
}) => (
	<>
		{Array.from(text.matchAll(/\S+/g), (word, index) => (
			<span
				key={word.index}
				style={{
					opacity: interpolate(frame - index * 3, [0, 4], [0, 1], {
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					}),
				}}
			>
				{index > 0 ? ' ' : ''}
				{word[0]}
			</span>
		))}
	</>
);

// Invoked-app styling, from the light-mode ChatGPT reference: blue, regular weight.
export const MENTION_BLUE = '#0b84f3';
export const MENTION_WEIGHT = 400;

// The SVG has built-in padding around the triangle.
export const RemotionMark: React.FC<{
	readonly style: React.CSSProperties | null;
}> = ({style}) => (
	<Img
		src="https://remotion.media/chatgpt-promo/promo/remotion-mark-blue-4fdfe72b1529.svg"
		style={{
			display: 'inline',
			width: '1.1em',
			height: '1.1em',
			verticalAlign: '-0.22em',
			marginLeft: '-0.1em',
			marginRight: '0.22em',
			...style,
		}}
	/>
);

export const Mention: React.FC = () => (
	<span
		style={{
			color: MENTION_BLUE,
			fontWeight: MENTION_WEIGHT,
			whiteSpace: 'nowrap',
		}}
	>
		<RemotionMark style={null} />
		Remotion
	</span>
);
